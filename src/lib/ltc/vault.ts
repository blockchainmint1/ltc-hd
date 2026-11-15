/**
 * HME Vault (offline signer) support for Litecoin.
 *
 * Pairing: Vault shows a JSON QR with watch-only account xpubs
 *   {"hmvault":1,"fp":"73c5da0a","ltc":{"84":"xpub…","49":"…","44":"…"}, …}
 * at m/<purpose>'/2'/0'. We keep only the LTC part (public keys — cannot spend).
 *
 * Spending: we build an UNSIGNED PSBT (BIP-174) with full bip32Derivation on
 * every input and on change, show it as an HMQR2 animated QR, Vault signs
 * offline (user picks LTC), and the signed raw hex comes back by QR. We verify
 * outputs before broadcasting. No private keys ever touch this app.
 */
import { HDKey } from "@scure/bip32";
import { payments, Psbt, Transaction, type Network } from "bitcoinjs-lib";
import type { LtcAccountType, LtcAddress } from "./ledger-btc";
import { PURPOSE_BY_TYPE } from "./ledger-btc";
import { addressFromPubkey } from "./keys";
import { estimateVsize, isValidLtcAddress } from "./address";
import { getAddressStats, getTxHex, getUtxos, type Utxo } from "./explorer";

export const LTC_NETWORK: Network = {
  messagePrefix: "\x19Litecoin Signed Message:\n",
  bech32: "ltc",
  bip32: { public: 0x0488b21e, private: 0x0488ade4 },
  pubKeyHash: 0x30,
  scriptHash: 0x32,
  wif: 0xb0,
};

export type VaultPairing = {
  v: 1;
  fp: string;
  ltc: Partial<Record<"44" | "49" | "84", string>>;
  pairedAt: number;
};

const XPUB_RE = /^xpub[1-9A-HJ-NP-Za-km-z]{20,200}$/;
const STORE = "ltc.vault-pairing.v1";

export function parsePairing(text: string): VaultPairing {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.trim());
  } catch {
    throw new Error("That QR code isn't a Vault pairing code.");
  }
  if (!o || typeof o !== "object" || o.hmvault !== 1)
    throw new Error("That QR code isn't a Vault pairing code.");
  const fp = typeof o.fp === "string" ? o.fp.toLowerCase() : "";
  if (!/^[0-9a-f]{8}$/.test(fp)) throw new Error("Pairing code is missing the wallet fingerprint.");
  const entry = o.ltc as Record<string, unknown> | undefined;
  const ltc: VaultPairing["ltc"] = {};
  for (const p of ["84", "49", "44"] as const) {
    const x = entry?.[p];
    if (typeof x !== "string") continue;
    if (!XPUB_RE.test(x)) throw new Error("Pairing code has an invalid Litecoin key.");
    HDKey.fromExtendedKey(x); // throws if malformed
    ltc[p] = x;
  }
  if (!Object.keys(ltc).length) throw new Error("Pairing code has no Litecoin keys.");
  return { v: 1, fp, ltc, pairedAt: Date.now() };
}

export function savePairing(p: VaultPairing) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* noop */ }
}
export function loadPairing(): VaultPairing | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const p = JSON.parse(raw) as VaultPairing;
    return p?.v === 1 && p.ltc ? p : null;
  } catch {
    return null;
  }
}
export function clearPairing() {
  try { localStorage.removeItem(STORE); } catch { /* noop */ }
}

function accountKey(p: VaultPairing, type: LtcAccountType): HDKey {
  const purpose = String(PURPOSE_BY_TYPE[type]) as "44" | "49" | "84";
  const x = p.ltc[purpose];
  if (!x) throw new Error(`This Vault pairing has no ${type} key.`);
  return HDKey.fromExtendedKey(x);
}

const toHex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");

export function vaultPath(type: LtcAccountType, chain: 0 | 1, index: number) {
  return `m/${PURPOSE_BY_TYPE[type]}'/2'/0'/${chain}/${index}`;
}

export function deriveVaultKey(p: VaultPairing, type: LtcAccountType, chain: 0 | 1, index: number) {
  const node = accountKey(p, type).deriveChild(chain).deriveChild(index);
  if (!node.publicKey) throw new Error("Derivation failed");
  return {
    path: vaultPath(type, chain, index),
    address: addressFromPubkey(type, node.publicKey),
    pubkey: node.publicKey,
  };
}

/** Watch-only addresses (Vault exports account 0 only). */
export function deriveVaultAddresses(
  p: VaultPairing,
  type: LtcAccountType,
  count: number,
  chain: 0 | 1 = 0,
  start = 0,
): LtcAddress[] {
  const out: LtcAddress[] = [];
  for (let i = start; i < start + count; i++) {
    const k = deriveVaultKey(p, type, chain, i);
    out.push({ path: k.path, address: k.address, publicKey: toHex(k.pubkey) });
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const VAULT_DUST = 5460;

export type VaultSendParams = {
  pairing: VaultPairing;
  accountType: LtcAccountType;
  sources: { address: string; path: string }[];
  to: string;
  amount: number;
  sendMax: boolean;
  feeRate: number;
  onProgress?: (m: string) => void;
};

export type PreparedVaultSend = {
  psbtBase64: string;
  to: string;
  amount: number;
  fee: number;
  change: number;
  changeAddress?: string;
  inputs: number;
  /** Exact coins being spent; the signed tx must spend these and only these. */
  outpoints: { txid: string; vout: number }[];
};

export async function prepareVaultSend(params: VaultSendParams): Promise<PreparedVaultSend> {
  const { pairing, accountType, sources, to, sendMax, feeRate } = params;
  const log = params.onProgress ?? (() => {});
  if (!sources.length) throw new Error("No source addresses — scan first");
  if (!isValidLtcAddress(to)) throw new Error("Not a valid Litecoin address");
  if (!sendMax && params.amount <= 0) throw new Error("Enter an amount to send");
  if (!sendMax && params.amount < 10000) throw new Error("Minimum send is 0.0001 LTC — smaller amounts get rejected by the network");

  log("Fetching unspent outputs…");
  type In = Utxo & { path: string };
  const utxos: In[] = [];
  for (const s of sources) {
    for (const u of (await getUtxos(s.address)).filter((x) => x.confirmed)) utxos.push({ ...u, path: s.path });
  }
  if (!utxos.length) throw new Error("No confirmed coins found on these addresses yet — wait for a confirmation and try again");
  utxos.sort((a, b) => b.value - a.value);

  const selected: In[] = [];
  let total = 0;
  let amount = params.amount;
  let fee = 0;
  let change = 0;
  if (sendMax) {
    for (const u of utxos) { selected.push(u); total += u.value; }
    fee = Math.ceil(estimateVsize(selected.length, 1, accountType) * feeRate);
    amount = total - fee;
    if (amount <= VAULT_DUST) throw new Error("Balance too small to cover the network fee");
  } else {
    for (const u of utxos) {
      selected.push(u);
      total += u.value;
      fee = Math.ceil(estimateVsize(selected.length, 2, accountType) * feeRate);
      if (total >= amount + fee) break;
    }
    if (total < amount + fee)
      throw new Error(`Insufficient funds — need ${(amount + fee) / 1e8} LTC including fee, have ${total / 1e8} LTC`);
    change = total - amount - fee;
    if (change < VAULT_DUST) { fee += change; change = 0; }
  }

  const fp = hexToBytes(pairing.fp);
  const psbt = new Psbt({ network: LTC_NETWORK, maximumFeeRate: 10_000_000 });
  let n = 0;
  for (const u of selected) {
    n++;
    log(`Preparing input ${n}/${selected.length}…`);
    const parts = u.path.split("/");
    const chain = Number(parts[parts.length - 2]) as 0 | 1;
    const index = Number(parts[parts.length - 1]);
    const k = deriveVaultKey(pairing, accountType, chain, index);
    const input: Parameters<typeof psbt.addInput>[0] = {
      hash: u.txid,
      index: u.vout,
      bip32Derivation: [{ masterFingerprint: fp, path: k.path, pubkey: k.pubkey }],
    };
    if (accountType === "bech32") {
      const p = payments.p2wpkh({ pubkey: k.pubkey, network: LTC_NETWORK });
      input.witnessUtxo = { script: p.output!, value: BigInt(u.value) };
    } else if (accountType === "p2sh") {
      const inner = payments.p2wpkh({ pubkey: k.pubkey, network: LTC_NETWORK });
      const outer = payments.p2sh({ redeem: inner, network: LTC_NETWORK });
      input.witnessUtxo = { script: outer.output!, value: BigInt(u.value) };
      input.redeemScript = inner.output!;
    } else {
      input.nonWitnessUtxo = hexToBytes(await getTxHex(u.txid));
    }
    psbt.addInput(input);
  }

  psbt.addOutput({ address: to, value: BigInt(amount) });

  let changeAddress: string | undefined;
  if (change > 0) {
    log("Picking a fresh change address…");
    let pick = deriveVaultKey(pairing, accountType, 1, 0);
    for (let i = 0; i < 50; i++) {
      const k = deriveVaultKey(pairing, accountType, 1, i);
      const s = await getAddressStats(k.address).catch(() => null);
      if (s && s.txCount === 0) { pick = k; break; }
    }
    changeAddress = pick.address;
    psbt.addOutput({
      address: pick.address,
      value: BigInt(change),
      bip32Derivation: [{ masterFingerprint: fp, path: pick.path, pubkey: pick.pubkey }],
    });
  }

  return { psbtBase64: psbt.toBase64(), to, amount, fee, change, changeAddress, inputs: selected.length, outpoints: selected.map((u) => ({ txid: u.txid, vout: u.vout })) };
}

function outAddress(script: Uint8Array): string | undefined {
  for (const f of [payments.p2wpkh, payments.p2sh, payments.p2pkh, payments.p2wsh]) {
    try {
      const a = f({ output: script, network: LTC_NETWORK }).address;
      if (a) return a;
    } catch { /* next */ }
  }
  return undefined;
}

/** Check Vault's signed tx pays exactly what we prepared. Returns raw hex + txid. */
export function verifySignedTx(text: string, prep: PreparedVaultSend): { hex: string; txid: string } {
  const hex = text.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(hex) || hex.length < 20)
    throw new Error("That QR code didn't contain a signed transaction.");
  const tx = Transaction.fromHex(hex);
  const outs = tx.outs.map((o) => ({ address: outAddress(o.script), value: Number(o.value) }));
  const want = [{ address: prep.to, value: prep.amount }];
  if (prep.changeAddress) want.push({ address: prep.changeAddress, value: prep.change });
  if (outs.length !== want.length) throw new Error("Signed transaction has unexpected outputs. Nothing was broadcast.");
  for (const w of want) {
    if (!outs.some((o) => o.address === w.address && o.value === w.value))
      throw new Error("The signed transaction doesn't match what you asked for. Nothing was broadcast.");
  }
  if (tx.ins.length !== prep.inputs) throw new Error("Signed transaction has unexpected inputs. Nothing was broadcast.");
  const want_in = new Set(prep.outpoints.map((o) => `${o.txid}:${o.vout}`));
  for (const i of tx.ins) {
    const id = Array.from(i.hash).reverse().map((b) => b.toString(16).padStart(2, "0")).join("");
    if (!want_in.delete(`${id}:${i.index}`))
      throw new Error("The signed transaction spends different coins than prepared. Nothing was broadcast.");
  }
  return { hex, txid: tx.getId() };
}

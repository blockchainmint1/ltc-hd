// Build, sign (locally, from a BIP39 seed) and broadcast a Litecoin transaction.
import { addressToScript, estimateVsize } from "./address";
import { Transaction } from "bitcoinjs-lib";
import { broadcastTx, getSpendableUtxos, getTxHex, isFreshAddress, type Utxo } from "./explorer";
import { masterKey, addressFromPubkey, type SeedSecret } from "./keys";
import { buildSignedTx, type SignInput, type SignOutput } from "./sign";
import type { LtcAccountType } from "./ledger-btc";
import { DUST, type SendParams, type SendResult } from "./send";

export type SeedSendParams = Omit<SendParams, "onProgress"> & {
  secret: SeedSecret;
  onProgress?: (msg: string) => void;
};

type Selected = Utxo & { path: string; address: string };

export type PreparedSeedSend = {
  rawTx: string;
  to: string;
  amount: number;
  fee: number;
  change: number;
  changeAddress?: string;
  inputs: number;
};

/** Build and sign locally, but do NOT broadcast — the user reviews first. */
export async function prepareSeedSend(params: SeedSendParams): Promise<PreparedSeedSend> {
  const { accountType, accountIndex, sources, to, sendMax, feeRate, secret } = params;
  const log = params.onProgress ?? (() => {});

  if (!sources.length) throw new Error("No source addresses — derive addresses first");
  addressToScript(to);
  if (!sendMax && params.amount <= 0) throw new Error("Enter an amount to send");
  if (!sendMax && params.amount < 10000) throw new Error("Minimum send is 0.0001 LTC — smaller amounts get rejected by the network");
  if (feeRate <= 0) throw new Error("Fee rate must be greater than zero");

  log("Fetching unspent outputs…");
  const utxos: Selected[] = [];
  for (const s of sources) {
    const us = await getSpendableUtxos(s.address);
    for (const u of us) utxos.push({ ...u, path: s.path, address: s.address });
  }
  if (!utxos.length) throw new Error("No confirmed coins found on these addresses yet — wait for a confirmation and try again");
  utxos.sort((a, b) => b.value - a.value);

  const selected: Selected[] = [];
  let total = 0;
  let amount = params.amount;
  let fee = 0;
  let change = 0;

  if (sendMax) {
    for (const u of utxos) {
      selected.push(u);
      total += u.value;
    }
    fee = Math.ceil(estimateVsize(selected.length, 1, accountType) * feeRate);
    amount = total - fee;
    if (amount <= DUST) throw new Error("Balance too small to cover the network fee");
  } else {
    for (const u of utxos) {
      selected.push(u);
      total += u.value;
      fee = Math.ceil(estimateVsize(selected.length, 2, accountType) * feeRate);
      if (total >= amount + fee) break;
    }
    if (total < amount + fee) {
      throw new Error(
        `Insufficient funds — need ${(amount + fee) / 1e8} LTC including fee, have ${total / 1e8} LTC`,
      );
    }
    change = total - amount - fee;
    if (change < DUST) {
      fee += change;
      change = 0;
    }
  }

  const root = masterKey(secret);

  // Change address: first chain-1 address with no current UTXOs.
  let changeAddress: string | undefined;
  if (change > 0) {
    log("Deriving a change address…");
    const purpose = accountType === "bech32" ? 84 : accountType === "p2sh" ? 49 : 44;
    for (let i = 0; i < 20; i++) {
      const node = root.derive(`m/${purpose}'/2'/${accountIndex}'/1/${i}`);
      if (!node.publicKey) continue;
      const addr = addressFromPubkey(accountType as LtcAccountType, node.publicKey);
      if (!changeAddress) changeAddress = addr;
      if (await isFreshAddress(addr).catch(() => false)) {
        changeAddress = addr;
        break;
      }
    }
    if (!changeAddress) throw new Error("Could not derive a change address");
  }

  // Legacy signatures don't commit to input values, so a lying explorer could
  // turn the difference into miner fee. Check each value against the real
  // previous transaction.
  if (accountType === "legacy") {
    let n = 0;
    for (const u of selected) {
      log(`Checking input ${++n}/${selected.length}…`);
      const prev = Transaction.fromHex(await getTxHex(u.txid));
      if (prev.getId() !== u.txid) throw new Error("Explorer returned the wrong transaction. Nothing was sent.");
      const out = prev.outs[u.vout];
      const script = addressToScript(u.address);
      if (!out || Number(out.value) !== u.value || toHexStr(out.script) !== toHexStr(script))
        throw new Error("Explorer reported a coin value that doesn't match the blockchain. Nothing was sent.");
    }
  }

  log("Signing…");
  const inputs: SignInput[] = selected.map((u) => {
    const node = root.derive(u.path);
    if (!node.privateKey || !node.publicKey) throw new Error(`Cannot derive key for ${u.path}`);
    return {
      txid: u.txid,
      vout: u.vout,
      value: u.value,
      publicKey: node.publicKey,
      privateKey: node.privateKey,
    };
  });

  const outs: SignOutput[] = [{ address: to, value: amount }];
  if (change > 0 && changeAddress) outs.push({ address: changeAddress, value: change });

  const rawTx = buildSignedTx(accountType, inputs, outs);
  for (const i of inputs) i.privateKey.fill(0);
  return { rawTx, to, amount, fee, change, changeAddress, inputs: selected.length };
}

export async function broadcastSeedSend(p: PreparedSeedSend): Promise<SendResult> {
  const txid = await broadcastTx(p.rawTx);
  return { txid, amount: p.amount, fee: p.fee, inputs: p.inputs, change: p.change };
}

export async function sendLtcFromSeed(params: SeedSendParams): Promise<SendResult> {
  return broadcastSeedSend(await prepareSeedSend(params));
}

function toHexStr(b: Uint8Array): string {
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Fee looks suspicious: more than 5% of the amount and over 0.001 LTC. */
export function feeLooksHigh(fee: number, amount: number): boolean {
  return fee > 100_000 && fee > amount * 0.05;
}

export const MAX_FEE_RATE = 1000; // lit/vB — anything above is almost surely a typo

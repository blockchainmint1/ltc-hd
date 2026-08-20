// Build, sign (locally, from a BIP39 seed) and broadcast a Litecoin transaction.
import { addressToScript, estimateVsize } from "./address";
import { broadcastTx, getUtxos, type Utxo } from "./explorer";
import { masterKey, addressFromPubkey, type SeedSecret } from "./keys";
import { buildSignedTx, type SignInput, type SignOutput } from "./sign";
import type { LtcAccountType } from "./ledger-btc";
import { DUST, type SendParams, type SendResult } from "./send";

export type SeedSendParams = Omit<SendParams, "onProgress"> & {
  secret: SeedSecret;
  onProgress?: (msg: string) => void;
};

type Selected = Utxo & { path: string; address: string };

export async function sendLtcFromSeed(params: SeedSendParams): Promise<SendResult> {
  const { accountType, accountIndex, sources, to, sendMax, feeRate, secret } = params;
  const log = params.onProgress ?? (() => {});

  if (!sources.length) throw new Error("No source addresses — derive addresses first");
  addressToScript(to);
  if (!sendMax && params.amount <= 0) throw new Error("Enter an amount to send");
  if (feeRate <= 0) throw new Error("Fee rate must be greater than zero");

  log("Fetching unspent outputs…");
  const utxos: Selected[] = [];
  for (const s of sources) {
    const us = await getUtxos(s.address);
    for (const u of us) utxos.push({ ...u, path: s.path, address: s.address });
  }
  if (!utxos.length) throw new Error("No spendable outputs found on these addresses");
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
      const used = await getUtxos(addr).catch(() => [] as Utxo[]);
      if (used.length === 0) {
        changeAddress = addr;
        break;
      }
    }
    if (!changeAddress) throw new Error("Could not derive a change address");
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

  log("Broadcasting…");
  const txid = await broadcastTx(rawTx);
  return { txid, amount, fee, inputs: selected.length, change };
}

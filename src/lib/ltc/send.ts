// Build, sign (on Ledger) and broadcast a Litecoin transaction.
import {
  connect,
  clearCachedTransport,
  PURPOSE_BY_TYPE,
  FORMAT_BY_TYPE,
  type LtcAccountType,
} from "./ledger-btc";
import { addressToScript, serializeOutputs, estimateVsize } from "./address";
import { broadcastTx, getTxHex, getSpendableUtxos, isFreshAddress } from "./explorer";
import type { Utxo } from "./explorer";

export const DUST = 5460;
export const MIN_SEND = 10000; // 0.0001 LTC; smaller sends risk being rejected by the network // litoshis; below this a change output is dropped

export type SourceAddress = { address: string; path: string };

export type SendParams = {
  accountType: LtcAccountType;
  accountIndex: number;
  /** Addresses (with full m/... paths) whose UTXOs may be spent. */
  sources: SourceAddress[];
  to: string;
  /** Amount in litoshis. Ignored when sendMax is true. */
  amount: number;
  sendMax: boolean;
  feeRate: number; // litoshis per vbyte
  onProgress?: (msg: string) => void;
};

export type SendResult = {
  txid: string;
  amount: number;
  fee: number;
  inputs: number;
  change: number;
};

type SelectedInput = Utxo & { path: string; address: string };

export async function sendLtc(params: SendParams): Promise<SendResult> {
  const { accountType, accountIndex, sources, to, sendMax, feeRate } = params;
  const log = params.onProgress ?? (() => {});

  if (!sources.length) throw new Error("No source addresses — scan first");
  addressToScript(to); // validates, throws on bad address
  if (!sendMax && params.amount <= 0) throw new Error("Enter an amount to send");
  if (!sendMax && params.amount < 10000) throw new Error("Minimum send is 0.0001 LTC — smaller amounts get rejected by the network");
  if (feeRate <= 0) throw new Error("Fee rate must be greater than zero");

  // 1. Gather spendable UTXOs across the source addresses.
  log("Fetching unspent outputs…");
  const utxos: SelectedInput[] = [];
  for (const s of sources) {
    const us = await getSpendableUtxos(s.address);
    for (const u of us) utxos.push({ ...u, path: s.path, address: s.address });
  }
  if (!utxos.length) throw new Error("No confirmed coins found on these addresses yet — wait for a confirmation and try again");
  utxos.sort((a, b) => b.value - a.value);

  // 2. Coin selection.
  const selected: SelectedInput[] = [];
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
      // Not worth a change output — give it to the miners.
      fee += change;
      change = 0;
    }
  }

  // 3. Open the device once for change derivation + signing.
  log("Opening Ledger — confirm the Litecoin app is open…");
  const { transport, btc } = await connect();
  try {
    const purpose = PURPOSE_BY_TYPE[accountType];
    const format = FORMAT_BY_TYPE[accountType];

    // 3a. Find a fresh change address (chain 1) if we need one.
    let changePath: string | undefined;
    let changeAddress: string | undefined;
    if (change > 0) {
      log("Deriving a change address…");
      for (let i = 0; i < 20; i++) {
        const p = `${purpose}'/2'/${accountIndex}'/1/${i}`;
        const r = await btc.getWalletPublicKey(p, { verify: false, format });
        const fresh = await isFreshAddress(r.bitcoinAddress).catch(() => false);
        // Prefer a never-used address; first candidate is the fallback.
        if (fresh) {
          changePath = p;
          changeAddress = r.bitcoinAddress;
          break;
        }
        if (!changePath) {
          changePath = p;
          changeAddress = r.bitcoinAddress;
        }
      }
      if (!changeAddress) throw new Error("Could not derive a change address");
    }

    // 3b. Fetch and split each previous transaction.
    const segwit = accountType !== "legacy";
    const additionals = accountType === "bech32" ? ["bech32"] : [];
    const inputs: Array<[unknown, number, string | null, number | null]> = [];
    const keysets: string[] = [];
    let n = 0;
    for (const u of selected) {
      n += 1;
      log(`Loading input ${n}/${selected.length}…`);
      const hex = await getTxHex(u.txid);
      const tx = btc.splitTransaction(hex, true, false, additionals);
      inputs.push([tx, u.vout, null, null]);
      keysets.push(u.path.replace(/^m\//, ""));
    }

    // 3c. Outputs.
    const outs = [{ address: to, value: amount }];
    if (change > 0 && changeAddress) outs.push({ address: changeAddress, value: change });
    const outputScriptHex = serializeOutputs(outs);

    log("Confirm the transaction on your Ledger…");
    const rawTx = await btc.createPaymentTransaction({
      inputs: inputs as never,
      associatedKeysets: keysets,
      changePath: changePath ? changePath : undefined,
      outputScriptHex,
      segwit,
      additionals,
      sigHashType: 1,
      useTrustedInputForSegwit: true,
    });

    log("Broadcasting…");
    const txid = await broadcastTx(rawTx);
    return { txid, amount, fee, inputs: selected.length, change };
  } finally {
    try { await transport.close(); } catch { /* noop */ }
    clearCachedTransport();
  }
}

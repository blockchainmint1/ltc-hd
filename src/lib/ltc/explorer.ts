// Litecoin explorer client. Uses the public litecoinspace.org API (a
// mempool.space fork), which supports CORS from the browser.
const BASE = "https://litecoinspace.org/api";

// GET with retry: the explorer rate-limits (429) during Deep Scan. Retrying
// instead of skipping keeps totals from silently coming out too low.
async function fetchRetry(url: string, tries = 5): Promise<Response> {
  let wait = 800;
  for (let i = 0; ; i++) {
    const r = await fetch(url);
    if ((r.status === 429 || r.status >= 500) && i < tries - 1) {
      await new Promise((res) => setTimeout(res, wait));
      wait *= 2;
      continue;
    }
    return r;
  }
}

export type AddrStats = {
  address: string;
  confirmed: number; // litoshis (1 LTC = 1e8)
  unconfirmed: number;
  txCount: number;
};

type ChainStats = {
  funded_txo_sum: number;
  spent_txo_sum: number;
  tx_count: number;
};

type AddrResponse = {
  chain_stats: ChainStats;
  mempool_stats: ChainStats;
};

export async function getAddressStats(address: string): Promise<AddrStats> {
  const r = await fetchRetry(`${BASE}/address/${encodeURIComponent(address)}`);
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = (await r.json()) as AddrResponse;
  const confirmed = j.chain_stats.funded_txo_sum - j.chain_stats.spent_txo_sum;
  const unconfirmed = j.mempool_stats.funded_txo_sum - j.mempool_stats.spent_txo_sum;
  return {
    address,
    confirmed,
    unconfirmed,
    txCount: j.chain_stats.tx_count + j.mempool_stats.tx_count,
  };
}

export function formatLtc(litoshis: number): string {
  const sign = litoshis < 0 ? "-" : "";
  const n = Math.abs(litoshis);
  const whole = Math.floor(n / 1e8);
  const frac = (n % 1e8).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

export function explorerUrl(address: string): string {
  return `https://litecoinspace.org/address/${address}`;
}

export function txUrl(txid: string): string {
  return `https://litecoinspace.org/tx/${txid}`;
}

export type Utxo = {
  txid: string;
  vout: number;
  value: number; // litoshis
  confirmed: boolean;
};

export async function getUtxos(address: string): Promise<Utxo[]> {
  const r = await fetchRetry(`${BASE}/address/${encodeURIComponent(address)}/utxo`);
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = (await r.json()) as Array<{
    txid: string;
    vout: number;
    value: number;
    status: { confirmed: boolean };
  }>;
  return j.map((u) => ({
    txid: u.txid,
    vout: u.vout,
    value: u.value,
    confirmed: !!u.status?.confirmed,
  }));
}

/** Confirmed UTXOs only — what coin selection may spend. */
export async function getSpendableUtxos(address: string): Promise<Utxo[]> {
  return (await getUtxos(address)).filter((u) => u.confirmed);
}

/** True when an address has never appeared in any transaction. */
export async function isFreshAddress(address: string): Promise<boolean> {
  return (await getAddressStats(address)).txCount === 0;
}

export async function getTxHex(txid: string): Promise<string> {
  const r = await fetchRetry(`${BASE}/tx/${txid}/hex`);
  if (!r.ok) throw new Error(`Explorer error ${r.status} fetching tx ${txid}`);
  return (await r.text()).trim();
}

export type FeeRates = {
  fastestFee: number;
  halfHourFee: number;
  hourFee: number;
  economyFee: number;
  minimumFee: number;
};

export async function getFeeRates(): Promise<FeeRates> {
  const r = await fetchRetry(`${BASE}/v1/fees/recommended`);
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  return (await r.json()) as FeeRates;
}

export async function broadcastTx(rawHex: string): Promise<string> {
  const r = await fetch(`${BASE}/tx`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: rawHex,
  });
  const text = (await r.text()).trim();
  if (!r.ok) throw new Error(text || `Broadcast failed (${r.status})`);
  return text;
}

export function parseLtc(input: string): number {
  const s = input.trim();
  if (!/^\d*(\.\d{0,8})?$/.test(s) || s === "" || s === ".") {
    throw new Error("Enter a valid LTC amount (max 8 decimals)");
  }
  const [whole, frac = ""] = s.split(".");
  return Number(whole || "0") * 1e8 + Number((frac + "00000000").slice(0, 8));
}


// Litecoin address → scriptPubKey encoding, plus output serialization for
// Ledger's createPaymentTransaction outputScriptHex argument.
import { base58, bech32 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";

const P2PKH_VERSION = 0x30; // L...
const P2SH_VERSION = 0x32; // M...
const P2SH_VERSION_LEGACY = 0x05; // 3...
const HRP = "ltc";

function base58check(addr: string): { version: number; hash: Uint8Array } {
  const raw = base58.decode(addr);
  if (raw.length !== 25) throw new Error("Bad address length");
  const payload = raw.slice(0, 21);
  const checksum = raw.slice(21);
  const expect = sha256(sha256(payload)).slice(0, 4);
  for (let i = 0; i < 4; i++) {
    if (checksum[i] !== expect[i]) throw new Error("Bad address checksum");
  }
  return { version: payload[0], hash: payload.slice(1) };
}

/** Convert a Litecoin address to its scriptPubKey bytes. Throws if invalid. */
export function addressToScript(addr: string): Uint8Array {
  const a = addr.trim();
  if (!a) throw new Error("Address is empty");

  if (a.toLowerCase().startsWith(`${HRP}1`)) {
    if (a !== a.toLowerCase() && a !== a.toUpperCase()) throw new Error("Mixed-case address");
    const dec = bech32.decode(a.toLowerCase() as `${string}1${string}`);
    if (dec.prefix !== HRP) throw new Error("Not a Litecoin address");
    const witnessVersion = dec.words[0];
    const program = bech32.fromWords(dec.words.slice(1));
    if (witnessVersion !== 0) throw new Error("Unsupported witness version");
    if (program.length !== 20 && program.length !== 32) {
      throw new Error("Bad witness program length");
    }
    return Uint8Array.from([0x00, program.length, ...program]);
  }

  const { version, hash } = base58check(a);
  if (version === P2PKH_VERSION) {
    // OP_DUP OP_HASH160 <20> OP_EQUALVERIFY OP_CHECKSIG
    return Uint8Array.from([0x76, 0xa9, 0x14, ...hash, 0x88, 0xac]);
  }
  if (version === P2SH_VERSION_LEGACY) {
    throw new Error("3… addresses look like Bitcoin. Ask for an M… Litecoin address instead");
  }
  if (version === P2SH_VERSION) {
    // OP_HASH160 <20> OP_EQUAL
    return Uint8Array.from([0xa9, 0x14, ...hash, 0x87]);
  }
  throw new Error("Not a Litecoin address");
}

export function isValidLtcAddress(addr: string): boolean {
  try {
    addressToScript(addr);
    return true;
  } catch {
    return false;
  }
}

function varint(n: number): number[] {
  if (n < 0xfd) return [n];
  if (n <= 0xffff) return [0xfd, n & 0xff, (n >> 8) & 0xff];
  return [0xfe, n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
}

function uint64le(value: number): number[] {
  const out: number[] = [];
  let v = BigInt(Math.round(value));
  for (let i = 0; i < 8; i++) {
    out.push(Number(v & 0xffn));
    v >>= 8n;
  }
  return out;
}

function toHex(bytes: number[] | Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export type TxOutput = { address: string; value: number };

/** Serialize outputs the way Ledger expects: varint count + (value + script)*. */
export function serializeOutputs(outputs: TxOutput[]): string {
  const bytes: number[] = [...varint(outputs.length)];
  for (const o of outputs) {
    const script = addressToScript(o.address);
    bytes.push(...uint64le(o.value), ...varint(script.length), ...script);
  }
  return toHex(bytes);
}

/** Rough vsize estimate for fee calculation. */
export function estimateVsize(
  inputCount: number,
  outputCount: number,
  type: "bech32" | "p2sh" | "legacy",
): number {
  const perInput = type === "bech32" ? 68 : type === "p2sh" ? 91 : 148;
  return Math.ceil(inputCount * perInput + outputCount * 32 + 11);
}

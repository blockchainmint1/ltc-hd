import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { addressFromPubkey } from "./keys";
import type { LtcAccountType, LtcAddress } from "./ledger-btc";

export type PrivateKeySecret = { privateKey: Uint8Array; compressed: boolean };

/** Litecoin mainnet WIF (including checksum) or a 32-byte hex scalar. */
export function importPrivateKey(input: string): PrivateKeySecret {
  const text = input.trim();
  let privateKey: Uint8Array;
  let compressed = true;
  if (/^(?:0x)?[0-9a-fA-F]{64}$/.test(text)) {
    const hex = text.replace(/^0x/, "");
    privateKey = Uint8Array.from(hex.match(/../g)!.map((byte) => parseInt(byte, 16)));
  } else {
    let raw: Uint8Array;
    try { raw = base58.decode(text); }
    catch { throw new Error("Enter a Litecoin WIF private key or 64 hexadecimal characters"); }
    if (raw.length !== 37 && raw.length !== 38) throw new Error("Invalid WIF length");
    const payload = raw.subarray(0, -4);
    const checksum = sha256(sha256(payload)).subarray(0, 4);
    if (!checksum.every((byte, i) => byte === raw[raw.length - 4 + i])) throw new Error("Invalid WIF checksum — check the key");
    if (payload[0] !== 0xb0) throw new Error("This is not a Litecoin mainnet private key");
    compressed = payload.length === 34;
    if (compressed && payload[33] !== 1) throw new Error("Invalid WIF compression marker");
    privateKey = payload.slice(1, 33);
    raw.fill(0);
  }
  if (!secp256k1.utils.isValidSecretKey(privateKey)) {
    privateKey.fill(0);
    throw new Error("Invalid private key value");
  }
  return { privateKey, compressed };
}

export function privateKeyAddress(secret: PrivateKeySecret, type: LtcAccountType): LtcAddress {
  if (!secret.compressed && type !== "legacy") throw new Error("Uncompressed WIF keys support Legacy addresses only");
  const pub = secp256k1.getPublicKey(secret.privateKey, secret.compressed);
  return { path: `private-key/${type}`, address: addressFromPubkey(type, pub), publicKey: Array.from(pub).map((b) => b.toString(16).padStart(2, "0")).join("") };
}

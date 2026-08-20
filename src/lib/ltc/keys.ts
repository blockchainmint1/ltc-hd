// BIP39 seed → Litecoin HD keys and addresses (software wallet).
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic, generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { base58, bech32 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import type { LtcAccountType, LtcAddress } from "./ledger-btc";
import { PURPOSE_BY_TYPE } from "./ledger-btc";

const P2PKH_VERSION = 0x30; // L...
const P2SH_VERSION = 0x32; // M...
const HRP = "ltc";

export function hash160(b: Uint8Array): Uint8Array {
  return ripemd160(sha256(b));
}

function base58check(version: number, payload: Uint8Array): string {
  const body = Uint8Array.from([version, ...payload]);
  const checksum = sha256(sha256(body)).slice(0, 4);
  return base58.encode(Uint8Array.from([...body, ...checksum]));
}

export function addressFromPubkey(type: LtcAccountType, pubkey: Uint8Array): string {
  const h = hash160(pubkey);
  if (type === "bech32") {
    return bech32.encode(HRP, [0, ...bech32.toWords(h)]);
  }
  if (type === "p2sh") {
    const redeem = Uint8Array.from([0x00, 0x14, ...h]);
    return base58check(P2SH_VERSION, hash160(redeem));
  }
  return base58check(P2PKH_VERSION, h);
}

export function normalizeMnemonic(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidMnemonic(input: string): boolean {
  try {
    return validateMnemonic(normalizeMnemonic(input), wordlist);
  } catch {
    return false;
  }
}

export function newMnemonic(strength: 128 | 256 = 128): string {
  return generateMnemonic(wordlist, strength);
}

export type SeedSecret = { mnemonic: string; passphrase?: string };

function masterKey(secret: SeedSecret): HDKey {
  const seed = mnemonicToSeedSync(normalizeMnemonic(secret.mnemonic), secret.passphrase || "");
  return HDKey.fromMasterSeed(seed);
}

export function derivationPath(
  type: LtcAccountType,
  accountIndex: number,
  chain: 0 | 1,
  index: number,
): string {
  return `m/${PURPOSE_BY_TYPE[type]}'/2'/${accountIndex}'/${chain}/${index}`;
}

export type SeedKey = {
  path: string;
  address: string;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
};

/** Derive one key + address from the seed. */
export function deriveSeedKey(
  secret: SeedSecret,
  type: LtcAccountType,
  accountIndex: number,
  chain: 0 | 1,
  index: number,
  master?: HDKey,
): SeedKey {
  const root = master ?? masterKey(secret);
  const path = derivationPath(type, accountIndex, chain, index);
  const node = root.derive(path);
  if (!node.privateKey || !node.publicKey) throw new Error("Key derivation failed");
  return {
    path,
    address: addressFromPubkey(type, node.publicKey),
    publicKey: node.publicKey,
    privateKey: node.privateKey,
  };
}

/** Derive `count` sequential addresses (no private material returned). */
export function deriveSeedAddresses(
  secret: SeedSecret,
  type: LtcAccountType,
  count: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
  start = 0,
): LtcAddress[] {
  const root = masterKey(secret);
  const out: LtcAddress[] = [];
  for (let i = start; i < start + count; i++) {
    const k = deriveSeedKey(secret, type, accountIndex, chain, i, root);
    out.push({
      path: k.path,
      address: k.address,
      publicKey: Array.from(k.publicKey)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(""),
    });
  }
  return out;
}

/** Extended public key (xpub, standard BIP32 version bytes) for an account. */
export function accountXpub(
  secret: SeedSecret,
  type: LtcAccountType,
  accountIndex: number,
): string {
  const root = masterKey(secret);
  const node = root.derive(`m/${PURPOSE_BY_TYPE[type]}'/2'/${accountIndex}'`);
  return node.publicExtendedKey;
}

export { masterKey };

// ---- WIF export (seed mode only) -------------------------------------------
const WIF_VERSION = 0xb0; // Litecoin mainnet

/** Encode a 32-byte private key as a compressed-pubkey WIF string. */
export function privateKeyToWif(priv: Uint8Array): string {
  if (priv.length !== 32) throw new Error("Bad private key length");
  return base58check(WIF_VERSION, Uint8Array.from([...priv, 0x01]));
}

/** WIF for a full BIP32 path like m/84'/2'/0'/0/3 derived from the seed. */
export function wifForPath(secret: SeedSecret, path: string): string {
  const node = masterKey(secret).derive(path);
  if (!node.privateKey) throw new Error("No private key at this path");
  return privateKeyToWif(node.privateKey);
}

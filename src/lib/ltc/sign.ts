// Local (software) Litecoin transaction signing for seed-phrase wallets.
// Supports P2WPKH (bech32), P2SH-P2WPKH and P2PKH inputs — one script type
// per transaction, matching how the wallet scopes spends.
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { addressToScript } from "./address";
import { hash160 } from "./keys";
import type { LtcAccountType } from "./ledger-btc";

const SEQUENCE = 0xffffffff;
const SIGHASH_ALL = 1;

function hash256(b: Uint8Array): Uint8Array {
  return sha256(sha256(b));
}

class Writer {
  private parts: number[] = [];
  u8(n: number) {
    this.parts.push(n & 0xff);
    return this;
  }
  u32(n: number) {
    for (let i = 0; i < 4; i++) this.parts.push((n >>> (8 * i)) & 0xff);
    return this;
  }
  u64(n: number) {
    let v = BigInt(Math.round(n));
    for (let i = 0; i < 8; i++) {
      this.parts.push(Number(v & 0xffn));
      v >>= 8n;
    }
    return this;
  }
  varint(n: number) {
    if (n < 0xfd) return this.u8(n);
    if (n <= 0xffff) {
      this.u8(0xfd);
      this.parts.push(n & 0xff, (n >> 8) & 0xff);
      return this;
    }
    this.u8(0xfe);
    return this.u32(n);
  }
  bytes(b: Uint8Array | number[]) {
    for (const x of b) this.parts.push(x & 0xff);
    return this;
  }
  varBytes(b: Uint8Array) {
    this.varint(b.length);
    return this.bytes(b);
  }
  out(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

export function toHex(b: Uint8Array): string {
  return Array.from(b)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

function reverseHex(txid: string): Uint8Array {
  const b = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    b[31 - i] = parseInt(txid.slice(i * 2, i * 2 + 2), 16);
  }
  return b;
}

export type SignInput = {
  txid: string;
  vout: number;
  value: number; // litoshis
  publicKey: Uint8Array; // compressed
  privateKey: Uint8Array;
};

export type SignOutput = { address: string; value: number };

function p2pkhScriptCode(pubkey: Uint8Array): Uint8Array {
  const h = hash160(pubkey);
  return Uint8Array.from([0x76, 0xa9, 0x14, ...h, 0x88, 0xac]);
}

function serializeOutputs(outputs: SignOutput[]): Uint8Array {
  const w = new Writer();
  w.varint(outputs.length);
  for (const o of outputs) {
    w.u64(o.value).varBytes(addressToScript(o.address));
  }
  return w.out();
}

function derSign(hash: Uint8Array, priv: Uint8Array): Uint8Array {
  const der = secp256k1.sign(hash, priv, { format: "der", prehash: false });
  return Uint8Array.from([...der, SIGHASH_ALL]);
}

/**
 * Build and sign a raw Litecoin transaction locally. Returns the hex to
 * broadcast.
 */
export function buildSignedTx(
  type: LtcAccountType,
  inputs: SignInput[],
  outputs: SignOutput[],
): string {
  const segwit = type !== "legacy";
  const version = 2;
  const locktime = 0;

  const scriptSigs: Uint8Array[] = [];
  const witnesses: Uint8Array[][] = [];

  const outputsBytes = serializeOutputs(outputs);

  if (segwit) {
    const prevW = new Writer();
    const seqW = new Writer();
    for (const i of inputs) {
      prevW.bytes(reverseHex(i.txid)).u32(i.vout);
      seqW.u32(SEQUENCE);
    }
    const hashPrevouts = hash256(prevW.out());
    const hashSequence = hash256(seqW.out());
    // BIP143: hashOutputs covers the outputs WITHOUT the leading count.
    const ow = new Writer();
    for (const o of outputs) ow.u64(o.value).varBytes(addressToScript(o.address));
    const hashOutputs = hash256(ow.out());

    inputs.forEach((inp) => {
      const scriptCode = p2pkhScriptCode(inp.publicKey);
      const w = new Writer();
      w.u32(version)
        .bytes(hashPrevouts)
        .bytes(hashSequence)
        .bytes(reverseHex(inp.txid))
        .u32(inp.vout)
        .varBytes(scriptCode)
        .u64(inp.value)
        .u32(SEQUENCE)
        .bytes(hashOutputs)
        .u32(locktime)
        .u32(SIGHASH_ALL);
      const sig = derSign(hash256(w.out()), inp.privateKey);
      witnesses.push([sig, inp.publicKey]);
      if (type === "p2sh") {
        const redeem = Uint8Array.from([0x00, 0x14, ...hash160(inp.publicKey)]);
        const sw = new Writer();
        sw.varBytes(redeem);
        scriptSigs.push(sw.out());
      } else {
        scriptSigs.push(new Uint8Array(0));
      }
    });
  } else {
    inputs.forEach((inp, idx) => {
      const w = new Writer();
      w.u32(version).varint(inputs.length);
      inputs.forEach((other, j) => {
        w.bytes(reverseHex(other.txid)).u32(other.vout);
        if (j === idx) w.varBytes(p2pkhScriptCode(inp.publicKey));
        else w.varint(0);
        w.u32(SEQUENCE);
      });
      w.bytes(outputsBytes).u32(locktime).u32(SIGHASH_ALL);
      const sig = derSign(hash256(w.out()), inp.privateKey);
      const ss = new Writer();
      ss.varBytes(sig).varBytes(inp.publicKey);
      scriptSigs.push(ss.out());
      witnesses.push([]);
    });
  }

  const tx = new Writer();
  tx.u32(version);
  if (segwit) tx.u8(0x00).u8(0x01);
  tx.varint(inputs.length);
  inputs.forEach((inp, i) => {
    tx.bytes(reverseHex(inp.txid)).u32(inp.vout).varBytes(scriptSigs[i]).u32(SEQUENCE);
  });
  tx.bytes(outputsBytes);
  if (segwit) {
    for (const items of witnesses) {
      tx.varint(items.length);
      for (const it of items) tx.varBytes(it);
    }
  }
  tx.u32(locktime);
  return toHex(tx.out());
}

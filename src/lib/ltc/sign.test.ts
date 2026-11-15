import { describe, it, expect } from "vitest";
import { Transaction, payments } from "bitcoinjs-lib";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { deriveSeedAddresses, masterKey } from "./keys";
import { buildSignedTx } from "./sign";
import { addressToScript } from "./address";
import { LTC_NETWORK } from "./vault";

const words = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const root = masterKey({ mnemonic: words });

function check(type: "bech32" | "p2sh" | "legacy", purpose: number) {
  const keys = [0, 1].map((i) => root.derive(`m/${purpose}'/2'/0'/0/${i}`));
  const addrs = deriveSeedAddresses({ mnemonic: words }, type, 2, 0, 0).map((a) => a.address);
  const inputs = keys.map((k, i) => ({
    txid: String(i + 1).repeat(64), vout: i, value: 100_000 + i,
    publicKey: k.publicKey!, privateKey: Uint8Array.from(k.privateKey!),
  }));
  const hex = buildSignedTx(type, inputs, [{ address: addrs[0], value: 50_000 }, { address: addrs[1], value: 40_000 }]);
  const tx = Transaction.fromHex(hex);
  tx.ins.forEach((inp, i) => {
    const pub = keys[i].publicKey!;
    let sig: Uint8Array, hash: Uint8Array;
    if (type === "legacy") {
      const chunks = [inp.script.subarray(1, 1 + inp.script[0])];
      sig = chunks[0].subarray(0, -1);
      hash = tx.hashForSignature(i, addressToScript(addrs[i]), 1);
    } else {
      sig = inp.witness[0].subarray(0, -1);
      const code = payments.p2pkh({ pubkey: pub, network: LTC_NETWORK }).output!;
      hash = tx.hashForWitnessV0(i, code, BigInt(inputs[i].value), 1);
    }
    expect(secp256k1.verify(sig, hash, pub, { format: "der", prehash: false })).toBe(true);
  });
}

describe("seed signer produces valid signatures", () => {
  it("native SegWit (ltc1…)", () => check("bech32", 84));
  it("wrapped SegWit (M…)", () => check("p2sh", 49));
  it("legacy (L…)", () => check("legacy", 44));
});

describe("address safety", () => {
  it("rejects Bitcoin-style 3… addresses", () => {
    expect(() => addressToScript("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")).toThrow();
  });
  it("rejects mixed-case ltc1 addresses", () => {
    expect(() => addressToScript("ltc1qJmxnz78nmc8nq77wuxh25n2es7rzm5c2rkk4wh")).toThrow();
  });
});

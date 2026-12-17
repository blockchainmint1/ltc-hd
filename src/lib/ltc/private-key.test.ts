import { beforeEach, describe, expect, it, vi } from "vitest";
import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { Transaction, payments } from "bitcoinjs-lib";
import { importPrivateKey, privateKeyAddress } from "./private-key";
import { prepareSeedSend } from "./send-seed";
import { addressToScript } from "./address";
import { LTC_NETWORK } from "./vault";
import { broadcastTx, getSpendableUtxos, getTxHex, isFreshAddress } from "./explorer";
vi.mock("./explorer", () => ({ broadcastTx: vi.fn(), getSpendableUtxos: vi.fn(), getTxHex: vi.fn(), isFreshAddress: vi.fn() }));
const hex = "0".repeat(63) + "1"; // Public throwaway test key, never fund.
function wif(version = 0xb0, compressed = true, marker = 1) {
  const payload = Uint8Array.from([version, ...importPrivateKey(hex).privateKey, ...(compressed ? [marker] : [])]);
  return base58.encode(Uint8Array.from([...payload, ...sha256(sha256(payload)).slice(0, 4)]));
}
beforeEach(() => vi.clearAllMocks());
describe("private-key imports", () => {
  it("imports compressed Litecoin WIF and hex as the same key", () => {
    expect(importPrivateKey(wif())).toEqual(importPrivateKey("0x" + hex));
    expect(privateKeyAddress(importPrivateKey(hex), "legacy").address).toBe("LVuDpNCSSj6pQ7t9Pv6d6sUkLKoqDEVUnJ");
  });
  it("reaches the old uncompressed address from a hex key when asked", () => {
    const secret = importPrivateKey("0X" + hex.toUpperCase(), { hexUncompressed: true });
    expect(secret.compressed).toBe(false);
    expect(privateKeyAddress(secret, "legacy").address).toBe("LYWKqJhtPeGyBAw7WC8R3F7ovxtzAiubdM");
    expect(importPrivateKey(hex).compressed).toBe(true);
  });
  it("explains that encrypted BIP38 keys are not supported", () => {
    expect(() => importPrivateKey("6P" + "R".repeat(56))).toThrow("BIP38");
  });
  it("preserves uncompressed WIF and restricts it to Legacy", () => {
    const secret = importPrivateKey(wif(0xb0, false));
    expect(secret.compressed).toBe(false);
    expect(privateKeyAddress(secret, "legacy").publicKey).toHaveLength(130);
    expect(() => privateKeyAddress(secret, "bech32")).toThrow("Legacy");
    expect(() => privateKeyAddress(secret, "p2sh")).toThrow("Legacy");
  });
  it("rejects wrong-network keys, malformed checksums and compression markers", () => {
    expect(() => importPrivateKey(wif(0x80))).toThrow("Litecoin mainnet");
    const valid = wif();
    expect(() => importPrivateKey(valid.slice(0, -1) + (valid.endsWith("1") ? "2" : "1"))).toThrow("checksum");
    expect(() => importPrivateKey(wif(0xb0, true, 2))).toThrow("marker");
  });
  it("rejects zero, out-of-range and malformed keys", () => {
    for (const input of ["0".repeat(64), "f".repeat(64), "hello", hex.slice(1)]) expect(() => importPrivateKey(input)).toThrow();
  });
});

describe("imported-key sends", () => {
  for (const [type, compressed] of [["bech32", true], ["p2sh", true], ["legacy", true], ["legacy", false]] as const) {
    it(`reviews a valid ${type} transaction (${compressed ? "compressed" : "uncompressed"}) without broadcasting or wiping the loaded key`, async () => {
      const secret = importPrivateKey(wif(0xb0, compressed));
      const address = privateKeyAddress(secret, type);
      const prev = new Transaction();
      prev.addInput(new Uint8Array(32), 0);
      prev.addOutput(addressToScript(address.address), 200000n);
      vi.mocked(getSpendableUtxos).mockResolvedValue([{ txid: prev.getId(), vout: 0, value: 200000, confirmed: true }]);
      vi.mocked(getTxHex).mockResolvedValue(prev.toHex());
      const result = await prepareSeedSend({ secret, accountType: type, accountIndex: 0, sendMax: false, sources: [address], to: address.address, amount: 100000, feeRate: 2 });
      expect(result.changeAddress).toBe(address.address);
      expect(result.amount + result.fee + result.change).toBe(200000);
      expect(broadcastTx).not.toHaveBeenCalled();
      expect(isFreshAddress).not.toHaveBeenCalled();
      expect(secret.privateKey).toEqual(importPrivateKey(hex).privateKey);
      const tx = Transaction.fromHex(result.rawTx);
      const pub = secp256k1.getPublicKey(secret.privateKey, compressed);
      const inp = tx.ins[0];
      const signature = type === "legacy" ? inp.script.slice(1, 1 + inp.script[0] - 1) : inp.witness[0].slice(0, -1);
      const digest = type === "legacy" ? tx.hashForSignature(0, addressToScript(address.address), 1) : tx.hashForWitnessV0(0, payments.p2pkh({ pubkey: pub, network: LTC_NETWORK }).output!, 200000n, 1);
      expect(secp256k1.verify(signature, digest, pub, { format: "der", prehash: false })).toBe(true);
    });
  }
  it("rejects sources not owned by the key before looking up coins", async () => {
    const secret = importPrivateKey(hex);
    await expect(prepareSeedSend({ secret, accountType: "bech32", accountIndex: 0, sendMax: false, sources: [{ address: "other", path: "other" }], to: "other", amount: 100000, feeRate: 2 })).rejects.toThrow("does not match");
    expect(getSpendableUtxos).not.toHaveBeenCalled();
  });
  it("keeps the existing minimum amount and fee cap", async () => {
    const secret = importPrivateKey(hex);
    const address = privateKeyAddress(secret, "bech32");
    const params = { secret, accountType: "bech32" as const, accountIndex: 0, sendMax: false, sources: [address], to: address.address, amount: 9999, feeRate: 2 };
    await expect(prepareSeedSend(params)).rejects.toThrow("Minimum send");
    await expect(prepareSeedSend({ ...params, amount: 100000, feeRate: 1001 })).rejects.toThrow("Fee rate");
  });
});

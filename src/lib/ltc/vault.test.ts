import { describe, it, expect } from "vitest";
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";
import { Psbt, payments } from "bitcoinjs-lib";
import { parsePairing, deriveVaultAddresses, LTC_NETWORK } from "./vault";
import { deriveSeedAddresses } from "./keys";

const words = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const root = HDKey.fromMasterSeed(mnemonicToSeedSync(words));
const payload = JSON.stringify({
  hmvault: 1,
  fp: root.fingerprint.toString(16).padStart(8, "0"),
  ltc: { "84": root.derive("m/84'/2'/0'").publicExtendedKey, "44": root.derive("m/44'/2'/0'").publicExtendedKey },
});

describe("HME Vault pairing", () => {
  it("watch-only addresses match the seed's addresses", () => {
    const p = parsePairing(payload);
    for (const t of ["bech32", "legacy"] as const) {
      expect(deriveVaultAddresses(p, t, 3, 0).map((a) => a.address)).toEqual(
        deriveSeedAddresses({ mnemonic: words }, t, 3, 0, 0).map((a) => a.address),
      );
    }
  });
  it("rejects non-Vault QR codes", () => {
    expect(() => parsePairing("ltc1qxyz")).toThrow();
  });
  it("builds a LTC PSBT that bitcoinjs can parse", () => {
    const p = parsePairing(payload);
    const k = root.derive("m/84'/2'/0'/0/0");
    const psbt = new Psbt({ network: LTC_NETWORK });
    psbt.addInput({ hash: "00".repeat(32), index: 0, witnessUtxo: { script: payments.p2wpkh({ pubkey: k.publicKey!, network: LTC_NETWORK }).output!, value: 100000n } });
    psbt.addOutput({ address: deriveVaultAddresses(p, "bech32", 1)[0].address, value: 90000n });
    expect(Psbt.fromBase64(psbt.toBase64(), { network: LTC_NETWORK }).txOutputs[0].address).toMatch(/^ltc1/);
  });
});

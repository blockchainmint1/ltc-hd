<div align="center">

# Ł · LTC Wallet

### Your Litecoin. Your keys. Your choice.

A self-custody Litecoin wallet for Ledger, HME Vault, recovery phrases, and private keys.

**[Open the wallet](https://ltc.honest.money)** · **[Honest Money](https://honest.money)** · **[Our manifesto](https://ltc.honest.money/manifesto)**

**LITECOIN MAINNET** &nbsp; / &nbsp; **SELF-CUSTODY** &nbsp; / &nbsp; **PART OF HME**

</div>

---

> **Our purpose:** Litecoin holders move their own coins safely, keys in their own hands.

LTC Wallet brings balance discovery, receiving, and sending into one focused interface. Connect a hardware wallet, pair an offline Vault, or import your own keys — without creating a wallet-service account.

This app is built for **Litecoin (LTC)**. The wider Honest Money ecosystem is our family, not a claim that this wallet sends every ecosystem coin.

## Four ways to use your wallet

| Wallet mode | How it works | Where signing happens |
| :--- | :--- | :--- |
| **Ledger device** | Connect over USB with the Litecoin app open. Read addresses and balances; verify addresses on the device. | On your Ledger, with on-device approval. |
| **HME Vault** | Pair public account keys by QR, watch balances here, then exchange unsigned and signed transactions by QR. | On your offline HME Vault phone. |
| **Recovery phrase** | Import 12–24 BIP39 words, with an optional BIP39 passphrase. Derive addresses and reveal an address's WIF only when requested. | Locally in your browser. |
| **Private key** | Import a Litecoin mainnet WIF or a 32-byte hexadecimal key. Read and spend from the selected address format. | Locally in your browser. |

> [!IMPORTANT]
> Recovery phrases and imported private keys are held in the current tab's memory, not saved by the app or sent to the explorer. Closing or reloading the tab clears them. Keep your own backup, and prefer a hardware wallet for large balances. Browser extensions, clipboard contents, and a compromised device remain risks.

## What you can do

- **Find your Litecoin:** read balances, transaction activity, and pending amounts across Native SegWit, Wrapped SegWit, and Legacy addresses.
- **Discover accounts:** Deep Scan searches both receive and change chains across account indexes 0–4 for Ledger and recovery-phrase wallets. Vault discovery is limited to account 0.
- **Receive clearly:** display a full address and QR code, optionally adding a requested amount and payment label.
- **Send deliberately:** select confirmed coins, set the network fee, or choose Max to send the available balance minus the fee.
- **Review before broadcasting:** phrase and private-key sends show recipient, amount, fee, and change before confirmation. Ledger approval happens on the device; Vault approval happens offline.
- **Keep custody separate:** Vault mode builds a PSBT with derivation information and checks the returned transaction's inputs and outputs before broadcast.

### Litecoin address formats

| Format | Address prefix | HD receive path |
| :--- | :--- | :--- |
| Native SegWit · BIP84 | `ltc1…` | `m/84'/2'/{account}'/0/{index}` |
| Wrapped SegWit · BIP49 | `M…` | `m/49'/2'/{account}'/0/{index}` |
| Legacy · BIP44 | `L…` | `m/44'/2'/{account}'/0/{index}` |

The change chain uses `/1/{index}`. Litecoin's coin type is `2`.

**Single-key imports are different:** they do not contain an HD account tree. Compressed WIF keys support all three address formats; uncompressed WIF keys support Legacy only. Hexadecimal imports use compressed public keys. Read each format separately to locate its coins. Any change returns to the same imported-key address, which is shown in the review and has a privacy cost.

## Get started

1. Open **[ltc.honest.money](https://ltc.honest.money)**.
2. Choose Ledger, Recovery phrase, HME Vault, or Private key.
3. Connect, pair, or import, then read the addresses for your selected format.
4. Use **Receive LTC** for a payment address or **Send LTC** to prepare a transaction.
5. Check the recipient, amount, fee, and change before approving.

For Ledger, use desktop Chrome, Edge, Brave, or Opera with WebHID support over HTTPS, and open the **Litecoin** app on the device first. Camera QR scanning requires camera permission. Browser support for these features varies.

> [!WARNING]
> Litecoin transactions cannot be undone. Never paste a recovery phrase or private key into an issue, chat, screenshot, or diagnostic report. No one operating this project can recover a lost key or reverse a payment.

## Honest money. Honest tools.

LTC Wallet is part of the **[Honest Money Ecosystem (HME)](https://honest.money)** — our umbrella for networks, coins, wallets, apps, and tools built around the mission of honest money.

| Around the ecosystem | Explore |
| :--- | :--- |
| **TXC · TEXITcoin** — the TEXITcoin network and tools for builders. | [TEXITcoin developer hub](https://texitcoin.org/build) |
| **ISK** — one of our ecosystem networks and coins. | [Honest Money ecosystem](https://honest.money) |
| **ZCU · Zero Chill Units** — the Zero Chill EVM chain. | [Zero Chill developer hub](https://zerochill.com/build) |
| **Our wallet family** — HME Wallet, HME Vault, and focused tools like this Litecoin wallet. | [Honest Money](https://honest.money) |

**One family, different jobs:** connected wallets for everyday use, an offline Vault for signing, and focused tools for reading, receiving, and moving your own coins.

Building an ecosystem integration? Start with the **[current Honest Money partner reference](https://honest.money/api)**. Linking to the ecosystem does not mean this app already implements its sign-in, referrals, backups, or other partner services.

## Privacy & custody, in plain sight

| Information | How this app handles it |
| :--- | :--- |
| **Ledger private keys** | Remain on the hardware device. |
| **Vault private keys** | Remain on the offline signer; this app pairs public account keys and a fingerprint. |
| **Vault pairing** | Public account keys and fingerprint are saved unencrypted in browser `localStorage`. Unpair removes them. These cannot spend coins, but can reveal addresses and balances. |
| **Imported phrases and keys** | Used in tab memory for local signing. Forget, reload, or close the tab to clear the loaded secret. JavaScript cannot promise forensic erasure of every memory copy. |
| **Address lookups and transactions** | The browser calls `litecoinspace.org` for balances, coins, fees, previous transactions, and broadcasting. Address lookups are not anonymous. |
| **Copied private keys** | If you copy a WIF, it is on your clipboard; handle it as a spending key. |

Read the **[privacy policy](https://ltc.honest.money/privacy)** and **[terms](https://ltc.honest.money/terms)** before using the wallet.

## For developers

**Stack:** React 19 · TypeScript · TanStack Start / Router · Vite · Tailwind CSS 4 · Cloudflare Workers.

Wallet operations use Ledger's Bitcoin/Litecoin app integration, `bitcoinjs-lib`, and the Noble / Scure cryptography libraries. QR transfers use HMQR2 framing compatible with the HME Vault flow. There is no app-owned account database or hosted wallet API.

### Run locally

From your clone of this repository, with [Bun](https://bun.sh) installed:

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local address printed by the development server. USB hardware and camera access require a supported browser and a secure context.

### Checks & production build

```sh
# Wallet safety tests: signing, address validation, key imports, Vault checks
bunx vitest run --maxWorkers=2

# Production build
bun run build
```

Tests use publicly known throwaway keys and synthetic transactions. **Never fund a test key.** Passing automated tests is not proof of a funded send or a security certification.

### Find your way around

```text
src/
├── routes/              Home, wallet, policies, and reference pages
├── components/ltc/      Import, send, receive, and QR interfaces
├── lib/ltc/             Keys, addresses, scanning, signing, and Vault logic
└── lib/wallet/          Browser compatibility support for Ledger
```

### Contribute with custody in mind

Keep changes focused, preserve Ledger and Vault signing boundaries, and add safety tests when changing what the wallet allows or computes. Use test keys only. Describe what you actually verified, including anything that still needs a real-device or network check.

**Production changes require independent third-party security review before publication.** Do not treat this README, a test result, or a previous review as approval for a new release.

### Security and license

Report vulnerabilities privately using [our security policy](SECURITY.md). The source code is available under the [MIT License](LICENSE).

---

<div align="center">

**Part of the [honest.money ecosystem](https://honest.money)**

[Terms](https://ltc.honest.money/terms) · [Privacy](https://ltc.honest.money/privacy) · [Manifesto](https://ltc.honest.money/manifesto) · [Changelog](https://ltc.honest.money/change-log)

Built with [Lovable](https://lovable.dev).

**Keys in your hands. Honest money in motion.**

</div>

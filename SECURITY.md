# Security Policy

LTC Wallet handles recovery phrases, private keys, and transaction signing. Please report suspected vulnerabilities privately so we have an opportunity to investigate and protect users before details become public.

## Report a vulnerability

Use either:

- **Email:** [help@honest.money](mailto:help@honest.money)
- **GitHub:** open the repository's **Security** tab and choose **Report a vulnerability**.

Do not open a public issue for an unresolved vulnerability. Never include a real recovery phrase, private key, passphrase, or signed transaction that could put funds at risk. Use publicly known throwaway test keys for reproduction steps.

Useful reports include:

- The affected page, feature, or source file
- The published version or Git commit tested
- Steps to reproduce the issue and its security impact
- Any suggested mitigation, if you have one

Reports are reviewed without a promised response window. Please allow time for investigation, remediation, and coordinated release before public disclosure.

## Scope

In scope:

- The published wallet at `https://ltc.honest.money`
- The application source and wallet-integration code in this repository
- Key handling, address derivation, transaction construction and verification, QR workflows, and browser security controls

Out of scope:

- The Litecoin network and `litecoinspace.org`
- Ledger devices, Ledger applications, and other third-party software
- HME Vault itself, although vulnerabilities in this repository's Vault integration are in scope
- Denial-of-service attacks against hosting infrastructure and issues requiring physical access to an unlocked device

Only the latest published release is supported.

## Safe testing

Use test keys with no value. Do not access, modify, or delete another person's data; do not move another person's funds; and do not test against private wallet accounts without the owner's explicit permission.

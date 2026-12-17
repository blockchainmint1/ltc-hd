import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { CURRENT_VERSION } from "@/lib/version";

type ChangelogEntry = {
  version: string;
  date: string;
  changes: string[];
};

const ENTRIES: ChangelogEntry[] = [
  {
    version: "v2.2.0",
    date: "2026-12-17",
    changes: [
      "Import Litecoin WIF or hexadecimal private keys, including old-style uncompressed legacy keys",
      "Scan private-key QR codes with the camera and review every send before broadcasting",
      "Keep imported keys in tab memory only, with password-manager and visit-recording exclusions",
      "Add enforced browser security headers on published hosts while preserving Ledger, camera, and Vault access",
      "Apply independent audit fixes to signatures, confirmed-coin selection, fees, change addresses, and Vault verification",
      "Prepare the public repository with an MIT license, security reporting guidance, and corrected Litecoin terms",
    ],
  },
  {
    version: "v2.1.0",
    date: "2026-08-20",
    changes: [
      "Send LTC: coin selection, live fee rates, send-max, fresh change addresses",
      "Recovery-phrase import as an alternative to Ledger — BIP39 (12–24 words) with optional passphrase",
      "Seed keys are derived and transactions signed entirely in the browser; the phrase is held in memory only",
      "Receive panel: next unused address, QR code, litecoin: payment URI with amount/label, and on-device verification",
      "Deep scan and address derivation work with either signing source",
    ],
  },
  {
    version: "v2.0.0",
    date: "2026-07-19",
    changes: [
      "Rewired the app as a read-only Litecoin wallet backed by a Ledger device",
      "Removed all EVM features (multi-chain send, multi-send, swap, scan & sweep, seed vault)",
      "Ledger over WebHID with the Litecoin app: native SegWit (BIP84), wrapped SegWit (BIP49), and legacy (BIP44) accounts",
      "Live balances and tx counts via the public litecoinspace.org API",
      "Verify any derived address on-device before sharing",
    ],
  },
  {
    version: "v1.6.3",
    date: "2026-06-28",
    changes: [
      "Final EVM release: mobile polish across scanner, tabs, and headers",
    ],
  },
  {
    version: "v1.0.0",
    date: "2025-06-02",
    changes: [
      "Original EVM wallet release — BIP39/BIP44, multi-chain send, disperse, Ledger",
    ],
  },
];

export const Route = createFileRoute("/change-log")({
  head: () => ({
    meta: [
      { title: "Changelog — LTC Wallet" },
      { name: "description", content: "Version history and updates." },
      { property: "og:title", content: "Changelog — LTC Wallet" },
      { property: "og:description", content: "Version history and updates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChangeLogPage,
});

function ChangeLogPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-mono text-3xl font-bold tracking-tight md:text-5xl">Changelog</h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Current release: {CURRENT_VERSION}
        </p>

        <div className="mt-10 space-y-6">
          {ENTRIES.map((entry) => (
            <Card key={entry.version}>
              <CardContent className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-mono text-lg font-semibold tracking-tight">{entry.version}</div>
                  <div className="font-mono text-xs text-muted-foreground">{entry.date}</div>
                </div>
                <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {entry.changes.map((change, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-primary">·</span>
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
}

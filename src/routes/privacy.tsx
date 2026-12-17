import { createFileRoute } from "@tanstack/react-router";


export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — LTC Wallet" },
      { name: "description", content: "How LTC Wallet handles your data. Self-custody, browser-only, no accounts, no tracking." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:title", content: "Privacy — LTC Wallet" },
      { property: "og:description", content: "Self-custody, browser-only, no accounts, no tracking." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <h1 className="font-mono text-3xl font-bold tracking-tight md:text-5xl">Privacy</h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Last updated: December 17, 2026
        </p>

        <section className="mt-10 space-y-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            LTC Wallet is a self-custody wallet that runs entirely in your browser. There is no account to
            sign up for, no server that knows who you are, and no analytics or tracking pixels on this site.
          </p>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">Imported private keys</h2>
            <p>A private key imported as WIF or hexadecimal text stays in this tab’s memory only, never in browser storage or a network request. Transactions are signed locally. Use "Forget private key" to clear it, or reload or close the tab. Keep your own backup: this site cannot recover a lost key. A single key reuses its address for change.</p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Recovery phrase
            </h2>
            <p>
              If you type a recovery phrase, it is kept only in this browser tab's memory while you use it.
              It is never saved, never sent anywhere, and is gone when you click "Forget seed", close the tab
              or reload. Transactions are signed inside your browser. Private keys (WIF) are shown only when
              you ask — if you copy one, it sits on your clipboard like anything else you copy.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              HME Vault pairing
            </h2>
            <p>
              When you pair HME Vault, this site stores your Litecoin public account keys (xpubs) and the
              Vault fingerprint in your browser's <span className="font-mono">localStorage</span>, unencrypted.
              They cannot spend coins, but anyone with access to this browser could use them to see all your
              addresses and balances. Use "Unpair" to remove them.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              What leaves your browser
            </h2>
            <p>
              To show balances, find coins, get fee rates and broadcast transactions, your browser talks
              directly to the public explorer <span className="font-mono">litecoinspace.org</span>. It sees your
              IP address and every address the app looks up, so it could link your addresses together. It
              never sees your recovery phrase or private keys.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Ledger hardware
            </h2>
            <p>
              When you connect a Ledger, your browser talks directly to the USB device. Keys never leave
              the Ledger; it shows and confirms every transaction on its own screen.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Cookies & tracking
            </h2>
            <p>None. No cookies, no analytics, no third-party scripts beyond the explorer calls above.</p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Data loss
            </h2>
            <p>
              This site never holds a copy of your recovery phrase. If you lose it (and your Ledger or Vault),
              your funds are unrecoverable. We cannot help — we have no copy of
              anything.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Contact
            </h2>
            <p>
              Questions? Reach the team via{" "}
              <a href="https://honest.money" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">honest.money</a>.
            </p>
          </div>
        </section>
      </main>


    </div>
  );
}

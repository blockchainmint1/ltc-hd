import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Litecoin Wallet — Ledger, phrase or private key" },
      {
        name: "description",
        content:
          "Send and receive Litecoin with a Ledger, or import a recovery phrase or Litecoin private key. Balances across native SegWit, wrapped SegWit, and legacy accounts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:title", content: "Litecoin Wallet — Ledger, phrase or private key" },
      {
        property: "og:description",
        content:
          "Send and receive Litecoin with a Ledger, or import a recovery phrase or Litecoin private key. Balances across native SegWit, wrapped SegWit, and legacy accounts.",
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-mono text-4xl font-bold tracking-tight md:text-6xl">
          Your Litecoin, on your Ledger.
        </h1>
        <p className="mt-6 max-w-2xl text-muted-foreground">
          Plug in a Ledger, open the Litecoin app, and view balances for your
          native SegWit (BIP84), wrapped SegWit (BIP49), and legacy (BIP44)
          accounts, then send and receive. Your seed never leaves the device
          — or, if you import a phrase, never leaves your browser tab.
        </p>

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          <Link to="/wallet">
            <Card className="h-full cursor-pointer border-primary/40 p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-primary">
                Connect
              </div>
              <div className="mt-3 text-xl font-semibold">
                Connect Ledger & read balances
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                WebHID over USB. Open the Litecoin app on the device, click
                Connect, then scan any number of receive addresses.
              </p>
            </Card>
          </Link>

          <Link to="/wallet" search={{ source: "seed" }}>
            <Card className="h-full cursor-pointer p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Import
              </div>
              <div className="mt-3 text-xl font-semibold">
                Import a recovery phrase
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                No Ledger handy? Load a 12–24 word BIP39 phrase. Keys are
                derived and transactions signed in your browser; the phrase is
                held in memory only and never stored or transmitted.
              </p>
            </Card>
          </Link>

          <Link to="/wallet" search={{ source: "key" }}>
            <Card className="h-full cursor-pointer p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Import</div>
              <div className="mt-3 text-xl font-semibold">Import a private key</div>
              <p className="mt-2 text-sm text-muted-foreground">Load a Litecoin WIF or hexadecimal key to receive and send from its address. The key stays in this tab’s memory only.</p>
            </Card>
          </Link>

          <a
            href="https://litecoinspace.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Card className="h-full cursor-pointer p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Explorer
              </div>
              <div className="mt-3 text-xl font-semibold">
                litecoinspace.org
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Balances and transaction counts on this site come from the
                public litecoinspace.org API.
              </p>
            </Card>
          </a>
        </div>

        <div className="mt-16 rounded border border-border/70 bg-muted/20 p-5 text-sm">
          <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Keys stay on device
          </div>
          <p className="mt-2 text-muted-foreground">
            Full send and receive: build a transaction here and every input
            and output is reviewed and signed on the Ledger itself. If you
            import a recovery phrase instead, signing happens locally in your
            browser and the phrase is never stored or transmitted.
          </p>
        </div>

      </main>
    </div>
  );
}

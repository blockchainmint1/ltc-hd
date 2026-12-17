import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { ExternalLink, ShieldCheck, Loader2, KeyRound, EyeOff, Copy } from "lucide-react";

import {
  getLtcAddresses,
  verifyLtcAddress,
  deriveLtcAddresses,
  type LtcAccountType,
  type LtcAddress,
} from "@/lib/ltc/ledger-btc";

import { getAddressStats, formatLtc, explorerUrl, type AddrStats } from "@/lib/ltc/explorer";
import { SendPanel } from "@/components/ltc/send-panel";
import { ReceivePanel, type ReceiveAddress } from "@/components/ltc/receive-panel";
import { NEVER_RECORD } from "@/lib/ltc/secret-input";
import { PrivateKeyUnlock } from "@/components/ltc/private-key-unlock";
import { privateKeyAddress, type PrivateKeySecret } from "@/lib/ltc/private-key";
import { SeedUnlock } from "@/components/ltc/seed-unlock";
import { deriveSeedAddresses, wifForPath, type SeedSecret } from "@/lib/ltc/keys";
import { VaultPair } from "@/components/ltc/vault-pair";
import { deriveVaultAddresses, loadPairing, type VaultPairing } from "@/lib/ltc/vault";


export const Route = createFileRoute("/wallet")({
  validateSearch: (search: Record<string, unknown>): { source?: "ledger" | "seed" | "vault" | "key" } => ({
    source: search.source === "seed" || search.source === "ledger" || search.source === "vault" || search.source === "key" ? search.source : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Wallet — LTC Wallet" },
      {
        name: "description",
        content:
          "Connect a Ledger with the Litecoin app open. Derive receive addresses across native SegWit, wrapped SegWit, and legacy accounts, and see live balances. Import a Litecoin private key for single-address receiving and local signing.",
      },
      { property: "og:title", content: "Wallet — LTC Wallet" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:description", content: "Send and receive Litecoin with a Ledger, HME Vault, a recovery phrase, or a private key." },
    ],
  }),
  component: WalletPage,
});

type Row = LtcAddress & { stats?: AddrStats; loading?: boolean; error?: string };

const ACCOUNT_LABELS: Record<LtcAccountType, string> = {
  bech32: "Native SegWit (BIP84 · ltc1…)",
  p2sh: "Wrapped SegWit (BIP49 · M…)",
  legacy: "Legacy (BIP44 · L…)",
};

function WalletPage() {
  const { source: initialSource } = Route.useSearch();
  const [accountType, setAccountType] = useState<LtcAccountType>("bech32");
  const [count, setCount] = useState(5);
  const [accountIndex, setAccountIndex] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [deepProgress, setDeepProgress] = useState<string>("");
  const [source, setSource] = useState<"ledger" | "seed" | "vault" | "key">(initialSource ?? "ledger");
  const [pairing, setPairing] = useState<VaultPairing | null>(null);
  useEffect(() => setPairing(loadPairing()), []);
  const usingVault = source === "vault" && pairing !== null;
  const [secret, setSecret] = useState<SeedSecret | null>(null);
  const [keySecret, setKeySecretState] = useState<PrivateKeySecret | null>(null);
  // Wipe the old key explicitly whenever it is replaced or forgotten, and once
  // more when the page is left. (Not an effect keyed on the key itself: that
  // would wipe a freshly imported key under React StrictMode.)
  const keyRef = useRef<PrivateKeySecret | null>(null);
  function setKeySecret(next: PrivateKeySecret | null) {
    const prev = keyRef.current;
    if (prev && prev !== next) prev.privateKey.fill(0);
    keyRef.current = next;
    setKeySecretState(next);
  }
  useEffect(() => () => { keyRef.current?.privateKey.fill(0); keyRef.current = null; }, []);
  const usingKey = source === "key" && keySecret !== null;
  const usingSeed = source === "seed" && secret !== null;
  const needsSetup = (source === "seed" && !secret) || (source === "vault" && !pairing) || (source === "key" && !keySecret);
  const [wifs, setWifs] = useState<Record<string, string>>({});

  function toggleWif(path: string) {
    setWifs((prev) => {
      if (prev[path]) {
        const next = { ...prev };
        delete next[path];
        return next;
      }
      if (!secret) return prev;
      try {
        return { ...prev, [path]: wifForPath(secret, path) };
      } catch (e) {
        toast.error(`Key export failed: ${e instanceof Error ? e.message : String(e)}`);
        return prev;
      }
    });
  }

  async function copyWif(wif: string) {
    try {
      await navigator.clipboard.writeText(wif);
      toast.success("Private key copied — handle with care");
    } catch {
      toast.error("Clipboard blocked by the browser");
    }
  }


  const totalConfirmed = useMemo(
    () => rows.reduce((s, r) => s + (r.stats?.confirmed ?? 0), 0),
    [rows],
  );
  const totalUnconfirmed = useMemo(
    () => rows.reduce((s, r) => s + (r.stats?.unconfirmed ?? 0), 0),
    [rows],
  );

  // Only addresses belonging to the currently selected script type + account
  // index can be spent in one transaction (one script type per tx).
  const purposeForType = accountType === "bech32" ? 84 : accountType === "p2sh" ? 49 : 44;
  const spendable = useMemo(() => {
    const prefix = `m/${purposeForType}'/2'/${accountIndex}'/`;
    return rows.filter((r) => (usingKey ? r.path === `private-key/${accountType}` : r.path.startsWith(prefix)) && (r.stats?.confirmed ?? 0) > 0);
  }, [rows, purposeForType, accountIndex, usingKey, accountType]);
  const receiveAddresses = useMemo<ReceiveAddress[]>(() => {
    const prefix = `m/${purposeForType}'/2'/${accountIndex}'/0/`;
    return rows
      .filter((r) => usingKey ? r.path === `private-key/${accountType}` : r.path.startsWith(prefix))
      .sort(
        (a, b) =>
          Number(a.path.split("/").pop()) - Number(b.path.split("/").pop()),
      )
      .map((r) => ({
        address: r.address,
        path: r.path,
        used: (r.stats?.txCount ?? 0) > 0,
      }));
  }, [rows, purposeForType, accountIndex, usingKey, accountType]);

  const spendableTotal = useMemo(
    () => spendable.reduce((s, r) => s + (r.stats?.confirmed ?? 0), 0),
    [spendable],
  );


  async function connect() {
    setConnecting(true);
    setRows([]);
    setWifs({});
    try {
      if (usingKey) {
        toast.info("Reading your imported-key address…");
      } else if (usingVault) {
        if (accountIndex !== 0) {
          setAccountIndex(0);
          toast.info("HME Vault shares account 0 only — reading account 0");
        }
      } else if (usingSeed) {
        toast.info("Deriving addresses from your seed…");
      } else {
        toast.info("Requesting Ledger — open the Litecoin app on your device");
      }
      const addrs = usingKey
        ? [privateKeyAddress(keySecret!, accountType)]
        : usingSeed
        ? deriveSeedAddresses(secret!, accountType, count, accountIndex, 0)
        : usingVault
        ? deriveVaultAddresses(pairing!, accountType, count, 0)
        : await getLtcAddresses(accountType, count, accountIndex, 0);
      const initial: Row[] = addrs.map((a) => ({ ...a, loading: true }));
      setRows(initial);
      // fetch balances in parallel
      await Promise.all(
        addrs.map(async (a, i) => {
          try {
            const stats = await getAddressStats(a.address);
            setRows((prev) => {
              const next = [...prev];
              next[i] = { ...next[i], stats, loading: false };
              return next;
            });
          } catch (e) {
            setRows((prev) => {
              const next = [...prev];
              next[i] = {
                ...next[i],
                loading: false,
                error: e instanceof Error ? e.message : "explorer error",
              };
              return next;
            });
          }
        }),
      );
      toast.success(`Loaded ${addrs.length} address${addrs.length === 1 ? "" : "es"}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`${usingSeed ? "Derivation" : "Ledger read"} failed: ${msg}`);
      // eslint-disable-next-line no-console
      console.error("[ltc-ledger]", e);
    } finally {
      setConnecting(false);
    }
  }

  async function deepScan() {
    if (source === "key") return;
    setDeepScanning(true);
    setRows([]);
    setWifs({});
    setDeepProgress(usingSeed || usingVault ? "Deriving addresses…" : "Opening Ledger…");
    const GAP_LIMIT = 20;
    const MAX_ACCOUNTS = usingVault ? 1 : 5; // Vault exports account 0 only
    const types: LtcAccountType[] = ["bech32", "p2sh", "legacy"];
    const found: Row[] = [];
    try {
      toast.info(
        usingSeed || usingVault
          ? "Deep scan — deriving from your seed"
          : "Deep scan — open the Litecoin app on your device",
      );
      // Build discovery plan: for each type × accountIndex × chain, walk
      // indices until GAP_LIMIT consecutive unused addresses are seen.
      // We can't precompute all jobs (each depends on previous results),
      // so we drive the derive callback with runtime bookkeeping.
      type Bucket = { type: LtcAccountType; account: number; chain: 0 | 1; lastUsed: number; nextIndex: number; done: boolean };
      const buckets: Bucket[] = [];
      for (const t of types) {
        for (let a = 0; a < MAX_ACCOUNTS; a++) {
          buckets.push({ type: t, account: a, chain: 0, lastUsed: -1, nextIndex: 0, done: false });
          buckets.push({ type: t, account: a, chain: 1, lastUsed: -1, nextIndex: 0, done: false });
        }
      }
      // Ledger Live lets users create account N without first using account
      // N-1, so we scan every account index up to MAX_ACCOUNTS regardless of
      // whether the previous one has activity.

      // Collect the next batch of jobs (one per active bucket).
      const buildBatch = (): Array<{ accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }> => {
        const jobs: Array<{ accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }> = [];
        for (const b of buckets) {
          if (b.done) continue;
          jobs.push({ accountType: b.type, accountIndex: b.account, chain: b.chain, index: b.nextIndex });
        }
        return jobs;
      };


      // Iterative rounds — each round derives one address per active bucket,
      // then updates bucket state from explorer stats and rebuilds the next round.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const jobs = buildBatch();
        if (jobs.length === 0) break;

        setDeepProgress(`Deriving ${jobs.length} address${jobs.length === 1 ? "" : "es"}…`);
        const roundResults: Array<{ job: typeof jobs[number]; addr: LtcAddress }> = [];
        if (usingVault) {
          for (const job of jobs) {
            if (!pairing!.ltc[String(job.accountType === "bech32" ? 84 : job.accountType === "p2sh" ? 49 : 44) as "84"]) {
              const b = buckets.find((x) => x.type === job.accountType && x.chain === job.chain && x.account === 0);
              if (b) b.done = true;
              continue;
            }
            const [addr] = deriveVaultAddresses(pairing!, job.accountType, 1, job.chain, job.index);
            roundResults.push({ job, addr });
          }
        } else if (usingSeed) {
          for (const job of jobs) {
            const [addr] = deriveSeedAddresses(
              secret!,
              job.accountType,
              1,
              job.accountIndex,
              job.chain,
              job.index,
            );
            roundResults.push({ job, addr });
          }
        } else {
          await deriveLtcAddresses(jobs, (job, addr) => {
            roundResults.push({ job, addr });
          });
        }

        // Look up stats for this round in parallel.
        setDeepProgress(`Checking balances for ${roundResults.length} address${roundResults.length === 1 ? "" : "es"}…`);
        await Promise.all(
          roundResults.map(async ({ job, addr }) => {
            const bucket = buckets.find(
              (b) => b.type === job.accountType && b.account === job.accountIndex && b.chain === job.chain,
            )!;
            try {
              const stats = await getAddressStats(addr.address);
              const used = stats.txCount > 0 || stats.confirmed > 0 || stats.unconfirmed > 0;
              if (used) {
                bucket.lastUsed = job.index;
                found.push({ ...addr, stats });
                setRows((prev) => {
                  const next = [...prev, { ...addr, stats } as Row];
                  // sort by path for stable display
                  next.sort((a, b) => a.path.localeCompare(b.path));
                  return next;
                });
              }
              bucket.nextIndex = job.index + 1;
              if (job.index - bucket.lastUsed >= GAP_LIMIT) {
                bucket.done = true;
              }
              // Track whether the account has any activity (any address used).
              // (No longer used to skip accounts, kept for potential future use.)

            } catch (e) {
              // On explorer error, retry next round by not advancing.
              // But avoid tight loops — mark it done to prevent lockup.
              bucket.done = true;
              // eslint-disable-next-line no-console
              console.warn("[deep-scan]", addr.address, e);
            }
          }),
        );
      }

      setDeepProgress("");
      toast.success(`Deep scan complete · ${found.length} used address${found.length === 1 ? "" : "es"}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Deep scan failed: ${msg}`);
      // eslint-disable-next-line no-console
      console.error("[ltc-ledger] deep scan", e);
    } finally {
      setDeepScanning(false);
      setDeepProgress("");
    }
  }



  async function verify(row: Row, _index?: number) {
    setVerifying(row.address);
    try {
      // Read type/account/chain/index from the row's own path (Deep Scan mixes them).
      const m = row.path.match(/^m\/(\d+)'\/2'\/(\d+)'\/(\d+)\/(\d+)$/);
      if (!m) throw new Error(`Unrecognised path ${row.path}`);
      const type: LtcAccountType = m[1] === "84" ? "bech32" : m[1] === "49" ? "p2sh" : "legacy";
      toast.info("Confirm the address on your Ledger…");
      const shown = await verifyLtcAddress(type, Number(m[4]), Number(m[2]), Number(m[3]) as 0 | 1);
      if (shown === row.address) {
        toast.success("Address matches");
      } else {
        toast.error("Address mismatch — do not use this address");
      }
    } catch (e) {
      toast.error(`Verify failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setVerifying(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Toaster />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="font-mono text-2xl font-bold tracking-tight sm:text-4xl">
          Litecoin Wallet
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {source === "ledger"
            ? "Open the Litecoin app on your device, then click Connect."
            : source === "vault"
            ? "Pair your offline HME Vault phone — watch balances here, sign by QR."
            : source === "key"
            ? "Import a Litecoin private key — read its address and sign in this browser."
            : "Import a BIP39 recovery phrase — derived and signed in your browser."}
        </p>

        <Card className="mt-8 p-4 sm:p-6">
          <Tabs value={source} onValueChange={(v) => { if (connecting || deepScanning) return; setRows([]); setWifs({}); setKeySecret(null); setSource(v as "ledger" | "seed" | "vault" | "key"); }}>
            <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
              <TabsTrigger value="ledger">Ledger device</TabsTrigger>
              <TabsTrigger value="seed">Recovery phrase</TabsTrigger>
              <TabsTrigger value="vault">HME Vault</TabsTrigger>
              <TabsTrigger value="key">Private key</TabsTrigger>
            </TabsList>
          </Tabs>
        </Card>

        {source === "key" && <PrivateKeyUnlock disabled={connecting || deepScanning} secret={keySecret} onChange={(s) => { setRows([]); setWifs({}); setKeySecret(s); setAccountIndex(0); if (s && !s.compressed) setAccountType("legacy"); }} />}
        {source === "seed" && <SeedUnlock secret={secret} onChange={(s) => { setRows([]); setWifs({}); setSecret(s); }} />}
        {source === "vault" && <VaultPair pairing={pairing} onChange={(p) => { setRows([]); setPairing(p); }} />}

        <Card className="mt-6 p-4 sm:p-6">
          <Tabs
            value={accountType}
            onValueChange={(v) => { if (connecting || deepScanning) return; if (source === "key") setRows([]); setAccountType(v as LtcAccountType); }}
          >
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger className="px-1 text-[10px] sm:text-sm" value="bech32" disabled={usingKey && !keySecret?.compressed}>Native SegWit</TabsTrigger>
              <TabsTrigger className="px-1 text-[10px] sm:text-sm" value="p2sh" disabled={usingKey && !keySecret?.compressed}>Wrapped SegWit</TabsTrigger>
              <TabsTrigger className="px-1 text-[10px] sm:text-sm" value="legacy">Legacy</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
            {ACCOUNT_LABELS[accountType]}
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <Label htmlFor="acct" className="font-mono text-xs uppercase tracking-widest">
                Account index
              </Label>
              <Input
                id="acct"
                disabled={source === "key"}
                type="number"
                min={0}
                value={source === "key" ? 0 : accountIndex}
                onChange={(e) => setAccountIndex(Math.max(0, Number(e.target.value) || 0))}
                className="mt-2 font-mono"
              />
            </div>
            <div>
              <Label htmlFor="cnt" className="font-mono text-xs uppercase tracking-widest">
                Addresses to read
              </Label>
              <Input
                id="cnt"
                disabled={source === "key"}
                type="number"
                min={1}
                max={50}
                value={source === "key" ? 1 : count}
                onChange={(e) =>
                  setCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))
                }
                className="mt-2 font-mono"
              />
            </div>
            <Button
              onClick={connect}
              disabled={connecting || needsSetup}
              className="font-mono"
            >
              {connecting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Reading…
                </>
              ) : usingKey ? (
                <>Read private-key address →</>
              ) : source === "key" ? (
                <>Load a private key first</>
              ) : usingSeed ? (
                <>Derive addresses →</>
              ) : usingVault ? (
                <>Read watch-only →</>
              ) : source === "vault" ? (
                <>Pair your Vault first</>
              ) : source === "seed" ? (
                <>Load a seed first</>
              ) : (
                <>Connect Ledger →</>
              )}
            </Button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
            <Button
              onClick={deepScan}
              disabled={deepScanning || connecting || needsSetup || source === "key"}
              variant="secondary"
              className="font-mono"
            >
              {deepScanning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deep scanning…
                </>
              ) : (
                <>Deep Scan All Accounts</>
              )}
            </Button>
            <p className="text-xs text-muted-foreground">
              Walks BIP84 / BIP49 / BIP44 across accounts 0–4, both receive &
              change chains, with a gap limit of 20. This is how Ledger Live
              discovers your full balance.
            </p>
            {deepProgress && (
              <p className="w-full font-mono text-xs text-muted-foreground">{deepProgress}</p>
            )}
          </div>
        </Card>



        {rows.length > 0 && (
          <Card className="mt-6 p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Balances
              </div>
              <div className="font-mono text-sm">
                <span className="text-foreground">{formatLtc(totalConfirmed)}</span>
                <span className="text-muted-foreground"> LTC</span>
                {totalUnconfirmed !== 0 && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ({formatLtc(totalUnconfirmed)} pending)
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {rows.map((r, i) => (
                <div
                  key={r.path}
                  className="rounded border border-border p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-mono text-xs text-muted-foreground">{r.path}</div>
                    <div className="font-mono text-sm">
                      {r.loading ? (
                        <span className="text-muted-foreground">loading…</span>
                      ) : r.error ? (
                        <span className="text-destructive">{r.error}</span>
                      ) : r.stats ? (
                        <>
                          <span className="text-foreground">
                            {formatLtc(r.stats.confirmed)}
                          </span>
                          <span className="text-muted-foreground"> LTC</span>
                          {r.stats.unconfirmed !== 0 && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({formatLtc(r.stats.unconfirmed)} pending)
                            </span>
                          )}
                          <span className="ml-2 text-xs text-muted-foreground">
                            · {r.stats.txCount} tx
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 break-all font-mono text-sm text-foreground">
                    {r.address}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {source === "ledger" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => verify(r, i)}
                        disabled={verifying !== null}
                        className="font-mono text-xs"
                      >
                        {verifying === r.address ? (
                          <>
                            <Loader2 className="mr-1 h-3 w-3 animate-spin" /> Verifying…
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="mr-1 h-3 w-3" /> Verify on device
                          </>
                        )}
                      </Button>
                    )}
                    {usingSeed && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="font-mono text-xs"
                        onClick={() => toggleWif(r.path)}
                      >
                        {wifs[r.path] ? (
                          <>
                            <EyeOff className="mr-1 h-3 w-3" /> Hide key
                          </>
                        ) : (
                          <>
                            <KeyRound className="mr-1 h-3 w-3" /> Show private key (WIF)
                          </>
                        )}
                      </Button>
                    )}
                    <a
                      href={explorerUrl(r.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-accent"
                    >
                      <ExternalLink className="mr-1 h-3 w-3" /> Explorer
                    </a>
                  </div>
                  {wifs[r.path] && (
                    <div className="mt-3 rounded border border-destructive/50 bg-destructive/5 p-3" {...NEVER_RECORD}>
                      <div className="font-mono text-xs uppercase tracking-widest text-destructive">
                        Private key (WIF · compressed)
                      </div>
                      <div className="mt-2 break-all font-mono text-sm text-foreground">
                        {wifs[r.path]}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="font-mono text-xs"
                          onClick={() => copyWif(wifs[r.path])}
                        >
                          <Copy className="mr-1 h-3 w-3" /> Copy WIF
                        </Button>
                        <span className="text-xs text-muted-foreground">
                          Anyone with this key can spend this address. Never share or paste it online.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <ReceivePanel
          addresses={receiveAddresses}
          verifying={verifying}
          onVerify={
            usingSeed || usingKey || source === "vault"
              ? undefined
              : async (a) => {
                  const idx = Number(a.path.split("/").pop());
                  const row = rows.find((r) => r.address === a.address);
                  if (row) await verify(row, idx);
                }
          }
        />

        <SendPanel
          key={`${source}-${accountType}-${accountIndex}-${keySecret ? privateKeyAddress(keySecret, keySecret.compressed ? accountType : "legacy").address : "none"}`}
          accountType={accountType}
          accountIndex={accountIndex}
          sources={spendable.map((r) => ({ address: r.address, path: r.path }))}
          available={spendableTotal}
          disabled={connecting || deepScanning}
          secret={usingKey ? keySecret : usingSeed ? secret : null}
          vault={usingVault ? pairing : null}
        />



        <div className="mt-8 rounded border border-border/70 bg-muted/20 p-4 text-xs text-muted-foreground">
          <p>
            {source === "ledger"
              ? "Ledger mode requires desktop Chrome, Edge, Brave, or Opera over HTTPS. Install the Litecoin app via Ledger Live and open it before clicking Connect."
              : source === "vault"
              ? "Vault mode is watch-only here: only public keys are stored in this browser. Transactions are built here, signed offline on your HME Vault phone, and scanned back for broadcast."
              : source === "key"
              ? "Private-key mode signs in your browser. The key stays in tab memory only. Read each address type separately to find your coins; uncompressed keys are Legacy only. Change returns to the same address. Forgetting the key does not erase your backup."
              : "Seed mode derives keys and signs transactions entirely in your browser. The phrase lives in memory only — it is never stored or transmitted. Use a hardware wallet for large balances."}{" "}
            Balances come from the public litecoinspace.org API.
          </p>
        </div>
      </main>
    </div>
  );
}

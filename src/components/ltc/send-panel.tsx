import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ExternalLink, Loader2, ScanLine, Send } from "lucide-react";

import type { LtcAccountType } from "@/lib/ltc/ledger-btc";
import { broadcastTx, formatLtc, getFeeRates, parseLtc, txUrl } from "@/lib/ltc/explorer";
import { isValidLtcAddress } from "@/lib/ltc/address";
import { sendLtc, type SendResult, type SourceAddress } from "@/lib/ltc/send";
import { prepareSeedSend, broadcastSeedSend, feeLooksHigh, MAX_FEE_RATE, type PreparedSeedSend } from "@/lib/ltc/send-seed";
import type { PrivateKeySecret } from "@/lib/ltc/private-key";
import type { SeedSecret } from "@/lib/ltc/keys";
import { prepareVaultSend, verifySignedTx, type PreparedVaultSend, type VaultPairing } from "@/lib/ltc/vault";
import { PartCollector } from "@/lib/ltc/qr-parts";
import { AnimatedQr } from "./animated-qr";
import { QrScanDialog } from "./qr-scan-dialog";

type Props = {
  accountType: LtcAccountType;
  accountIndex: number;
  /** Scanned addresses for this account (full m/... paths). */
  sources: SourceAddress[];
  /** Spendable confirmed balance across those addresses, in litoshis. */
  available: number;
  disabled?: boolean;
  /** When set, sign locally from this seed instead of on a Ledger. */
  secret?: SeedSecret | PrivateKeySecret | null;
  /** When set, build a PSBT for HME Vault to sign by QR. */
  vault?: VaultPairing | null;
};

export function SendPanel({ accountType, accountIndex, sources, available, disabled, secret, vault }: Props) {
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [sendMax, setSendMax] = useState(false);
  const [feeRate, setFeeRate] = useState(6);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<SendResult | null>(null);
  const [prepared, setPrepared] = useState<PreparedVaultSend | null>(null);
  const [review, setReview] = useState<PreparedSeedSend | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [broadcasting, setBroadcasting] = useState(false);
  const collector = useRef(new PartCollector());

  useEffect(() => {
    let alive = true;
    getFeeRates()
      .then((f) => {
        if (alive) setFeeRate(Math.max(1, f.halfHourFee || f.hourFee || 6));
      })
      .catch(() => { /* keep default */ });
    return () => {
      alive = false;
    };
  }, []);

  const addressOk = useMemo(() => (to.trim() ? isValidLtcAddress(to) : null), [to]);

  async function submit() {
    setResult(null);
    let litoshis = 0;
    if (!sendMax) {
      try {
        litoshis = parseLtc(amount);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Bad amount");
        return;
      }
    }
    if (feeRate > MAX_FEE_RATE) {
      toast.error(`Fee of ${feeRate} lit/vB is far too high — check for a typo (max ${MAX_FEE_RATE}).`);
      return;
    }
    setSending(true);
    try {
      if (secret && !vault) {
        const p = await prepareSeedSend({ accountType, accountIndex, sources, to: to.trim(), amount: litoshis, sendMax, feeRate, secret, onProgress: setProgress });
        setReview(p);
        return;
      }
      if (vault) {
        const p = await prepareVaultSend({
          pairing: vault,
          accountType,
          sources,
          to: to.trim(),
          amount: litoshis,
          sendMax,
          feeRate,
          onProgress: setProgress,
        });
        setPrepared(p);
        return;
      }
      const args = {
        accountType,
        accountIndex,
        sources,
        to: to.trim(),
        amount: litoshis,
        sendMax,
        feeRate,
        onProgress: setProgress,
      };
      const r = await sendLtc(args);
      setResult(r);
      setTo("");
      setAmount("");
      setSendMax(false);
      toast.success(`Sent ${formatLtc(r.amount)} LTC`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Send failed: ${msg}`);
      // eslint-disable-next-line no-console
      console.error("[ltc-send]", e);
    } finally {
      setSending(false);
      setProgress("");
    }
  }

  async function onSignedScan(code: string) {
    if (!prepared || broadcasting) return;
    try {
      const full = collector.current.add(code.trim());
      if (full === null) {
        const { have, total } = collector.current.progress;
        setScanStatus(`Got part ${have} of ${total} — keep scanning…`);
        return;
      }
      const { hex } = verifySignedTx(full, prepared);
      setScanOpen(false);
      setBroadcasting(true);
      const txid = await broadcastTx(hex);
      setResult({ txid, amount: prepared.amount, fee: prepared.fee, inputs: prepared.inputs, change: prepared.change });
      setPrepared(null);
      setTo("");
      setAmount("");
      setSendMax(false);
      toast.success(`Sent ${formatLtc(prepared.amount)} LTC`);
    } catch (e) {
      collector.current = new PartCollector();
      setScanStatus("");
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBroadcasting(false);
    }
  }

  async function confirmSeedSend() {
    if (!review) return;
    setBroadcasting(true);
    try {
      const r = await broadcastSeedSend(review);
      setResult(r);
      setReview(null);
      setTo("");
      setAmount("");
      setSendMax(false);
      toast.success(`Sent ${formatLtc(r.amount)} LTC`);
    } catch (e) {
      toast.error(`Send failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBroadcasting(false);
    }
  }

  if (review) {
    const high = feeLooksHigh(review.fee, review.amount);
    return (
      <Card className="mt-6 border-primary/50 p-4 sm:p-6">
        <div className="font-mono text-xs uppercase tracking-widest text-primary">Review before sending</div>
        <p className="mt-2 text-xs text-muted-foreground">Signed in your browser but not sent yet. Check every line — once sent it can't be undone.</p>
        <dl className="mt-4 grid gap-1 font-mono text-sm">
          <div>Send · {formatLtc(review.amount)} LTC</div>
          <div className="break-all">To · {review.to}</div>
          <div className={high ? "text-destructive" : "text-muted-foreground"}>
            Fee · {formatLtc(review.fee)} LTC{review.amount > 0 ? ` (${((review.fee / review.amount) * 100).toFixed(2)}% of amount)` : ""} · {review.inputs} input{review.inputs === 1 ? "" : "s"}
          </div>
          {review.change > 0 && (
            <div className="break-all text-muted-foreground">Change · {formatLtc(review.change)} LTC → {review.changeAddress}</div>
          )}
        </dl>
        {high && (
          <p className="mt-3 font-mono text-xs text-destructive">Warning: this fee is unusually large compared to the amount. Double-check the fee rate.</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button className="font-mono" disabled={broadcasting} onClick={confirmSeedSend}>
            {broadcasting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            {broadcasting ? "Sending…" : "Confirm & send"}
          </Button>
          <Button variant="outline" className="font-mono" disabled={broadcasting} onClick={() => setReview(null)}>Cancel</Button>
        </div>
      </Card>
    );
  }

  if (prepared) {
    return (
      <Card className="mt-6 border-primary/50 p-4 sm:p-6">
        <div className="font-mono text-xs uppercase tracking-widest text-primary">Sign on HME Vault</div>
        <ol className="mt-2 list-decimal pl-5 text-xs text-muted-foreground">
          <li>On your Vault phone open <b>Sign</b>, choose <b>Litecoin (LTC)</b>, and scan this QR.</li>
          <li>Check the amount and address on the Vault, then approve.</li>
          <li>Click <b>Scan signed transaction</b> below and scan the QR the Vault shows.</li>
        </ol>
        <dl className="mt-4 grid gap-1 font-mono text-xs">
          <div>Send · {formatLtc(prepared.amount)} LTC</div>
          <div className="break-all">To · {prepared.to}</div>
          <div className="text-muted-foreground">Fee · {formatLtc(prepared.fee)} LTC · {prepared.inputs} input{prepared.inputs === 1 ? "" : "s"}</div>
          {prepared.change > 0 && (
            <div className="break-all text-muted-foreground">Change · {formatLtc(prepared.change)} LTC → {prepared.changeAddress}</div>
          )}
        </dl>
        <div className="mt-5">
          <AnimatedQr text={prepared.psbtBase64} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            className="font-mono"
            disabled={broadcasting}
            onClick={() => { collector.current = new PartCollector(); setScanStatus(""); setScanOpen(true); }}
          >
            {broadcasting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ScanLine className="mr-2 h-4 w-4" />}
            {broadcasting ? "Broadcasting…" : "Scan signed transaction"}
          </Button>
          <Button variant="outline" className="font-mono" onClick={() => setPrepared(null)}>Cancel</Button>
        </div>
        <QrScanDialog
          open={scanOpen}
          title="Scan signed transaction"
          status={scanStatus || undefined}
          onClose={() => setScanOpen(false)}
          onScan={onSignedScan}
        />
      </Card>
    );
  }

  if (result) {
    return (
      <Card className="mt-6 border-primary/50 p-4 sm:p-6">
        <div className="font-mono text-xs uppercase tracking-widest text-primary">Sent</div>
        <div className="mt-3 font-mono text-2xl">
          {formatLtc(result.amount)} <span className="text-muted-foreground text-base">LTC</span>
        </div>
        <dl className="mt-4 grid gap-1 font-mono text-xs text-muted-foreground">
          <div>Fee · {formatLtc(result.fee)} LTC</div>
          <div>Inputs spent · {result.inputs}</div>
          {result.change > 0 && <div>Change · {formatLtc(result.change)} LTC</div>}
        </dl>
        <div className="mt-3 break-all font-mono text-xs">{result.txid}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={txUrl(result.txid)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-input bg-background px-3 py-1.5 font-mono text-xs transition-colors hover:bg-accent"
          >
            <ExternalLink className="mr-1 h-3 w-3" /> View on explorer
          </a>
          <Button size="sm" variant="secondary" className="font-mono text-xs" onClick={() => setResult(null)}>
            Send another
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="mt-6 p-4 sm:p-6">
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Send LTC
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Spends the scanned addresses of this account ({sources.length} address
        {sources.length === 1 ? "" : "es"} · {formatLtc(available)} LTC available). Change returns
        {secret && "privateKey" in secret ? "to the same imported-key address (a single key cannot create fresh change addresses)." : "to a fresh address on the same account."}{" "}
        {vault ? "Signed offline on your HME Vault phone by QR." : secret ? "Signed locally in your browser from the imported key or phrase." : "Your Ledger signs and confirms every output."}
      </p>

      <div className="mt-5 grid gap-4">
        <div>
          <Label htmlFor="to" className="font-mono text-xs uppercase tracking-widest">
            Recipient address
          </Label>
          <Input
            id="to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="ltc1… / M… / L…"
            className="mt-2 break-all font-mono"
          />
          {addressOk === false && (
            <p className="mt-1 font-mono text-xs text-destructive">Not a valid Litecoin address</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <div>
            <Label htmlFor="amt" className="font-mono text-xs uppercase tracking-widest">
              Amount (LTC)
            </Label>
            <Input
              id="amt"
              value={sendMax ? "" : amount}
              disabled={sendMax}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00000000"
              className="mt-2 font-mono"
            />
          </div>
          <Button
            type="button"
            variant={sendMax ? "default" : "outline"}
            className="font-mono text-xs"
            onClick={() => setSendMax((v) => !v)}
          >
            Max
          </Button>
          <div>
            <Label htmlFor="fee" className="font-mono text-xs uppercase tracking-widest">
              Fee (lit/vB)
            </Label>
            <Input
              id="fee"
              type="number"
              min={1}
              max={MAX_FEE_RATE}
              value={feeRate}
              onChange={(e) => setFeeRate(Math.max(1, Number(e.target.value) || 1))}
              className="mt-2 font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={submit}
            disabled={sending || disabled || !sources.length || !to.trim() || (!sendMax && !amount)}
            className="font-mono"
          >
            {sending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing…
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" /> {vault ? "Create Vault QR" : secret ? "Review send" : "Review on Ledger"}
              </>
            )}
          </Button>
          {!sources.length && (
            <p className="text-xs text-muted-foreground">
              Scan addresses first — the scan defines what can be spent.
            </p>
          )}
          {progress && <p className="font-mono text-xs text-muted-foreground">{progress}</p>}
        </div>
      </div>
    </Card>
  );
}

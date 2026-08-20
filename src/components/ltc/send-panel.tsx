import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ExternalLink, Loader2, Send } from "lucide-react";

import type { LtcAccountType } from "@/lib/ltc/ledger-btc";
import { formatLtc, getFeeRates, parseLtc, txUrl } from "@/lib/ltc/explorer";
import { isValidLtcAddress } from "@/lib/ltc/address";
import { sendLtc, type SendResult, type SourceAddress } from "@/lib/ltc/send";
import { sendLtcFromSeed } from "@/lib/ltc/send-seed";
import type { SeedSecret } from "@/lib/ltc/keys";

type Props = {
  accountType: LtcAccountType;
  accountIndex: number;
  /** Scanned addresses for this account (full m/... paths). */
  sources: SourceAddress[];
  /** Spendable confirmed balance across those addresses, in litoshis. */
  available: number;
  disabled?: boolean;
  /** When set, sign locally from this seed instead of on a Ledger. */
  secret?: SeedSecret | null;
};

export function SendPanel({ accountType, accountIndex, sources, available, disabled, secret }: Props) {
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [sendMax, setSendMax] = useState(false);
  const [feeRate, setFeeRate] = useState(6);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<SendResult | null>(null);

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
    setSending(true);
    try {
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
      const r = secret
        ? await sendLtcFromSeed({ ...args, secret })
        : await sendLtc(args);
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
        to a fresh address on the same account.{" "}
        {secret ? "Signed locally in your browser from the imported seed." : "Your Ledger signs and confirms every output."}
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
                <Send className="mr-2 h-4 w-4" /> {secret ? "Sign & send" : "Review on Ledger"}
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

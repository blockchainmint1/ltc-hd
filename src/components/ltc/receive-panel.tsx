import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Copy, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { explorerUrl } from "@/lib/ltc/explorer";

export type ReceiveAddress = {
  address: string;
  path: string;
  used: boolean;
};

type Props = {
  /** Receive-chain addresses for the selected account, in path order. */
  addresses: ReceiveAddress[];
  /** Verify the address on a Ledger; omitted in seed mode. */
  onVerify?: (addr: ReceiveAddress) => Promise<void>;
  verifying?: string | null;
};

export function ReceivePanel({ addresses, onVerify, verifying }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [png, setPng] = useState<string | null>(null);

  const nextUnused = useMemo(
    () => addresses.find((a) => !a.used) ?? addresses[0] ?? null,
    [addresses],
  );
  const current = useMemo(
    () => addresses.find((a) => a.address === selected) ?? nextUnused,
    [addresses, selected, nextUnused],
  );

  const uri = useMemo(() => {
    if (!current) return "";
    const params = new URLSearchParams();
    const amt = Number(amount);
    if (amount.trim() && Number.isFinite(amt) && amt > 0) params.set("amount", String(amt));
    if (label.trim()) params.set("label", label.trim());
    const q = params.toString();
    return `litecoin:${current.address}${q ? `?${q}` : ""}`;
  }, [current, amount, label]);

  useEffect(() => {
    let alive = true;
    if (!uri) {
      setPng(null);
      return;
    }
    QRCode.toDataURL(uri, { margin: 1, width: 320, errorCorrectionLevel: "M" })
      .then((d) => {
        if (alive) setPng(d);
      })
      .catch(() => {
        if (alive) setPng(null);
      });
    return () => {
      alive = false;
    };
  }, [uri]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Clipboard blocked by the browser");
    }
  }

  return (
    <Card className="mt-6 p-4 sm:p-6">
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Receive LTC
      </div>

      {!current ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Scan addresses first — the next unused receive address will show here
          with a QR code.
        </p>
      ) : (
        <div className="mt-4 grid gap-6 md:grid-cols-[auto_1fr] md:items-start">
          <div className="mx-auto rounded bg-white p-3">
            {png ? (
              <img src={png} alt="Litecoin address QR code" className="h-48 w-48" />
            ) : (
              <div className="flex h-48 w-48 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-black/50" />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="font-mono text-xs text-muted-foreground">{current.path}</div>
            <div className="mt-1 break-all font-mono text-sm text-foreground">
              {current.address}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {current.used
                ? "This address has prior activity — reusing it hurts your privacy."
                : "Fresh address, no prior activity."}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="rq-amt" className="font-mono text-xs uppercase tracking-widest">
                  Request amount (LTC)
                </Label>
                <Input
                  id="rq-amt"
                  inputMode="decimal"
                  placeholder="optional"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-2 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="rq-label" className="font-mono text-xs uppercase tracking-widest">
                  Label
                </Label>
                <Input
                  id="rq-label"
                  placeholder="optional"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-2 font-mono"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="font-mono text-xs"
                onClick={() => copy(current.address, "Address")}
              >
                <Copy className="mr-1 h-3 w-3" /> Copy address
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="font-mono text-xs"
                onClick={() => copy(uri, "Payment URI")}
              >
                <Copy className="mr-1 h-3 w-3" /> Copy payment URI
              </Button>
              {onVerify && (
                <Button
                  size="sm"
                  variant="outline"
                  className="font-mono text-xs"
                  disabled={verifying !== null && verifying !== undefined}
                  onClick={() => onVerify(current)}
                >
                  {verifying === current.address ? (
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
              <a
                href={explorerUrl(current.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-accent"
              >
                <ExternalLink className="mr-1 h-3 w-3" /> Explorer
              </a>
            </div>

            {addresses.length > 1 && (
              <div className="mt-5">
                <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                  Other receive addresses
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {addresses.map((a) => (
                    <button
                      key={a.path}
                      type="button"
                      onClick={() => setSelected(a.address)}
                      className={`rounded border px-2 py-1 font-mono text-xs transition-colors ${
                        a.address === current.address
                          ? "border-primary text-primary"
                          : "border-border text-muted-foreground hover:border-primary/60"
                      }`}
                    >
                      /{a.path.split("/").slice(-2).join("/")}
                      {a.used ? " ·used" : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

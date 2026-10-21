import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Camera, Unlink } from "lucide-react";
import { clearPairing, parsePairing, savePairing, type VaultPairing } from "@/lib/ltc/vault";
import { PartCollector } from "@/lib/ltc/qr-parts";
import { QrScanDialog } from "./qr-scan-dialog";

export function VaultPair({
  pairing,
  onChange,
}: {
  pairing: VaultPairing | null;
  onChange: (p: VaultPairing | null) => void;
}) {
  const [text, setText] = useState("");
  const [scanning, setScanningRaw] = useState(false);
  const [status, setStatus] = useState<string | undefined>();
  const collector = useRef(new PartCollector());
  const setScanning = (v: boolean) => {
    collector.current = new PartCollector();
    setStatus(undefined);
    setScanningRaw(v);
  };

  function accept(raw: string) {
    try {
      const p = parsePairing(raw);
      savePairing(p);
      onChange(p);
      setText("");
      setScanning(false);
      toast.success("HME Vault paired (watch-only)");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invalid pairing code");
    }
  }

  if (pairing) {
    return (
      <Card className="mt-6 p-4 sm:p-6">
        <div className="font-mono text-xs uppercase tracking-widest text-primary">HME Vault paired</div>
        <p className="mt-2 text-xs text-muted-foreground">
          Watch-only · fingerprint <span className="font-mono text-foreground">{pairing.fp}</span> ·
          account 0 · {Object.keys(pairing.ltc).map((p) => `BIP${p}`).join(", ")}. Spending is signed on
          your Vault phone by QR.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-4 font-mono text-xs"
          onClick={() => { clearPairing(); onChange(null); }}
        >
          <Unlink className="mr-1 h-3 w-3" /> Unpair
        </Button>
      </Card>
    );
  }

  return (
    <Card className="mt-6 p-4 sm:p-6">
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Pair HME Vault</div>
      <p className="mt-2 text-xs text-muted-foreground">
        On your Vault phone open the seed → <b>Show addresses &amp; watch-only QR</b> → “Pair with online
        wallet”. Scan it here. Only public keys are shared — they can't spend, but they do reveal your
        history, so keep them private.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => setScanning(true)} className="font-mono">
          <Camera className="mr-2 h-4 w-4" /> Scan pairing QR
        </Button>
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='…or paste the pairing code {"hmvault":1,…}'
        className="mt-4 font-mono text-xs"
        rows={3}
      />
      {text.trim() && (
        <Button size="sm" variant="secondary" className="mt-2 font-mono text-xs" onClick={() => accept(text)}>
          Pair
        </Button>
      )}
      <QrScanDialog
        open={scanning}
        title="Scan Vault pairing QR"
        onClose={() => setScanning(false)}
        status={status}
        onScan={(t) => {
          try {
            const full = collector.current.add(t.trim());
            if (full === null) {
              const p = collector.current.progress;
              setStatus(`Got part ${p.have} of ${p.total} — keep scanning…`);
              return;
            }
            if (full.trim().startsWith("{")) accept(full);
            else setStatus("Read a QR, but it isn't a Vault pairing code. Use “Pair with online wallet”.");
          } catch (e) {
            collector.current = new PartCollector();
            setStatus(e instanceof Error ? e.message : "Couldn't read that QR");
          }
        }}
      />
    </Card>
  );
}

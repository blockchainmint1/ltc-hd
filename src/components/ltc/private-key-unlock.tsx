import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ScanLine } from "lucide-react";
import { QrScanDialog } from "./qr-scan-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { importPrivateKey, looksLikeHexKey, type PrivateKeySecret } from "@/lib/ltc/private-key";
import { NEVER_RECORD, NO_PASSWORD_MANAGER } from "@/lib/ltc/secret-input";

type Props = { disabled?: boolean; secret: PrivateKeySecret | null; onChange: (secret: PrivateKeySecret | null) => void };
export function PrivateKeyUnlock({ secret, onChange, disabled }: Props) {
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState(false);
  const [hexUncompressed, setHexUncompressed] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | undefined>(undefined);
  // The scanned key goes into the (hidden) box for review; nothing loads until "Load private key".
  function onScan(text: string) {
    const scanned = text.trim();
    try {
      importPrivateKey(scanned).privateKey.fill(0); // format check only
    } catch (e) {
      setScanStatus(`Not a Litecoin private key: ${e instanceof Error ? e.message : "unreadable code"}. Keep the code steady, or try another.`);
      return;
    }
    setValue(scanned); setScanning(false); setScanStatus(undefined);
    toast.success("Private key scanned — press Load private key to use it");
  }
  function load() {
    try {
      const imported = importPrivateKey(value, { hexUncompressed });
      setValue(""); setReveal(false); setHexUncompressed(false); onChange(imported);
      toast.success("Private key loaded in memory for this tab only");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Invalid private key"); }
  }
  return <Card className="mt-6 p-4 sm:p-6" {...NEVER_RECORD}>
    <div className="font-mono text-xs uppercase tracking-widest text-primary">{secret ? "Private key loaded" : "Import a private key"}</div>
    <p className="mt-2 text-xs text-muted-foreground">Paste or scan a Litecoin mainnet WIF or 64 hexadecimal characters (for hex you can choose the old uncompressed style below). One key, not a recovery phrase: it cannot create a family of new addresses. Never paste a key into chat.</p>
    <p className="mt-2 text-xs text-muted-foreground">Kept only in this tab’s memory, never saved or sent. Reloading or closing the tab clears it. Use a hardware wallet for large balances. A pasted key also stays on your clipboard — copy something else afterwards to clear it.</p>
    {secret ? <Button variant="secondary" className="mt-4 font-mono" disabled={disabled} onClick={() => onChange(null)}>Forget private key</Button> : <>
      <Label htmlFor="private-key" className="mt-4 block font-mono text-xs">Private key (WIF or hex)</Label>
      <Input id="private-key" type={reveal ? "text" : "password"} name="ltc-key" autoComplete="off" spellCheck={false} autoCapitalize="none" {...NO_PASSWORD_MANAGER} value={value} onChange={(e) => setValue(e.target.value)} className="mt-2 font-mono" />
      {looksLikeHexKey(value) && <div className="mt-3 flex items-start gap-2">
        <Checkbox id="hex-uncompressed" className="mt-0.5" checked={hexUncompressed} onCheckedChange={(c) => setHexUncompressed(c === true)} />
        <Label htmlFor="hex-uncompressed" className="text-xs font-normal leading-snug text-muted-foreground">Old-style (uncompressed) key. Tick this if the key came from an old wallet and your <span className="font-mono">L…</span> address shows no coins without it.</Label>
      </div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button className="font-mono" disabled={disabled || !value.trim()} onClick={load}>Load private key</Button>
        <Button variant="outline" disabled={disabled} onClick={() => { setScanStatus(undefined); setScanning(true); }}><ScanLine className="mr-2 h-4 w-4" /> Scan QR code</Button>
        <Button variant="outline" onClick={() => setReveal(!reveal)}>{reveal ? "Hide private key" : "Show private key"}</Button>
      </div>
      <QrScanDialog open={scanning} onClose={() => setScanning(false)} onScan={onScan} title="Scan private key QR" {...(scanStatus ? { status: scanStatus } : {})} />
    </>}
  </Card>;
}

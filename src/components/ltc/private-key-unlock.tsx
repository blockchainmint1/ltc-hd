import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { importPrivateKey, type PrivateKeySecret } from "@/lib/ltc/private-key";

type Props = { disabled?: boolean; secret: PrivateKeySecret | null; onChange: (secret: PrivateKeySecret | null) => void };
export function PrivateKeyUnlock({ secret, onChange, disabled }: Props) {
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState(false);
  function load() {
    try {
      const imported = importPrivateKey(value);
      setValue(""); setReveal(false); onChange(imported);
      toast.success("Private key loaded in memory for this tab only");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Invalid private key"); }
  }
  return <Card className="mt-6 p-4 sm:p-6">
    <div className="font-mono text-xs uppercase tracking-widest text-primary">{secret ? "Private key loaded" : "Import a private key"}</div>
    <p className="mt-2 text-xs text-muted-foreground">Litecoin mainnet WIF or 64 hexadecimal characters (hex uses a compressed public key). One key, not a recovery phrase: it cannot create a family of new addresses. Never paste a key into chat.</p>
    <p className="mt-2 text-xs text-muted-foreground">Kept only in this tab’s memory, never saved or sent. Reloading or closing the tab clears it. Use a hardware wallet for large balances.</p>
    {secret ? <Button variant="secondary" className="mt-4 font-mono" disabled={disabled} onClick={() => onChange(null)}>Forget private key</Button> : <>
      <Label htmlFor="private-key" className="mt-4 block font-mono text-xs">Private key (WIF or hex)</Label>
      <Input id="private-key" type={reveal ? "text" : "password"} autoComplete="off" spellCheck={false} autoCapitalize="none" value={value} onChange={(e) => setValue(e.target.value)} className="mt-2 font-mono" />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button className="font-mono" disabled={disabled || !value.trim()} onClick={load}>Load private key</Button>
        <Button variant="outline" onClick={() => setReveal(!reveal)}>{reveal ? "Hide private key" : "Show private key"}</Button>
      </div>
    </>}
  </Card>;
}

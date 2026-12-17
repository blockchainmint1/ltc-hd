import { NEVER_RECORD, NO_PASSWORD_MANAGER } from "@/lib/ltc/secret-input";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { isValidMnemonic, normalizeMnemonic, type SeedSecret } from "@/lib/ltc/keys";

type Props = {
  secret: SeedSecret | null;
  onChange: (s: SeedSecret | null) => void;
};

export function SeedUnlock({ secret, onChange }: Props) {
  const [phrase, setPhrase] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [reveal, setReveal] = useState(false);

  function unlock() {
    const m = normalizeMnemonic(phrase);
    const words = m.split(" ").filter(Boolean).length;
    if (![12, 15, 18, 21, 24].includes(words)) {
      toast.error(`Expected 12–24 words, got ${words}`);
      return;
    }
    if (!isValidMnemonic(m)) {
      toast.error("Invalid recovery phrase — check spelling and word order");
      return;
    }
    onChange({ mnemonic: m, passphrase: passphrase || undefined });
    setPhrase("");
    setPassphrase("");
    setReveal(false);
    toast.success("Seed loaded in memory for this tab only");
  }

  function forget() {
    onChange(null);
    setPhrase("");
    setPassphrase("");
    toast.info("Seed cleared from memory");
  }

  if (secret) {
    return (
      <Card className="mt-6 border-primary/40 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-xs uppercase tracking-widest text-primary">
              Seed loaded
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Held in memory only — never stored, never sent anywhere. Closing
              or reloading this tab clears it.
            </p>
          </div>
          <Button variant="secondary" className="font-mono" onClick={forget}>
            <Lock className="mr-2 h-4 w-4" /> Forget seed
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="mt-6 p-4 sm:p-6" {...NEVER_RECORD}>
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Import recovery phrase
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        12–24 BIP39 words. Everything happens in your browser: keys are derived
        and transactions signed locally, and the phrase is never written to
        disk or transmitted. Prefer the Ledger option for large balances. A pasted
        phrase also stays on your clipboard — copy something else afterwards
        to clear it.
      </p>

      <div className="mt-4">
        <Label htmlFor="seed" className="font-mono text-xs uppercase tracking-widest">
          Recovery phrase
        </Label>
        <div className="relative mt-2">
          {reveal ? (
            <Textarea
              id="seed"
              rows={3}
              spellCheck={false}
              autoComplete="off"
              {...NO_PASSWORD_MANAGER}
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="word1 word2 word3 …"
              className="font-mono text-sm pr-10"
            />
          ) : (
            // Real password field so every browser (incl. Firefox) masks the words.
            <Input
              id="seed"
              type="password"
              spellCheck={false}
              autoComplete="off"
              {...NO_PASSWORD_MANAGER}
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="word1 word2 word3 …"
              className="font-mono text-sm pr-10"
            />
          )}
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:text-foreground"
            aria-label={reveal ? "Hide phrase" : "Show phrase"}
          >
            {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <Label htmlFor="pass" className="font-mono text-xs uppercase tracking-widest">
            Passphrase (optional · BIP39 25th word)
          </Label>
          <Input
            id="pass"
            type="password"
            autoComplete="off"
              {...NO_PASSWORD_MANAGER}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            className="mt-2 font-mono"
          />
        </div>
        <Button onClick={unlock} className="font-mono">
          <KeyRound className="mr-2 h-4 w-4" /> Load seed
        </Button>
      </div>
    </Card>
  );
}

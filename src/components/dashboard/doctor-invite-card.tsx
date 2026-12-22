"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2, RefreshCw, UserPlus } from "lucide-react";

interface DoctorInviteCardProps {
  onCodeGenerated?: () => void;
  className?: string;
}

export function DoctorInviteCard({ onCodeGenerated, className }: DoctorInviteCardProps) {
  const [patientEmail, setPatientEmail] = useState("");
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [loading, setLoading] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/clinic/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientEmail: patientEmail.trim() || undefined,
          expiresInHours,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Failed to generate activation code");
      }

      setGeneratedCode(data.code);
      setExpiresAt(data.expiresAt);
      toast.success("Single-use activation code generated (128-bit entropy)!");
      if (onCodeGenerated) onCodeGenerated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate code");
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!generatedCode) return;
    navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    toast.success("Activation code copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleReset() {
    setGeneratedCode(null);
    setExpiresAt(null);
    setPatientEmail("");
    setCopied(false);
  }

  return (
    <Card className={className ? `w-full ${className}` : "w-full"}>
      <CardHeader className="p-4 pb-2.5">
        <div className="flex items-center gap-2 text-primary">
          <UserPlus className="h-4 w-4" />
          <CardTitle className="text-sm font-semibold text-foreground">
            Issue Patient Activation Code
          </CardTitle>
        </div>
        <CardDescription className="text-xs">
          Generate a single-use 128-bit code to link a patient to your care roster.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-4 pt-0">
        {generatedCode ? (
          <div className="flex flex-col gap-4 rounded-xl border border-primary/30 bg-primary/10 p-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Active 128-Bit Single-Use Token
              </span>
              {expiresAt && (
                <span className="text-xs text-muted-foreground">
                  Expires {new Date(expiresAt).toLocaleDateString()} at {new Date(expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-background/80 p-3 px-4">
              <span className="font-mono text-xs sm:text-sm font-bold tracking-tight text-foreground break-all select-all">
                {generatedCode}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopy}
                className="gap-1.5 shrink-0 self-end sm:self-auto"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-success" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy Code
                  </>
                )}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              {patientEmail
                ? `Restricted to patient email: ${patientEmail}. `
                : "Open to any patient with this code. "}
              This code can only be redeemed once and is not stored in plaintext. Copy it now to share with your patient.
            </p>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleReset}
              className="self-start text-xs text-primary"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Generate Another Code
            </Button>
          </div>
        ) : (
          <form onSubmit={handleGenerate} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Patient Email (Optional)
                </label>
                <Input
                  type="email"
                  placeholder="patient@example.com"
                  value={patientEmail}
                  onChange={(e) => setPatientEmail(e.target.value)}
                  disabled={loading}
                  className="h-9 text-xs"
                />
                <span className="text-[11px] text-muted-foreground">
                  If set, only this email can redeem the code.
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Code Validity
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  disabled={loading}
                  className="h-9 rounded-lg border border-border bg-input px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value={24}>24 Hours</option>
                  <option value={48}>48 Hours</option>
                  <option value={72}>72 Hours (Recommended)</option>
                  <option value={168}>7 Days</option>
                </select>
                <span className="text-[11px] text-muted-foreground">
                  Code expires automatically after this window.
                </span>
              </div>
            </div>

            <Button type="submit" size="sm" disabled={loading} className="w-full h-9 text-xs">
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <KeyRound className="mr-2 h-4 w-4" />
                  Generate Activation Code
                </>
              )}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

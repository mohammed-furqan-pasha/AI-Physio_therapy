"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { validatePatientFullName } from "@/lib/supabase/profile";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, KeyRound, Loader2, ShieldAlert } from "lucide-react";

interface PatientActivationCardProps {
  userEmail?: string;
  migrationPending?: boolean;
}

export function PatientActivationCard({
  userEmail,
  migrationPending,
}: PatientActivationCardProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    const formattedCode = code.trim().toUpperCase();
    const nameCheck = validatePatientFullName(fullName);

    if (!nameCheck.valid || !nameCheck.normalized) {
      setErrorMessage(nameCheck.error || "Please enter your full name.");
      return;
    }

    if (!formattedCode) {
      setErrorMessage("Please enter your clinic activation code.");
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/clinic/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: formattedCode, fullName: nameCheck.normalized }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Activation failed");
      }

      setSuccess(true);
      toast.success(data.message || "Clinic plan activated!");

      // Refresh the page to reload user clinic context and transition to active dashboard
      setTimeout(() => {
        router.refresh();
      }, 1200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to activate code";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 py-12">
      <header className="mb-8 flex w-full max-w-lg items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-foreground">AI Physio</h1>
          <p className="truncate text-xs text-muted-foreground">{userEmail}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle compact />
          <SignOutButton />
        </div>
      </header>

      <Card className="w-full max-w-lg clinical-glass">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-primary">
            <KeyRound className="h-6 w-6" />
          </div>
          <CardTitle className="text-2xl">Clinic Activation Required</CardTitle>
          <CardDescription className="text-sm">
            Your account is authenticated, but not yet linked to a physiotherapy clinic.
            Enter the single-use activation code provided by your clinician to connect.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          {migrationPending && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold">Database Setup Notice</p>
                <p className="text-muted-foreground">
                  The Milestone 1 clinic tables have not yet been created in Supabase.
                  Please ask your clinic administrator to execute the database migration.
                </p>
              </div>
            </div>
          )}

          {success ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-6 text-center text-emerald-300">
              <CheckCircle2 className="h-10 w-10 text-emerald-400" />
              <p className="font-semibold text-base">Plan Activated Successfully!</p>
              <p className="text-xs text-muted-foreground">
                Connecting you to your clinical exercise dashboard...
              </p>
            </div>
          ) : (
            <form onSubmit={handleActivate} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="patient-full-name" className="text-xs font-medium text-muted-foreground">
                  Full Name *
                </label>
                <Input
                  id="patient-full-name"
                  type="text"
                  placeholder="e.g. Alex Morgan"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={loading}
                  maxLength={100}
                  autoComplete="name"
                />
                <span className="text-[11px] text-muted-foreground">
                  Displayed to your treating clinician in their patient directory.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="activation-code" className="text-xs font-medium text-muted-foreground">
                  Activation Code
                </label>
                <Input
                  id="activation-code"
                  type="text"
                  placeholder="e.g. PHYSIO-A1B2C3D4-E5F67890-..."
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setErrorMessage(null);
                  }}
                  disabled={loading}
                  className="font-mono text-center text-sm uppercase tracking-wider h-11"
                  autoComplete="off"
                  maxLength={64}
                />
                <span className="text-[11px] text-muted-foreground text-center">
                  Hyphens and spaces are accepted automatically.
                </span>
              </div>

              {errorMessage && (
                <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={loading || !code.trim() || !fullName.trim()}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying Code...
                  </>
                ) : (
                  "Activate Clinic Plan"
                )}
              </Button>
            </form>
          )}

          <div className="border-t pt-4 text-center text-xs text-muted-foreground">
            Don&apos;t have an activation code? Contact your physiotherapist or clinical care team to issue one for your treatment plan.
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

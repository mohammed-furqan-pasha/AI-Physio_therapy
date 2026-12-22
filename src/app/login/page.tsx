import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Stethoscope } from "lucide-react";

export default async function LoginPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center p-6">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle compact />
      </div>

      <div className="mb-8 flex flex-col items-center text-center gap-2">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-primary">
          <Stethoscope className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          AI Physio
        </h1>
        <p className="text-sm text-muted-foreground">
          Clinical rehabilitation &amp; pose-tracked exercise platform
        </p>
      </div>
      <LoginForm />
    </main>
  );
}

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportUpload } from "@/components/report/report-upload";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export default function ReportPage() {
  return (
    <main className="flex min-h-screen flex-col items-center gap-6 p-6 py-8">
      <div className="flex w-full max-w-xl items-center justify-between">
        <Button variant="ghost" size="sm" asChild className="min-h-[40px]">
          <Link href="/dashboard">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Dashboard
          </Link>
        </Button>
        <ThemeToggle compact />
      </div>

      <ReportUpload />
    </main>
  );
}

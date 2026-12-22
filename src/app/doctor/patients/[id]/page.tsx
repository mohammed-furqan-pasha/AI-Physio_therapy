import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { getDoctorPatientDetail } from "@/lib/supabase/prescription-server";
import { AppShell } from "@/components/layout/app-shell";
import { PatientDetail } from "@/components/doctor/patient-detail";
import { PatientMedicalRecords } from "@/components/doctor/patient-medical-records";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

interface PatientDetailPageProps {
  params: { id: string };
}

export default async function PatientDetailPage({ params }: PatientDetailPageProps) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);

  if (!authCheck.authorized) {
    redirect("/dashboard");
  }

  const { user, doctorId, clinicId } = authCheck.context;
  const patientId = params.id;

  const result = await getDoctorPatientDetail(supabase, doctorId, clinicId, patientId);

  if (!result.success || !result.data) {
    return (
      <AppShell role="doctor" userEmail={user.email} pageTitle="Access Restricted">
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center max-w-lg mx-auto">
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 flex flex-col items-center gap-3 w-full">
            <ShieldAlert className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-bold text-foreground">Access Restricted</h2>
            <p className="text-xs text-muted-foreground">
              {result.error || "This patient is not assigned to your active care team in this clinic."}
            </p>
            <Button variant="outline" size="sm" asChild className="mt-2 text-xs">
              <Link href="/dashboard">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Return to Patient Directory
              </Link>
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      role="doctor"
      userEmail={user.email}
      pageTitle={result.data.fullName || `Patient #${result.data.patientId.slice(0, 8)}`}
    >
      <div className="flex flex-col gap-8 w-full">
        <PatientDetail initialData={result.data} />
        <PatientMedicalRecords patientId={patientId} clinicId={clinicId} />
      </div>
    </AppShell>
  );
}

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { getDoctorAssignedPatients } from "@/lib/supabase/clinic-server";
import { AppShell } from "@/components/layout/app-shell";
import { PrescriptionBuilder } from "@/components/doctor/prescription-builder";

export const dynamic = "force-dynamic";

interface NewPrescriptionPageProps {
  searchParams: { patientId?: string };
}

export default async function NewPrescriptionPage({
  searchParams,
}: NewPrescriptionPageProps) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);

  if (!authCheck.authorized) {
    redirect("/dashboard");
  }

  const { user, doctorId, clinicId } = authCheck.context;
  const assignedPatients = await getDoctorAssignedPatients(supabase, doctorId, clinicId);

  return (
    <AppShell role="doctor" userEmail={user.email} pageTitle="Create Prescription">
      <PrescriptionBuilder
        initialPatientId={searchParams.patientId}
        assignedPatients={assignedPatients}
      />
    </AppShell>
  );
}

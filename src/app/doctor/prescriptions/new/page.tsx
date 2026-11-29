import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { getDoctorAssignedPatients } from "@/lib/supabase/clinic-server";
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

  const { doctorId, clinicId } = authCheck.context;
  const assignedPatients = await getDoctorAssignedPatients(supabase, doctorId, clinicId);

  return (
    <main className="flex min-h-screen flex-col items-center p-6 py-12 max-w-5xl mx-auto w-full">
      <PrescriptionBuilder
        initialPatientId={searchParams.patientId}
        assignedPatients={assignedPatients}
      />
    </main>
  );
}

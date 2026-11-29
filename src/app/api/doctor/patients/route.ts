import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { getDoctorAssignedPatients } from "@/lib/supabase/clinic-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);

  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;

  try {
    const patients = await getDoctorAssignedPatients(supabase, doctorId, clinicId);
    return NextResponse.json({ patients }, { status: 200 });
  } catch (err) {
    console.error("Failed to load doctor patients:", err);
    return NextResponse.json(
      { error: "Failed to load assigned patients" },
      { status: 500 }
    );
  }
}

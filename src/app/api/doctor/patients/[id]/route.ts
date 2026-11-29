import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { getDoctorPatientDetail } from "@/lib/supabase/prescription-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/doctor/patients/[id]
 * Retrieves comprehensive clinical details for an assigned patient,
 * including active/past treatment programs, session history, and adherence metrics.
 * Strictly verifies the doctor has an active care-team relationship with the patient.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);
  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;
  const patientId = params.id;

  const result = await getDoctorPatientDetail(supabase, doctorId, clinicId, patientId);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error || "Failed to retrieve patient details" },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({ patient: result.data });
}

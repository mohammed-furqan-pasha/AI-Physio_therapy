import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { createPrescription, getDoctorPrescriptions } from "@/lib/supabase/prescription-server";
import { CreatePrescriptionPayload } from "@/types/prescription";

export const dynamic = "force-dynamic";

/**
 * GET /api/doctor/prescriptions
 * Lists treatment plans authored by the clinician for their clinic.
 * Supports optional ?patientId=<uuid> filter.
 */
export async function GET(request: NextRequest) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);
  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;
  const searchParams = request.nextUrl.searchParams;
  const patientId = searchParams.get("patientId") || undefined;

  const prescriptions = await getDoctorPrescriptions(
    supabase,
    doctorId,
    clinicId,
    patientId
  );

  return NextResponse.json({ prescriptions });
}

/**
 * POST /api/doctor/prescriptions
 * Creates a new clinical treatment plan and associated program exercises.
 * Strictly verifies doctor-patient care team assignment in the doctor's clinic.
 */
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);
  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;

  let payload: CreatePrescriptionPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await createPrescription(supabase, doctorId, clinicId, payload);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error || "Failed to create prescription" },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json(
    { success: true, program: result.program },
    { status: 201 }
  );
}

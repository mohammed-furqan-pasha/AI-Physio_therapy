import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { updatePrescription } from "@/lib/supabase/prescription-server";
import { UpdatePrescriptionPayload } from "@/types/prescription";

export const dynamic = "force-dynamic";

/**
 * GET /api/doctor/prescriptions/[id]
 * Retrieves a single treatment plan by ID for the authorized doctor.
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
  const programId = params.id;

  const { data: program, error } = await supabase
    .from("treatment_programs")
    .select(`
      id,
      clinic_id,
      patient_id,
      doctor_id,
      title,
      instructions,
      start_date,
      end_date,
      status,
      created_at,
      updated_at,
      program_exercises (*)
    `)
    .eq("id", programId)
    .eq("clinic_id", clinicId)
    .eq("doctor_id", doctorId)
    .maybeSingle();

  if (error || !program) {
    return NextResponse.json(
      { error: "Treatment plan not found or unauthorized" },
      { status: 404 }
    );
  }

  return NextResponse.json({ program });
}

/**
 * PATCH /api/doctor/prescriptions/[id]
 * Updates status (active, paused, archived, completed), title, or instructions.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);
  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;
  const programId = params.id;

  let payload: UpdatePrescriptionPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await updatePrescription(
    supabase,
    doctorId,
    clinicId,
    programId,
    payload
  );

  if (!result.success) {
    return NextResponse.json(
      { error: result.error || "Failed to update prescription" },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({ success: true });
}

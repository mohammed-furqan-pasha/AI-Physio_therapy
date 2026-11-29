import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { validateDoctorPatientRelationship } from "@/lib/supabase/prescription-auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/doctor/patients/[id]/sessions
 * Retrieves the session history for a specific patient in the doctor's care team.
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

  const validation = await validateDoctorPatientRelationship(
    supabase,
    doctorId,
    patientId,
    clinicId
  );

  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.error || "Unauthorized" },
      { status: validation.statusCode || 403 }
    );
  }

  const { data: sessions, error } = await supabase
    .from("sessions")
    .select(`
      id,
      exercise_id,
      exercise_name,
      completed_at,
      total_reps,
      set_count,
      duration_seconds,
      pain_level,
      form_warnings_encountered,
      reps_per_minute,
      pace_category,
      program_id,
      program_exercise_id
    `)
    .eq("user_id", patientId)
    .order("completed_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Failed to retrieve session records" },
      { status: 500 }
    );
  }

  return NextResponse.json({ sessions: sessions || [] });
}

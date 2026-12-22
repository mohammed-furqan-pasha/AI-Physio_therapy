import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requirePatient } from "@/lib/supabase/clinic-auth";
import { PatientTreatmentPlanResponse } from "@/types/prescription";

export const dynamic = "force-dynamic";

/**
 * GET /api/patient/treatment-plan
 * Retrieves the active treatment plan and assigned exercises for the authenticated patient.
 *
 * CRITICAL ACCESS CONTROL:
 * - Rejects unauthenticated callers (401).
 * - Rejects clinicians attempting to access patient plans as patients (403).
 * - Rejects unactivated patients without active clinic membership (403).
 * - Scoped strictly to auth.uid() = patient_id.
 */
export async function GET() {
  const supabase = createClient();
  const authCheck = await requirePatient(supabase);

  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { context } = authCheck;

  if (!context.isActivated || !context.clinicId) {
    const unactivatedResponse: PatientTreatmentPlanResponse = {
      hasPlan: false,
      program: null,
      exercises: [],
      isActivated: false,
      message: "Please activate your clinic membership with an invite code from your clinician.",
    };
    return NextResponse.json(unactivatedResponse, { status: 403 });
  }

  try {
    // 1. Resolve clinic name (from context if already joined, or parallel query fallback)
    let clinicName = context.clinicName || null;
    const clinicPromise = !clinicName && context.clinicId
      ? supabase.from("clinics").select("name").eq("id", context.clinicId).maybeSingle()
      : Promise.resolve({ data: clinicName ? { name: clinicName } : null, error: null });

    // 2. Query active treatment programs for this patient (ordered by newest first)
    // NOTE: Does NOT use .maybeSingle() to prevent PGRST116 errors if multiple active programs exist
    const tQueryStart = performance.now();
    const programQueryPromise = supabase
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
        version,
        created_at,
        updated_at,
        program_exercises (
          id,
          program_id,
          exercise_id,
          target_sets,
          target_reps_per_set,
          target_frequency_per_week,
          body_side,
          rest_duration_seconds,
          clinical_notes,
          order_index,
          status,
          version,
          created_at,
          updated_at
        )
      `)
      .eq("patient_id", context.patientId)
      .eq("clinic_id", context.clinicId)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    // Execute in parallel to eliminate sequential round-trip waterfall
    const [clinicRes, { data: programRows, error: programError }] = await Promise.all([
      clinicPromise,
      programQueryPromise,
    ]);

    const queryMs = performance.now() - tQueryStart;
    if (process.env.NODE_ENV === "development") {
      console.log(`[perf] patient_plan.query_ms: ${queryMs.toFixed(1)}ms`);
    }

    if (!clinicName && clinicRes.data) {
      clinicName = clinicRes.data.name;
    }

    if (programError) {
      if (
        programError.code === "42P01" ||
        programError.message?.includes("does not exist")
      ) {
        return NextResponse.json(
          {
            hasPlan: false,
            program: null,
            exercises: [],
            isActivated: true,
            clinicName: clinicName || "Main Clinic",
            message: "Clinical prescription database table pending migration.",
          },
          { status: 200 }
        );
      }

      console.error("Database query error in GET /api/patient/treatment-plan:", {
        code: programError.code,
        message: programError.message,
        details: (programError as any).details,
      });

      return NextResponse.json(
        {
          error: "Database error retrieving treatment plan: " + programError.message,
          code: programError.code,
        },
        { status: 500 }
      );
    }

    const tSerializeStart = performance.now();

    // 3. Filter valid programs by effective date window (start_date <= today, end_date is null or >= today)
    const today = new Date().toISOString().slice(0, 10);
    const validPrograms = (programRows || []).filter((p: any) => {
      const startsOk = !p.start_date || p.start_date <= today;
      const endsOk = !p.end_date || p.end_date >= today;
      return startsOk && endsOk;
    });

    if (validPrograms.length === 0) {
      const emptyResponse: PatientTreatmentPlanResponse = {
        hasPlan: false,
        program: null,
        exercises: [],
        isActivated: true,
        clinicName: clinicName || "Main Clinic",
        message: "Your clinician has not assigned exercises yet.",
      };
      return NextResponse.json(emptyResponse, { status: 200 });
    }

    // 4. Select the primary/latest active prescription
    const primaryProgram = validPrograms[0];

    const rawActiveExercises = Array.isArray(primaryProgram.program_exercises)
      ? primaryProgram.program_exercises
          .filter((ex: any) => ex.status === "active")
          .sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
      : [];

    const mediaByExerciseId = new Map<
      string,
      { url: string | null; type: string | null }
    >();
    const exerciseIds = Array.from(
      new Set(
        rawActiveExercises
          .map((ex: any) => ex.exercise_id)
          .filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      )
    );

    if (exerciseIds.length > 0) {
      try {
        const exercisesTable = supabase.from("exercises");
        if (exercisesTable && typeof exercisesTable.select === "function") {
          const { data: mediaRows } = await exercisesTable
            .select("id, tutorial_media_url, tutorial_media_type")
            .in("id", exerciseIds);

          if (Array.isArray(mediaRows)) {
            for (const row of mediaRows as Array<{
              id: string;
              tutorial_media_url?: string | null;
              tutorial_media_type?: string | null;
            }>) {
              mediaByExerciseId.set(row.id, {
                url: row.tutorial_media_url ?? null,
                type: row.tutorial_media_type ?? null,
              });
            }
          }
        }
      } catch {
        // Non-fatal: tutorial media is optional enhancement
      }
    }

    const activeExercises = rawActiveExercises.map((ex: any) => {
      const media = mediaByExerciseId.get(ex.exercise_id);
      return {
        id: ex.id,
        programId: ex.program_id,
        exerciseId: ex.exercise_id,
        targetSets: ex.target_sets,
        targetRepsPerSet: ex.target_reps_per_set,
        targetFrequencyPerWeek: ex.target_frequency_per_week,
        bodySide: ex.body_side,
        restDurationSeconds: ex.rest_duration_seconds,
        clinicalNotes: ex.clinical_notes,
        orderIndex: ex.order_index,
        status: ex.status,
        version: ex.version ?? 1,
        createdAt: ex.created_at,
        updatedAt: ex.updated_at,
        tutorialMediaUrl: media?.url ?? null,
        tutorialMediaType: media?.type ?? null,
      };
    });

    const program = {
      id: primaryProgram.id,
      clinicId: primaryProgram.clinic_id,
      patientId: primaryProgram.patient_id,
      doctorId: primaryProgram.doctor_id,
      title: primaryProgram.title,
      instructions: primaryProgram.instructions,
      startDate: primaryProgram.start_date,
      endDate: primaryProgram.end_date,
      status: primaryProgram.status,
      version: primaryProgram.version ?? 1,
      createdAt: primaryProgram.created_at,
      updatedAt: primaryProgram.updated_at,
      exercises: activeExercises,
    };

    const serializeMs = performance.now() - tSerializeStart;
    if (process.env.NODE_ENV === "development") {
      console.log(`[perf] patient_plan.serialize_ms: ${serializeMs.toFixed(1)}ms`);
    }

    const response: PatientTreatmentPlanResponse = {
      hasPlan: activeExercises.length > 0,
      program,
      exercises: activeExercises,
      isActivated: true,
      clinicName: clinicName || "Main Clinic",
    };

    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    console.error("Exception in GET /api/patient/treatment-plan:", err);
    return NextResponse.json(
      { error: "Internal server error retrieving treatment plan" },
      { status: 500 }
    );
  }
}

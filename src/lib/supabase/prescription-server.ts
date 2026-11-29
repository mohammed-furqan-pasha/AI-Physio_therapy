import { SupabaseClient } from "@supabase/supabase-js";
import {
  CreatePrescriptionPayload,
  UpdatePrescriptionPayload,
  TreatmentProgram,
  ProgramExercise,
  PatientDetailData,
  PatientSessionHistoryItem,
} from "@/types/prescription";
import { validateDoctorPatientRelationship } from "./prescription-auth";
import { calculateRehabAdherence } from "@/lib/analytics/rehab-adherence";

/**
 * Creates a new clinical treatment program and associates prescribed exercises.
 * Strictly verifies the authenticated doctor has an active care-team link with the patient.
 */
export async function createPrescription(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string,
  payload: CreatePrescriptionPayload
): Promise<{ success: boolean; program?: TreatmentProgram; error?: string; statusCode?: number }> {
  // 1. Verify care-team link
  const validation = await validateDoctorPatientRelationship(
    supabase,
    doctorId,
    payload.patientId,
    clinicId
  );

  if (!validation.valid) {
    return {
      success: false,
      error: validation.error,
      statusCode: validation.statusCode ?? 403,
    };
  }

  // 2. Validate input constraints
  if (!payload.title || payload.title.trim().length === 0) {
    return { success: false, error: "Treatment plan title is required", statusCode: 400 };
  }

  if (payload.title.trim().length > 200) {
    return { success: false, error: "Treatment plan title must not exceed 200 characters", statusCode: 400 };
  }

  if (payload.startDate && payload.endDate && payload.endDate < payload.startDate) {
    return { success: false, error: "End date cannot be before start date", statusCode: 400 };
  }

  if (!payload.exercises || !Array.isArray(payload.exercises) || payload.exercises.length === 0) {
    return { success: false, error: "At least one exercise must be prescribed", statusCode: 400 };
  }

  if (payload.exercises.length > 25) {
    return { success: false, error: "Cannot prescribe more than 25 exercises in one treatment plan", statusCode: 400 };
  }

  for (const ex of payload.exercises) {
    if (!ex.exerciseId || typeof ex.exerciseId !== "string") {
      return { success: false, error: "Invalid exerciseId in prescription payload", statusCode: 400 };
    }
    if (typeof ex.targetSets !== "number" || ex.targetSets <= 0) {
      return { success: false, error: "Target sets must be greater than 0", statusCode: 400 };
    }
    if (ex.targetSets > 20) {
      return { success: false, error: "Target sets must be between 1 and 20", statusCode: 400 };
    }
    if (typeof ex.targetRepsPerSet !== "number" || ex.targetRepsPerSet <= 0) {
      return { success: false, error: "Target reps per set must be greater than 0", statusCode: 400 };
    }
    if (ex.targetRepsPerSet > 100) {
      return { success: false, error: "Target reps per set must be between 1 and 100", statusCode: 400 };
    }
    if (typeof ex.targetFrequencyPerWeek !== "number" || ex.targetFrequencyPerWeek <= 0 || ex.targetFrequencyPerWeek > 28) {
      return { success: false, error: "Target frequency per week must be between 1 and 28", statusCode: 400 };
    }
    if (ex.restDurationSeconds !== undefined && (typeof ex.restDurationSeconds !== "number" || ex.restDurationSeconds < 0 || ex.restDurationSeconds > 600)) {
      return { success: false, error: "Rest duration must be between 0 and 600 seconds", statusCode: 400 };
    }
    if (ex.bodySide && !["left", "right", "bilateral", "unilateral"].includes(ex.bodySide)) {
      return { success: false, error: "Invalid body side specified", statusCode: 400 };
    }
  }

  const tCreateStart = performance.now();
  try {
    let programId: string | null = null;

    // 3. Anti-duplicate debounce check: if an identical active plan was created < 10 seconds ago, reuse it idempotently
    try {
      const tenSecondsAgo = new Date(Date.now() - 10000).toISOString();
      const tpQuery = supabase.from("treatment_programs");
      if (tpQuery && typeof tpQuery.select === "function") {
        const sel = tpQuery.select("id, title, created_at");
        if (sel && typeof sel.eq === "function") {
          const eq1 = sel.eq("clinic_id", clinicId);
          if (eq1 && typeof eq1.eq === "function") {
            const { data: recentDuplicate } = await eq1
              .eq("patient_id", payload.patientId)
              .eq("doctor_id", doctorId)
              .eq("title", payload.title.trim())
              .eq("status", "active")
              .gte("created_at", tenSecondsAgo)
              .order("created_at", { ascending: false })
              .limit(1);

            if (recentDuplicate && recentDuplicate.length > 0) {
              programId = recentDuplicate[0].id;
            }
          }
        }
      }
    } catch {
      // Non-fatal fallback for unmigrated or mocked environments
    }

    if (!programId) {
      // 4. Attempt atomic transaction via PostgreSQL RPC create_treatment_program_atomic
      const idempotencyKey = (payload as any).idempotencyKey || null;
      const rpcPayload = {
        p_clinic_id: clinicId,
        p_patient_id: payload.patientId,
        p_title: payload.title.trim(),
        p_instructions: payload.instructions?.trim() || null,
        p_start_date: payload.startDate || new Date().toISOString().slice(0, 10),
        p_end_date: payload.endDate || null,
        p_idempotency_key: idempotencyKey,
        p_exercises: payload.exercises.map((ex, index) => ({
          exercise_id: ex.exerciseId,
          target_sets: ex.targetSets,
          target_reps_per_set: ex.targetRepsPerSet,
          target_frequency_per_week: ex.targetFrequencyPerWeek,
          body_side: ex.bodySide ?? null,
          rest_duration_seconds: ex.restDurationSeconds ?? 60,
          clinicalNotes: ex.clinicalNotes?.trim() || null,
          order_index: ex.orderIndex ?? index,
        })),
      };

      const { data: rpcResult, error: rpcError } = await supabase.rpc(
        "create_treatment_program_atomic",
        rpcPayload
      );

      if (!rpcError && rpcResult && (rpcResult.program_id || rpcResult.id)) {
        programId = rpcResult.program_id || rpcResult.id;
      } else {
        // Fallback for pre-migration environments: direct insert with strict orphan cleanup
        if (rpcError && rpcError.code !== "42883") {
          // If it's a validation error raised by the RPC (e.g. P0001)
          return { success: false, error: rpcError.message, statusCode: 400 };
        }

        const { data: programRow, error: programError } = await supabase
          .from("treatment_programs")
          .insert({
            clinic_id: clinicId,
            patient_id: payload.patientId,
            doctor_id: doctorId,
            title: payload.title.trim(),
            instructions: payload.instructions?.trim() || null,
            start_date: payload.startDate || new Date().toISOString().slice(0, 10),
            end_date: payload.endDate || null,
            status: "active",
            version: 1,
          })
          .select()
          .single();

        if (programError) {
          if (programError.code === "42P01" || programError.message?.includes("does not exist")) {
            return {
              success: false,
              error: "Database table public.treatment_programs is not created yet. Please execute the Milestone 2 SQL migration in Supabase SQL editor.",
              statusCode: 503,
            };
          }
          return { success: false, error: programError.message, statusCode: 500 };
        }

        programId = programRow.id;

        const exerciseRowsToInsert = payload.exercises.map((ex, index) => ({
          program_id: programId,
          exercise_id: ex.exerciseId,
          target_sets: ex.targetSets,
          target_reps_per_set: ex.targetRepsPerSet,
          target_frequency_per_week: ex.targetFrequencyPerWeek,
          body_side: ex.bodySide ?? null,
          rest_duration_seconds: ex.restDurationSeconds ?? 60,
          clinical_notes: ex.clinicalNotes?.trim() || null,
          order_index: ex.orderIndex ?? index,
          status: "active",
          version: 1,
        }));

        const { error: exerciseError } = await supabase
          .from("program_exercises")
          .insert(exerciseRowsToInsert);

        if (exerciseError) {
          // Strict transaction safety: cleanup orphan program row on failure
          await supabase.from("treatment_programs").delete().eq("id", programId);
          return { success: false, error: exerciseError.message, statusCode: 500 };
        }
      }
    }

    if (!programId) {
      return { success: false, error: "Failed to resolve program ID", statusCode: 500 };
    }

    // Query the full created program with exercises
    const { data: createdRow, error: fetchError } = await supabase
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
        program_exercises (*)
      `)
      .eq("id", programId)
      .single();

    if (fetchError || !createdRow) {
      return { success: false, error: "Created prescription could not be retrieved", statusCode: 500 };
    }

    const createdProgram: TreatmentProgram = {
      id: createdRow.id,
      clinicId: createdRow.clinic_id,
      patientId: createdRow.patient_id,
      doctorId: createdRow.doctor_id,
      title: createdRow.title,
      instructions: createdRow.instructions,
      startDate: createdRow.start_date,
      endDate: createdRow.end_date,
      status: createdRow.status,
      version: createdRow.version ?? 1,
      createdAt: createdRow.created_at,
      updatedAt: createdRow.updated_at,
      exercises: Array.isArray(createdRow.program_exercises)
        ? createdRow.program_exercises.map((row: any) => ({
          id: row.id,
          programId: row.program_id,
          exerciseId: row.exercise_id,
          targetSets: row.target_sets,
          targetRepsPerSet: row.target_reps_per_set,
          targetFrequencyPerWeek: row.target_frequency_per_week,
          bodySide: row.body_side,
          restDurationSeconds: row.rest_duration_seconds,
          clinicalNotes: row.clinical_notes,
          orderIndex: row.order_index,
          status: row.status,
          version: row.version ?? 1,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }))
        : [],
    };

    const createMs = performance.now() - tCreateStart;
    if (process.env.NODE_ENV === "development") {
      console.log(`[perf] prescription.create_ms: ${createMs.toFixed(1)}ms`);
    }

    return { success: true, program: createdProgram, statusCode: 201 };
  } catch (err) {
    console.error("Exception in createPrescription:", err);
    return { success: false, error: "Internal server error creating prescription", statusCode: 500 };
  }
}

/**
 * Fetches all prescriptions authored by a doctor or assigned to a clinic,
 * optionally filtered by patient ID.
 */
export async function getDoctorPrescriptions(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string,
  patientId?: string
): Promise<TreatmentProgram[]> {
  try {
    let query = supabase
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
          created_at,
          updated_at
        )
      `)
      .eq("clinic_id", clinicId)
      .eq("doctor_id", doctorId)
      .order("created_at", { ascending: false });

    if (patientId) {
      query = query.eq("patient_id", patientId);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return data.map((row: any) => ({
      id: row.id,
      clinicId: row.clinic_id,
      patientId: row.patient_id,
      doctorId: row.doctor_id,
      title: row.title,
      instructions: row.instructions,
      startDate: row.start_date,
      endDate: row.end_date,
      status: row.status,
      version: row.version ?? 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      exercises: Array.isArray(row.program_exercises)
        ? row.program_exercises.map((ex: any) => ({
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
        }))
        : [],
    }));
  } catch (err) {
    console.error("Exception in getDoctorPrescriptions:", err);
    return [];
  }
}

/**
 * Updates a prescription's status (active, paused, archived, completed) or notes.
 */
export async function updatePrescription(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string,
  programId: string,
  payload: UpdatePrescriptionPayload
): Promise<{ success: boolean; error?: string; statusCode?: number }> {
  // 1. Reject any attempt to modify immutable identity fields or target parameters
  const rawPayload = payload as any;
  if (
    rawPayload.patientId !== undefined ||
    rawPayload.patient_id !== undefined ||
    rawPayload.clinicId !== undefined ||
    rawPayload.clinic_id !== undefined ||
    rawPayload.doctorId !== undefined ||
    rawPayload.doctor_id !== undefined
  ) {
    return {
      success: false,
      error: "Prescription identity fields (patient, clinic, doctor) are strictly immutable",
      statusCode: 400,
    };
  }

  if (
    rawPayload.exercises !== undefined ||
    rawPayload.targetSets !== undefined ||
    rawPayload.target_sets !== undefined ||
    rawPayload.targetRepsPerSet !== undefined ||
    rawPayload.target_reps_per_set !== undefined ||
    rawPayload.targetFrequencyPerWeek !== undefined ||
    rawPayload.target_frequency_per_week !== undefined ||
    rawPayload.bodySide !== undefined ||
    rawPayload.body_side !== undefined
  ) {
    return {
      success: false,
      error: "Prescribed exercise targets are immutable. Issue a new prescription to change targets.",
      statusCode: 400,
    };
  }

  if (payload.title !== undefined && payload.title.trim().length > 200) {
    return {
      success: false,
      error: "Treatment plan title must not exceed 200 characters",
      statusCode: 400,
    };
  }

  try {
    const { data: program, error: findError } = await supabase
      .from("treatment_programs")
      .select("id, doctor_id, clinic_id, patient_id")
      .eq("id", programId)
      .maybeSingle();

    if (findError || !program) {
      return { success: false, error: "Treatment plan not found", statusCode: 404 };
    }

    if (program.doctor_id !== doctorId || program.clinic_id !== clinicId) {
      return { success: false, error: "Forbidden: You are not authorized to update this plan", statusCode: 403 };
    }

    const updateFields: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (payload.title !== undefined) updateFields.title = payload.title.trim();
    if (payload.instructions !== undefined) updateFields.instructions = payload.instructions?.trim() || null;
    if (payload.status !== undefined) updateFields.status = payload.status;
    if (payload.endDate !== undefined) updateFields.end_date = payload.endDate;

    const { error: updateError } = await supabase
      .from("treatment_programs")
      .update(updateFields)
      .eq("id", programId);

    if (updateError) {
      return { success: false, error: updateError.message, statusCode: 500 };
    }

    // If program is paused or archived, also update the status of child program_exercises
    if (payload.status === "paused" || payload.status === "archived") {
      await supabase
        .from("program_exercises")
        .update({ status: payload.status, updated_at: new Date().toISOString() })
        .eq("program_id", programId);
    } else if (payload.status === "active") {
      await supabase
        .from("program_exercises")
        .update({ status: "active", updated_at: new Date().toISOString() })
        .eq("program_id", programId);
    }

    return { success: true, statusCode: 200 };
  } catch (err) {
    console.error("Exception in updatePrescription:", err);
    return { success: false, error: "Internal error updating prescription", statusCode: 500 };
  }
}

/**
 * Retrieves the comprehensive patient detail for the doctor dashboard.
 * Scoped strictly to patients in the doctor's active care team.
 */
export async function getDoctorPatientDetail(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string,
  patientId: string
): Promise<{ success: boolean; data?: PatientDetailData; error?: string; statusCode?: number }> {
  // 1. Verify care-team link
  const validation = await validateDoctorPatientRelationship(supabase, doctorId, patientId, clinicId);
  if (!validation.valid) {
    return {
      success: false,
      error: validation.error,
      statusCode: validation.statusCode ?? 403,
    };
  }

  try {
    // 2. Fetch clinic info
    const { data: clinic } = await supabase
      .from("clinics")
      .select("id, name")
      .eq("id", clinicId)
      .maybeSingle();

    // 3. Fetch patient profile & care team details
    const { data: careTeam } = await supabase
      .from("patient_care_teams")
      .select("assigned_at, status")
      .eq("doctor_id", doctorId)
      .eq("patient_id", patientId)
      .eq("clinic_id", clinicId)
      .maybeSingle();

    const { data: profile } = await supabase
      .from("profiles")
      .select("guardian_name")
      .eq("user_id", patientId)
      .maybeSingle();

    // 4. Fetch treatment programs for this patient
    const programs = await getDoctorPrescriptions(supabase, doctorId, clinicId, patientId);
    const activeProgram = programs.find((p) => p.status === "active") ?? null;
    const pastPrograms = programs.filter((p) => p.status !== "active");

    // 5. Fetch sessions for this patient (scoped under doctor care-team RLS)
    const { data: sessionRows, error: sessionError } = await supabase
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

    if (sessionError) {
      console.warn("Could not query patient sessions:", sessionError.message);
    }

    const sessions: PatientSessionHistoryItem[] = (sessionRows || []).map((s: any) => ({
      id: s.id,
      exerciseId: s.exercise_id,
      exerciseName: s.exercise_name,
      completedAt: s.completed_at,
      totalReps: s.total_reps,
      setCount: s.set_count,
      durationSeconds: s.duration_seconds,
      painLevel: s.pain_level,
      formWarningsCount: Array.isArray(s.form_warnings_encountered) ? s.form_warnings_encountered.length : 0,
      formWarnings: Array.isArray(s.form_warnings_encountered) ? s.form_warnings_encountered : [],
      repsPerMinute: s.reps_per_minute ?? 0,
      paceCategory: s.pace_category ?? "moderate",
      programId: s.program_id ?? null,
      programExerciseId: s.program_exercise_id ?? null,
    }));

    // 6. Calculate adherence metrics if active program exists
    const adherence = activeProgram
      ? calculateRehabAdherence(activeProgram, sessions)
      : null;

    const patientDetail: PatientDetailData = {
      patientId,
      patientEmail: `patient-${patientId.slice(0, 8)}@clinic.local`,
      fullName: profile?.guardian_name ? `Patient (${profile.guardian_name})` : `Patient #${patientId.slice(0, 8)}`,
      assignedAt: careTeam?.assigned_at || new Date().toISOString(),
      clinicName: clinic?.name || "Main Clinic",
      clinicId,
      careTeamStatus: (careTeam?.status as "active" | "discharged" | "inactive") || "active",
      activeProgram,
      pastPrograms,
      sessions,
      adherence,
    };

    return { success: true, data: patientDetail, statusCode: 200 };
  } catch (err) {
    console.error("Exception in getDoctorPatientDetail:", err);
    return { success: false, error: "Internal error retrieving patient detail", statusCode: 500 };
  }
}

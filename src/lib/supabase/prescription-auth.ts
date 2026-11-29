import { SupabaseClient } from "@supabase/supabase-js";

export interface CareTeamValidationResult {
  valid: boolean;
  clinicId?: string;
  error?: string;
  statusCode?: number;
}

export interface SessionPrescriptionValidationResult {
  authorized: boolean;
  programId?: string;
  programExerciseId?: string;
  clinicId?: string;
  doctorId?: string;
  error?: string;
  statusCode: number;
}

/**
 * Verifies that the authenticated clinician has an active care-team relationship
 * with the target patient within the specified clinic.
 * Scoped strictly to public.patient_care_teams where status = 'active'.
 */
export async function validateDoctorPatientRelationship(
  supabase: SupabaseClient,
  doctorId: string,
  patientId: string,
  clinicId: string
): Promise<CareTeamValidationResult> {
  try {
    const { data: careTeam, error } = await supabase
      .from("patient_care_teams")
      .select("id, status, clinic_id")
      .eq("doctor_id", doctorId)
      .eq("patient_id", patientId)
      .eq("clinic_id", clinicId)
      .eq("status", "active")
      .maybeSingle();

    if (error) {
      if (error.code === "42P01" || error.message?.includes("does not exist")) {
        return {
          valid: false,
          error: "Clinic database setup is pending. Please apply the migration.",
          statusCode: 503,
        };
      }
      return {
        valid: false,
        error: "Failed to verify care team relationship",
        statusCode: 500,
      };
    }

    if (!careTeam) {
      return {
        valid: false,
        error: "Forbidden: Patient is not assigned to your active care team in this clinic",
        statusCode: 403,
      };
    }

    return {
      valid: true,
      clinicId: careTeam.clinic_id,
    };
  } catch (err) {
    console.error("Exception in validateDoctorPatientRelationship:", err);
    return {
      valid: false,
      error: "Internal server error during care team verification",
      statusCode: 500,
    };
  }
}

/**
 * Server-side authorization check for session submission.
 * Enforces:
 * 1. Authenticated user is an active patient in public.clinic_memberships.
 * 2. Active care team relationship exists in public.patient_care_teams.
 * 3. Active treatment plan exists for this patient in public.treatment_programs.
 * 4. The submitted exerciseId is explicitly prescribed and active in public.program_exercises.
 */
export async function verifySessionPrescriptionAuthorization(
  supabase: SupabaseClient,
  patientId: string,
  exerciseId: string,
  programIdCandidate?: string | null,
  programExerciseIdCandidate?: string | null
): Promise<SessionPrescriptionValidationResult> {
  try {
    // 1. Parallel verification of active patient membership and care team record
    // TASK 003.5: Eliminates sequential waterfall by querying membership and care team concurrently
    const memberPromise = supabase
      .from("clinic_memberships")
      .select("clinic_id, role, status")
      .eq("user_id", patientId)
      .maybeSingle();

    const careTeamTable = supabase.from("patient_care_teams");
    const careTeamPromise =
      careTeamTable && typeof careTeamTable.select === "function"
        ? careTeamTable
            .select("doctor_id, status, clinic_id")
            .eq("patient_id", patientId)
            .eq("status", "active")
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

    const [memberResult, careTeamResult] = await Promise.all([
      memberPromise,
      careTeamPromise,
    ]);

    const { data: membership, error: memberError } = memberResult;
    const { data: careTeam, error: careTeamError } = careTeamResult;

    if (memberError) {
      if (memberError.code === "42P01" || memberError.message?.includes("does not exist")) {
        return {
          authorized: false,
          error: "Database migration pending: clinic_memberships does not exist.",
          statusCode: 503,
        };
      }
      return {
        authorized: false,
        error: "Failed to verify clinic membership",
        statusCode: 500,
      };
    }

    if (!membership || membership.role !== "patient" || membership.status !== "active") {
      return {
        authorized: false,
        error: "Forbidden: Patient does not have an active clinic membership",
        statusCode: 403,
      };
    }

    const clinicId = membership.clinic_id;

    if (careTeamError || !careTeam) {
      return {
        authorized: false,
        error: "Forbidden: Patient is not actively assigned to a clinician care team",
        statusCode: 403,
      };
    }

    // 3. Find active treatment program for this patient
    let programQuery = supabase
      .from("treatment_programs")
      .select("id, status, clinic_id, doctor_id, start_date, end_date")
      .eq("patient_id", patientId)
      .eq("clinic_id", clinicId)
      .eq("status", "active");

    if (programIdCandidate) {
      programQuery = programQuery.eq("id", programIdCandidate);
    }

    const { data: activePrograms, error: programError } = await programQuery;

    if (programError) {
      if (programError.code === "42P01" || programError.message?.includes("does not exist")) {
        return {
          authorized: false,
          error: "Database migration pending: treatment_programs table does not exist.",
          statusCode: 503,
        };
      }
      return {
        authorized: false,
        error: "Failed to verify treatment program",
        statusCode: 500,
      };
    }

    if (!activePrograms || activePrograms.length === 0) {
      return {
        authorized: false,
        error: "Forbidden: No active treatment plan prescribed for this patient",
        statusCode: 403,
      };
    }

    // 4. Validate prescription effective dates (start_date <= today, end_date is null or >= today)
    const today = new Date().toISOString().slice(0, 10);
    const validPrograms = activePrograms.filter((p: any) => {
      if (p.clinic_id && p.clinic_id !== clinicId) return false;
      if (p.start_date && p.start_date > today) return false;
      if (p.end_date && p.end_date < today) return false;
      return true;
    });

    if (validPrograms.length === 0) {
      return {
        authorized: false,
        error: "Forbidden: Treatment plan is not currently active (either future-dated or expired)",
        statusCode: 403,
      };
    }

    // 5. Verify exercise is prescribed in one of the active, valid treatment programs
    const activeProgramIds = validPrograms.map((p) => p.id);
    let exerciseQuery = supabase
      .from("program_exercises")
      .select("id, program_id, exercise_id, status")
      .in("program_id", activeProgramIds)
      .eq("exercise_id", exerciseId)
      .eq("status", "active");

    if (programExerciseIdCandidate) {
      exerciseQuery = exerciseQuery.eq("id", programExerciseIdCandidate);
    }

    const { data: assignedExercises, error: exError } = await exerciseQuery;

    if (exError) {
      return {
        authorized: false,
        error: "Failed to verify prescribed exercise assignment",
        statusCode: 500,
      };
    }

    if (!assignedExercises || assignedExercises.length === 0) {
      if (programExerciseIdCandidate || programIdCandidate) {
        return {
          authorized: false,
          error: "Forbidden: Provided prescription linkage IDs do not match an active prescribed assignment for this exercise",
          statusCode: 403,
        };
      }
      return {
        authorized: false,
        error: `Forbidden: Exercise '${exerciseId}' is not prescribed in your active treatment plan`,
        statusCode: 403,
      };
    }

    const matchedAssignment = assignedExercises[0];
    const matchedProgram = validPrograms.find((p) => p.id === matchedAssignment.program_id);

    return {
      authorized: true,
      programId: matchedAssignment.program_id,
      programExerciseId: matchedAssignment.id,
      clinicId,
      doctorId: matchedProgram?.doctor_id ?? careTeam.doctor_id,
      statusCode: 200,
    };
  } catch (err) {
    console.error("Exception in verifySessionPrescriptionAuthorization:", err);
    return {
      authorized: false,
      error: "Internal server error verifying prescription authorization",
      statusCode: 500,
    };
  }
}

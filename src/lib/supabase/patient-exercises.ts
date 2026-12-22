import { ExerciseConfig } from "@/types/exercise";
import { ProgramExercise, TreatmentProgram } from "@/types/prescription";
import { FALLBACK_EXERCISES } from "@/config/exercises";

export interface PrescribedExerciseDetail extends ExerciseConfig {
  programExerciseId: string;
  programId: string;
  targetSets: number;
  targetRepsPerSet: number;
  targetFrequencyPerWeek: number;
  bodySide?: "left" | "right" | "bilateral" | "unilateral" | null;
  restDurationSeconds: number;
  clinicalNotes?: string | null;
}

export interface PatientPrescriptionState {
  isActivated: boolean;
  hasPlan: boolean;
  isError?: boolean;
  clinicName?: string;
  program: TreatmentProgram | null;
  assignedExercises: PrescribedExerciseDetail[];
  message?: string;
}

/** 
 * In-flight request deduplication cache to prevent duplicate fetches in React 18 / StrictMode.
 * Hardened with account scoping: prevents cross-account cache sharing and ensures
 * immediate invalidation upon sign-out or account switching.
 */
let activeAccountScope: string | null = null;
let inFlightPlanPromise: Promise<PatientPrescriptionState> | null = null;

/**
 * Invalidates and resets any in-flight or cached prescription fetch.
 * Call this on user logout or session switch to guarantee absolute cross-account data isolation.
 */
export function clearPatientPrescriptionCache(): void {
  inFlightPlanPromise = null;
  activeAccountScope = null;
}

/**
 * Sets the active account scope for prescription requests.
 * If the account scope changes, any previous in-flight promise is invalidated immediately.
 */
export function setPatientPrescriptionAccountScope(accountScope: string | null): void {
  if (activeAccountScope && activeAccountScope !== accountScope) {
    inFlightPlanPromise = null;
  }
  activeAccountScope = accountScope;
}

/**
 * Fetches the active treatment plan and assigned exercises for the current
 * authenticated patient from the secure server endpoint /api/patient/treatment-plan.
 *
 * CRITICAL CLINICAL RULE:
 * If the patient is not activated or has no active prescription,
 * this function NEVER returns unprescribed global exercises.
 */
export async function fetchPatientPrescribedExercises(
  forceRefresh = false,
  accountScope?: string
): Promise<PatientPrescriptionState> {
  if (accountScope !== undefined) {
    setPatientPrescriptionAccountScope(accountScope);
  }

  if (!forceRefresh && inFlightPlanPromise) {
    return inFlightPlanPromise;
  }

  const currentScope = activeAccountScope;

  const fetchPromise = (async () => {
    try {
      const res = await fetch("/api/patient/treatment-plan", {
        method: "GET",
        cache: "no-store",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return {
          isActivated: false,
          hasPlan: false,
          isError: true,
          program: null,
          assignedExercises: [],
          message: data.error || "Unable to load treatment plan. Please try again.",
        };
      }

      const data = await res.json();
      if (!data.hasPlan || !data.program || !Array.isArray(data.exercises)) {
        return {
          isActivated: data.isActivated ?? false,
          hasPlan: false,
          isError: false,
          clinicName: data.clinicName,
          program: null,
          assignedExercises: [],
          message: data.message || "Your clinician has not assigned exercises yet.",
        };
      }

      const program: TreatmentProgram = data.program;
      const programExercises: ProgramExercise[] = data.exercises;

      // Map each assigned program_exercise to the tracking configuration
      const assignedExercises: PrescribedExerciseDetail[] = [];

      for (const pEx of programExercises) {
        if (pEx.status !== "active") continue;

        const exId = pEx.exerciseId || (pEx as any).exercise_id || "prescribed-exercise";
        const baseConfig: ExerciseConfig = FALLBACK_EXERCISES.find((e) => e.id === exId) ?? {
          id: exId,
          name: pEx.exerciseName || exId.replace(/-/g, " "),
          description: "Prescribed clinical movement",
          bodyPart: "Rehabilitation",
          laterality: (pEx.bodySide as any) || "left",
          primaryJoint: { a: 11, b: 13, c: 15 },
          angleThresholds: { minAngle: 160, maxAngle: 45, tolerance: 8, peakHoldMs: 300 },
          formRules: [],
        };

        const rawMediaUrl =
          (pEx as any).tutorialMediaUrl ?? (pEx as any).tutorial_media_url;
        const rawMediaType =
          (pEx as any).tutorialMediaType ?? (pEx as any).tutorial_media_type;
        const tutorialMediaUrl =
          typeof rawMediaUrl === "string" && rawMediaUrl.trim().length > 0
            ? rawMediaUrl.trim()
            : baseConfig.tutorialMediaUrl;
        const tutorialMediaType: ExerciseConfig["tutorialMediaType"] = tutorialMediaUrl
          ? rawMediaType === "video" || /\.(mp4|webm)(\?|$)/i.test(tutorialMediaUrl)
            ? "video"
            : rawMediaType === "image"
              ? "image"
              : "gif"
          : undefined;

        assignedExercises.push({
          ...baseConfig,
          name: baseConfig.name,
          tutorialMediaUrl,
          tutorialMediaType,
          programExerciseId: pEx.id,
          programId: program.id,
          targetSets: pEx.targetSets ?? 3,
          targetRepsPerSet: pEx.targetRepsPerSet ?? 10,
          targetFrequencyPerWeek: pEx.targetFrequencyPerWeek ?? 3,
          bodySide: pEx.bodySide,
          restDurationSeconds: pEx.restDurationSeconds ?? 60,
          clinicalNotes: pEx.clinicalNotes,
        });
      }

      return {
        isActivated: true,
        hasPlan: assignedExercises.length > 0,
        isError: false,
        clinicName: data.clinicName,
        program,
        assignedExercises,
      };
    } catch (err) {
      console.error("Exception fetching patient prescribed exercises:", err);
      return {
        isActivated: false,
        hasPlan: false,
        isError: true,
        program: null,
        assignedExercises: [],
        message: "Network or authorization error retrieving assigned exercises.",
      };
    } finally {
      // Clear in-flight promise after resolution only if account scope hasn't changed
      if (activeAccountScope === currentScope) {
        inFlightPlanPromise = null;
      }
    }
  })();

  inFlightPlanPromise = fetchPromise;
  return fetchPromise;
}

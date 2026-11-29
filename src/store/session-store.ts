import { create } from "zustand";
import { ExerciseConfig, RepState } from "@/types/exercise";
import { DEFAULT_EXERCISE_ID, FALLBACK_EXERCISES } from "@/config/exercises";
import { fetchPatientPrescribedExercises, PrescribedExerciseDetail } from "@/lib/supabase/patient-exercises";

interface SessionState {
  /** Clinician-assigned exercises only. Unprescribed catalog items are excluded. */
  exercises: ExerciseConfig[];
  exercisesLoading: boolean;
  exercise: ExerciseConfig;
  hasPlan: boolean;
  isActivated: boolean;
  clinicName?: string;
  prescriptionMessage?: string;
  activeProgramId: string | null;
  activeProgramExerciseId: string | null;

  reps: number;
  fsmState: RepState;
  currentAngle: number;
  maxAngleThisSession: number;
  formWarnings: string[];
  /** Union of every distinct warning message seen this session, for the summary POST. */
  formWarningsEncountered: Set<string>;
  repTimestamps: number[];
  sessionStartedAt: number | null;
  isSessionActive: boolean;

  loadExercises: () => Promise<void>;
  setExercise: (exerciseId: string) => void;
  updateFromFsm: (snapshot: {
    state: RepState;
    reps: number;
    currentAngle: number;
    maxAngleThisRep: number;
    formWarnings: string[];
  }) => void;
  startSession: () => void;
  resetSession: () => void;
}

const initialExercise =
  FALLBACK_EXERCISES.find((e) => e.id === DEFAULT_EXERCISE_ID) ?? FALLBACK_EXERCISES[0];

export const useSessionStore = create<SessionState>((set, get) => ({
  exercises: [],
  exercisesLoading: false,
  exercise: initialExercise,
  hasPlan: false,
  isActivated: false,
  clinicName: undefined,
  prescriptionMessage: undefined,
  activeProgramId: null,
  activeProgramExerciseId: null,

  reps: 0,
  fsmState: "ready",
  currentAngle: 0,
  maxAngleThisSession: 0,
  formWarnings: [],
  formWarningsEncountered: new Set(),
  repTimestamps: [],
  sessionStartedAt: null,
  isSessionActive: false,

  loadExercises: async () => {
    if (get().exercisesLoading) return;
    set({ exercisesLoading: true });

    const result = await fetchPatientPrescribedExercises();

    if (result.hasPlan && result.assignedExercises.length > 0) {
      const currentId = get().exercise?.id;
      const matched = result.assignedExercises.find((e) => e.id === currentId) ?? result.assignedExercises[0];

      set({
        exercises: result.assignedExercises,
        exercisesLoading: false,
        exercise: matched,
        hasPlan: true,
        isActivated: result.isActivated,
        clinicName: result.clinicName,
        prescriptionMessage: undefined,
        activeProgramId: result.program?.id ?? null,
        activeProgramExerciseId: matched.programExerciseId ?? null,
      });
    } else {
      set({
        exercises: [],
        exercisesLoading: false,
        hasPlan: false,
        isActivated: result.isActivated,
        clinicName: result.clinicName,
        prescriptionMessage: result.message || "Your clinician has not assigned exercises yet.",
        activeProgramId: null,
        activeProgramExerciseId: null,
      });
    }
  },

  setExercise: (exerciseId) => {
    const exercise = get().exercises.find((e) => e.id === exerciseId);
    if (!exercise) return;
    const programExercise = exercise as PrescribedExerciseDetail;
    set({
      exercise,
      activeProgramExerciseId: programExercise.programExerciseId ?? null,
      activeProgramId: programExercise.programId ?? get().activeProgramId,
    });
    get().resetSession();
  },

  updateFromFsm: (snapshot) => {
    const encountered = get().formWarningsEncountered;
    let encounteredChanged = false;
    snapshot.formWarnings.forEach((w) => {
      if (!encountered.has(w)) {
        encountered.add(w);
        encounteredChanged = true;
      }
    });

    const prevReps = get().reps;
    const currentTimestamps = get().repTimestamps;
    let nextTimestamps = currentTimestamps;
    
    if (snapshot.reps > prevReps) {
      nextTimestamps = [...currentTimestamps];
      for (let i = 0; i < snapshot.reps - prevReps; i++) {
        nextTimestamps.push(Date.now());
      }
    }

    set({
      fsmState: snapshot.state,
      reps: snapshot.reps,
      currentAngle: snapshot.currentAngle,
      maxAngleThisSession: Math.max(
        get().maxAngleThisSession,
        snapshot.maxAngleThisRep
      ),
      formWarnings: snapshot.formWarnings,
      formWarningsEncountered: encounteredChanged ? new Set(encountered) : encountered,
      repTimestamps: nextTimestamps,
    });
  },

  startSession: () => {
    set({
      sessionStartedAt: Date.now(),
      isSessionActive: true,
      reps: 0,
      maxAngleThisSession: 0,
      formWarnings: [],
      formWarningsEncountered: new Set(),
      repTimestamps: [],
      fsmState: "ready",
    });
  },

  resetSession: () => {
    set({
      reps: 0,
      fsmState: "ready",
      currentAngle: 0,
      maxAngleThisSession: 0,
      formWarnings: [],
      formWarningsEncountered: new Set(),
      repTimestamps: [],
      sessionStartedAt: null,
      isSessionActive: false,
    });
  },
}));

export type TreatmentProgramStatus = "active" | "paused" | "completed" | "archived";

export type ProgramExerciseStatus = "active" | "paused" | "archived";

export type BodySide = "left" | "right" | "bilateral" | "unilateral" | null;

export interface ProgramExercise {
  id: string;
  programId: string;
  exerciseId: string;
  exerciseName?: string;
  targetSets: number;
  targetRepsPerSet: number;
  targetFrequencyPerWeek: number;
  bodySide?: BodySide;
  restDurationSeconds: number;
  clinicalNotes?: string | null;
  orderIndex: number;
  status: ProgramExerciseStatus;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TreatmentProgram {
  id: string;
  clinicId: string;
  patientId: string;
  doctorId: string;
  title: string;
  instructions?: string | null;
  startDate: string;
  endDate?: string | null;
  status: TreatmentProgramStatus;
  version?: number;
  exercises: ProgramExercise[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateProgramExerciseInput {
  exerciseId: string;
  targetSets: number;
  targetRepsPerSet: number;
  targetFrequencyPerWeek: number;
  bodySide?: BodySide;
  restDurationSeconds?: number;
  clinicalNotes?: string;
  orderIndex?: number;
}

export interface CreatePrescriptionPayload {
  patientId: string;
  title: string;
  instructions?: string | null;
  startDate?: string;
  endDate?: string | null;
  exercises: CreateProgramExerciseInput[];
}

export interface UpdatePrescriptionPayload {
  title?: string;
  instructions?: string | null;
  status?: TreatmentProgramStatus;
  endDate?: string | null;
}

export interface PatientTreatmentPlanResponse {
  hasPlan: boolean;
  program: TreatmentProgram | null;
  exercises: ProgramExercise[];
  isActivated: boolean;
  clinicName?: string;
  message?: string;
}

export interface ExerciseAdherenceBreakdown {
  exerciseId: string;
  exerciseName?: string;
  targetFrequencyPerWeek: number;
  completedOccurrences: number;
  adherencePercentage: number;
  targetWeeklyVolumeReps: number;
  actualWeeklyVolumeReps: number;
}

export interface AdherenceMetrics {
  programId: string;
  scheduledWeeklySessions: number;
  completedSessionsInWindow: number;
  adherencePercentage: number;
  targetWeeklyVolumeReps: number;
  actualWeeklyVolumeReps: number;
  volumePercentage: number;
  averagePainScore: number | null;
  painTrend: "improving" | "stable" | "worsening" | "insufficient_data";
  totalFormWarnings: number;
  windowDays: number;
  perExerciseAdherence: ExerciseAdherenceBreakdown[];
}

export interface PatientDetailData {
  patientId: string;
  patientEmail: string;
  fullName?: string | null;
  assignedAt: string;
  clinicName: string;
  clinicId: string;
  careTeamStatus: "active" | "discharged" | "inactive";
  activeProgram: TreatmentProgram | null;
  pastPrograms: TreatmentProgram[];
  sessions: PatientSessionHistoryItem[];
  adherence: AdherenceMetrics | null;
}

export interface PatientSessionHistoryItem {
  id: string;
  exerciseId: string;
  exerciseName: string;
  completedAt: string;
  totalReps: number;
  setCount: number;
  durationSeconds: number;
  painLevel: number;
  formWarningsCount: number;
  formWarnings: string[];
  repsPerMinute: number;
  paceCategory: string;
  programId?: string | null;
  programExerciseId?: string | null;
}

import { BodySide } from "@/types/prescription";

export type ExtractionApprovalStatus = "approved";

export interface DoctorApprovedExerciseInput {
  extractedExerciseId?: string | null;
  sourceExerciseName: string;
  exerciseId: string;
  targetSets: number;
  targetRepsPerSet: number;
  targetFrequencyPerWeek: number;
  restDurationSeconds?: number;
  bodySide?: BodySide;
  clinicalNotes?: string | null;
  orderIndex: number;
}

export interface ApproveExtractionPayload {
  title: string;
  instructions?: string | null;
  startDate?: string;
  endDate?: string | null;
  reviewNotes?: string | null;
  clinicianConfirmed: boolean;
  idempotencyKey?: string | null;
  exercises: DoctorApprovedExerciseInput[];
}

export interface ApprovedExerciseLineageRecord {
  id: string;
  approvalId: string;
  extractedExerciseId: string | null;
  sourceExerciseName: string;
  approvedExerciseId: string;
  targetSets: number;
  targetRepsPerSet: number;
  targetFrequencyPerWeek: number;
  restDurationSeconds: number;
  bodySide: BodySide;
  clinicalNotes: string | null;
  orderIndex: number;
}

export interface DocumentExtractionApprovalRecord {
  id: string;
  extractionId: string;
  documentId: string;
  clinicId: string;
  patientId: string;
  doctorId: string;
  treatmentProgramId: string;
  approvalStatus: ExtractionApprovalStatus;
  idempotencyKey?: string | null;
  reviewNotes?: string | null;
  approvedAt: string;
  approvedExercises: ApprovedExerciseLineageRecord[];
}

export interface ApproveExtractionResponse {
  success: boolean;
  reused?: boolean;
  approvalId?: string;
  treatmentProgramId?: string;
  approvedAt?: string;
  error?: string;
  code?: string;
}

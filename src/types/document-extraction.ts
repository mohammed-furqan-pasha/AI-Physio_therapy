export type ExtractionStatus = "processing" | "completed" | "failed";

export type ExtractionConfidenceLabel =
  | "explicit"
  | "ambiguous"
  | "unreadable"
  | "unsupported";

export type CatalogMatchStatus = "matched" | "ambiguous" | "unmatched";

export type ExtractedBodySide =
  | "left"
  | "right"
  | "bilateral"
  | "unilateral"
  | "ambiguous"
  | null;

export interface RawGeminiExtractedExercise {
  source_exercise_name: string;
  target_sets: number | null;
  target_reps_per_set: number | null;
  frequency_per_week: number | null;
  duration_seconds: number | null;
  rest_duration_seconds: number | null;
  body_side: ExtractedBodySide;
  clinical_notes: string | null;
  source_page: number | null;
  source_excerpt: string | null;
  confidence_or_uncertainty: ExtractionConfidenceLabel;
  uncertainty_reason: string | null;
}

export interface RawGeminiExtractionOutput {
  document_contains_rehab_exercises: boolean;
  document_summary: string | null;
  exercises: RawGeminiExtractedExercise[];
  warnings: string[];
}

export interface ExtractedExerciseDraftItem {
  id?: string;
  extraction_id?: string;
  document_id?: string;
  clinic_id?: string;
  patient_id?: string;
  order_index: number;
  source_exercise_name: string;
  matched_catalog_exercise_id: string | null;
  matched_catalog_exercise_name?: string | null;
  match_status: CatalogMatchStatus;
  target_sets: number | null;
  target_reps_per_set: number | null;
  frequency_per_week: number | null;
  duration_seconds: number | null;
  rest_duration_seconds: number | null;
  body_side: ExtractedBodySide;
  clinical_notes: string | null;
  source_page: number | null;
  source_excerpt: string | null;
  confidence_or_uncertainty: ExtractionConfidenceLabel;
  uncertainty_reason: string | null;
  requires_manual_review: boolean;
  created_at?: string;
}

export interface DocumentExtractionDraft {
  id: string;
  document_id: string;
  patient_id: string;
  clinic_id: string;
  requested_by: string;
  idempotency_key?: string | null;
  extraction_status: ExtractionStatus;
  provider: "gemini";
  model: string;
  document_summary: string | null;
  raw_extraction_json: Record<string, unknown> | null;
  validation_warnings: string[];
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
  exercises: ExtractedExerciseDraftItem[];
}

export interface ExtractDocumentResponse {
  success: boolean;
  extraction?: DocumentExtractionDraft;
  reused?: boolean;
  error?: string;
  code?: string;
}

export interface ListDocumentExtractionsResponse {
  success: boolean;
  extractions: DocumentExtractionDraft[];
  error?: string;
}

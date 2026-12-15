export type DocumentCategory =
  | "clinical_note"
  | "imaging_mri_xray"
  | "lab_report"
  | "discharge_summary"
  | "referral"
  | "other";

export type DocumentReviewStatus = "pending" | "reviewed" | "needs_attention";

export type DocumentAccessAction =
  | "token_issued"
  | "view_token_issued"
  | "download_token_issued"
  | "view"
  | "download"
  | "review"
  | "upload";

export const DOCUMENT_CATEGORIES: { value: DocumentCategory; label: string; description: string }[] = [
  { value: "clinical_note", label: "Clinical Note", description: "Physician/therapist consultation or session notes" },
  { value: "imaging_mri_xray", label: "Imaging (MRI / X-Ray / CT)", description: "Diagnostic radiology reports and scans" },
  { value: "lab_report", label: "Lab / Pathology Report", description: "Blood work, pathology, or biomechanical lab tests" },
  { value: "discharge_summary", label: "Discharge Summary", description: "Hospital or post-operative discharge reports" },
  { value: "referral", label: "Referral Letter", description: "Specialist or primary care referral documentation" },
  { value: "other", label: "Other Medical Record", description: "General health records, insurance or external forms" },
];

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface PatientDocument {
  id: string;
  clinic_id: string;
  patient_id: string;
  uploaded_by: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path: string;
  document_category: DocumentCategory;
  description: string | null;
  review_status: DocumentReviewStatus;
  created_at: string;
  updated_at: string;
  uploader_name?: string | null;
  uploader_role?: "doctor" | "patient" | null;
  reviews?: PatientDocumentReview[];
}

export interface PatientDocumentReview {
  id: string;
  document_id: string;
  doctor_id: string;
  clinic_id: string;
  clinical_note: string;
  review_status: "reviewed" | "needs_attention";
  created_at: string;
  doctor_name?: string | null;
}

export interface PatientDocumentAccessEvent {
  id: string;
  document_id: string;
  user_id: string;
  action: DocumentAccessAction;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface DocumentUploadResponse {
  success: boolean;
  document?: PatientDocument;
  error?: string;
}

export interface DocumentAccessResponse {
  success: boolean;
  signedUrl?: string;
  expiresIn?: number;
  fileName?: string;
  mimeType?: string;
  error?: string;
}

export interface DocumentReviewResponse {
  success: boolean;
  review?: PatientDocumentReview;
  documentStatus?: DocumentReviewStatus;
  error?: string;
}

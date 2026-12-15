import { SupabaseClient } from "@supabase/supabase-js";
import { ALLOWED_MIME_TYPES, AllowedMimeType, MAX_DOCUMENT_FILE_SIZE_BYTES } from "@/types/patient-document";

export const MEDICAL_RECORDS_BUCKET = "patient-medical-records";

export interface MagicByteValidationResult {
  valid: boolean;
  detectedMimeType?: AllowedMimeType;
  error?: string;
}

/**
 * Validates file magic bytes against the declared MIME type to prevent file-type spoofing.
 */
export function validateFileBufferMagicBytes(
  buffer: Buffer,
  declaredMimeType: string
): MagicByteValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "File buffer is empty" };
  }

  if (buffer.length > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File exceeds maximum allowed size of 10MB (${(buffer.length / (1024 * 1024)).toFixed(2)} MB uploaded)`,
    };
  }

  // 1. PDF signature: %PDF (0x25 0x50 0x44 0x46)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    if (declaredMimeType !== "application/pdf") {
      return {
        valid: false,
        error: `Declared MIME type (${declaredMimeType}) does not match detected PDF file signature`,
      };
    }
    return { valid: true, detectedMimeType: "application/pdf" };
  }

  // 2. JPEG signature: 0xFF 0xD8 0xFF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    if (declaredMimeType !== "image/jpeg") {
      return {
        valid: false,
        error: `Declared MIME type (${declaredMimeType}) does not match detected JPEG file signature`,
      };
    }
    return { valid: true, detectedMimeType: "image/jpeg" };
  }

  // 3. PNG signature: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (declaredMimeType !== "image/png") {
      return {
        valid: false,
        error: `Declared MIME type (${declaredMimeType}) does not match detected PNG file signature`,
      };
    }
    return { valid: true, detectedMimeType: "image/png" };
  }

  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(declaredMimeType)) {
    return {
      valid: false,
      error: `Unsupported MIME type: ${declaredMimeType}. Only PDF, JPEG, and PNG are allowed.`,
    };
  }

  return {
    valid: false,
    error: "File content does not match any authorized medical document signature (PDF, JPEG, or PNG)",
  };
}

/**
 * Strips path traversal characters, null bytes, and non-safe characters from filenames.
 */
export function sanitizeFileName(rawFileName: string): string {
  if (!rawFileName || typeof rawFileName !== "string") {
    return "document";
  }

  // Remove any path traversal components and directory slashes
  const base = rawFileName.replace(/^[a-zA-Z]:\\/, "").split(/[/\\]/).pop() || "document";

  // Strip null bytes and non-printable control characters
  const cleaned = base.replace(/[\0\x00-\x1F\x7F]/g, "").trim();

  // Replace disallowed characters with underscore, keeping alphanumeric, dots, hyphens, underscores
  const safe = cleaned.replace(/[^a-zA-Z0-9.\-_]/g, "_");

  // Prevent hidden file / empty filename or excessive dots
  return safe.length > 0 && safe !== "." && safe !== ".." ? safe : "document";
}

/**
 * Builds standard server-generated storage path for private medical records.
 * Format: {clinic_id}/{patient_id}/{document_id}/{safe_filename}
 */
export function generateDocumentStoragePath(
  clinicId: string,
  patientId: string,
  documentId: string,
  rawFileName: string
): string {
  const safe = sanitizeFileName(rawFileName);
  return `${clinicId}/${patientId}/${documentId}/${safe}`;
}

/**
 * Uploads document buffer to the private patient-medical-records bucket.
 */
export async function uploadDocumentFile(
  supabase: SupabaseClient,
  storagePath: string,
  fileBuffer: Buffer,
  mimeType: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.storage
      .from(MEDICAL_RECORDS_BUCKET)
      .upload(storagePath, fileBuffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Storage upload failed" };
  }
}

/**
 * Generates a short-lived signed URL for authorized viewing of a document.
 * Default expiration is 60 seconds.
 */
export async function createDocumentSignedUrl(
  supabase: SupabaseClient,
  storagePath: string,
  expiresInSeconds: number = 60
): Promise<{ signedUrl?: string; error?: string }> {
  try {
    const { data, error } = await supabase.storage
      .from(MEDICAL_RECORDS_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return { error: error?.message || "Failed to generate signed download URL" };
    }

    return { signedUrl: data.signedUrl };
  } catch (err: any) {
    return { error: err?.message || "Exception generating signed URL" };
  }
}

/**
 * Deletes document file from the private bucket (used for rollback on metadata failure).
 */
export async function deleteDocumentFile(
  supabase: SupabaseClient,
  storagePath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.storage
      .from(MEDICAL_RECORDS_BUCKET)
      .remove([storagePath]);

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Storage delete failed" };
  }
}

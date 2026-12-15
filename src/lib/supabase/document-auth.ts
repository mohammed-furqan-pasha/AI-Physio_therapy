import { SupabaseClient } from "@supabase/supabase-js";
import { PatientDocument } from "@/types/patient-document";

export interface DocumentReadAuthResult {
  authorized: boolean;
  document?: PatientDocument;
  role?: "patient" | "doctor";
  clinicId?: string;
  patientId?: string;
  statusCode: number;
  error?: string;
}

export interface DocumentUploadAuthResult {
  authorized: boolean;
  role?: "patient" | "doctor";
  clinicId?: string;
  patientId?: string;
  statusCode: number;
  error?: string;
}

export interface DocumentReviewAuthResult {
  authorized: boolean;
  document?: PatientDocument;
  clinicId?: string;
  patientId?: string;
  doctorId?: string;
  statusCode: number;
  error?: string;
}

/**
 * Verifies if the authenticated user has permission to read/view a specific medical document.
 * Enforces:
 * 1. Document exists.
 * 2. If user is the patient: must have active patient membership in the document's clinic.
 * 3. If user is not the patient: must be an active doctor in the document's clinic AND have an active care-team link to the patient.
 */
export async function verifyDocumentReadAccess(
  supabase: SupabaseClient,
  userId: string,
  documentId: string
): Promise<DocumentReadAuthResult> {
  try {
    const { data: document, error: docError } = await supabase
      .from("patient_documents")
      .select("*")
      .eq("id", documentId)
      .maybeSingle();

    if (docError) {
      if (docError.code === "42P01" || docError.message?.includes("does not exist")) {
        return {
          authorized: false,
          statusCode: 503,
          error: "Medical records database tables are not installed. Please apply the Task 004 migration.",
        };
      }
      return { authorized: false, statusCode: 500, error: "Failed to fetch document metadata" };
    }

    if (!document) {
      return { authorized: false, statusCode: 404, error: "Medical document not found" };
    }

    // Case 1: Caller is the patient who owns the document
    if (document.patient_id === userId) {
      const { data: membership } = await supabase
        .from("clinic_memberships")
        .select("role, status, clinic_id")
        .eq("user_id", userId)
        .eq("clinic_id", document.clinic_id)
        .eq("role", "patient")
        .eq("status", "active")
        .maybeSingle();

      if (!membership) {
        return {
          authorized: false,
          statusCode: 403,
          error: "Forbidden: Active clinic patient membership required to access this record",
        };
      }

      return {
        authorized: true,
        document,
        role: "patient",
        clinicId: document.clinic_id,
        patientId: document.patient_id,
        statusCode: 200,
      };
    }

    // Case 2: Caller is not the patient. Verify doctor membership + active care team assignment
    const { data: docMembership } = await supabase
      .from("clinic_memberships")
      .select("role, status")
      .eq("user_id", userId)
      .eq("clinic_id", document.clinic_id)
      .eq("role", "doctor")
      .eq("status", "active")
      .maybeSingle();

    if (!docMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Clinician is not an active member of this clinic or patient does not belong to this clinic",
      };
    }

    const { data: careTeam } = await supabase
      .from("patient_care_teams")
      .select("id, status")
      .eq("doctor_id", userId)
      .eq("patient_id", document.patient_id)
      .eq("clinic_id", document.clinic_id)
      .eq("status", "active")
      .maybeSingle();

    if (!careTeam) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Patient is not assigned to your active clinical care team",
      };
    }

    // Verify patient is currently active (not discharged or suspended)
    const { data: patientMembership } = await supabase
      .from("clinic_memberships")
      .select("status")
      .eq("user_id", document.patient_id)
      .eq("clinic_id", document.clinic_id)
      .eq("role", "patient")
      .eq("status", "active")
      .maybeSingle();

    if (!patientMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic",
      };
    }

    return {
      authorized: true,
      document,
      role: "doctor",
      clinicId: document.clinic_id,
      patientId: document.patient_id,
      statusCode: 200,
    };
  } catch (err: any) {
    return {
      authorized: false,
      statusCode: 500,
      error: err?.message || "Internal server error during document authorization check",
    };
  }
}

/**
 * Verifies if the caller has permission to upload a medical document for a specific patient.
 * - Patient uploading for self: Must be active patient in clinicId.
 * - Clinician uploading for patient: Must be active doctor in clinicId with active care-team link.
 */
export async function verifyDocumentUploadAccess(
  supabase: SupabaseClient,
  uploaderId: string,
  targetPatientId: string,
  clinicId: string
): Promise<DocumentUploadAuthResult> {
  try {
    if (uploaderId === targetPatientId) {
      const { data: membership } = await supabase
        .from("clinic_memberships")
        .select("role, status, clinic_id")
        .eq("user_id", uploaderId)
        .eq("clinic_id", clinicId)
        .eq("role", "patient")
        .eq("status", "active")
        .maybeSingle();

      if (!membership) {
        return {
          authorized: false,
          statusCode: 403,
          error: "Forbidden: Active clinic patient membership required to upload medical records",
        };
      }

      return {
        authorized: true,
        role: "patient",
        clinicId,
        patientId: targetPatientId,
        statusCode: 200,
      };
    }

    // Clinician upload for patient
    const { data: docMembership } = await supabase
      .from("clinic_memberships")
      .select("role, status")
      .eq("user_id", uploaderId)
      .eq("clinic_id", clinicId)
      .eq("role", "doctor")
      .eq("status", "active")
      .maybeSingle();

    if (!docMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Active clinician membership required in this clinic",
      };
    }

    const { data: careTeam } = await supabase
      .from("patient_care_teams")
      .select("id, status")
      .eq("doctor_id", uploaderId)
      .eq("patient_id", targetPatientId)
      .eq("clinic_id", clinicId)
      .eq("status", "active")
      .maybeSingle();

    if (!careTeam) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Patient is not assigned to your active care team in this clinic",
      };
    }

    // Verify patient is currently active (not discharged or suspended)
    const { data: patientMembership } = await supabase
      .from("clinic_memberships")
      .select("status")
      .eq("user_id", targetPatientId)
      .eq("clinic_id", clinicId)
      .eq("role", "patient")
      .eq("status", "active")
      .maybeSingle();

    if (!patientMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic",
      };
    }

    return {
      authorized: true,
      role: "doctor",
      clinicId,
      patientId: targetPatientId,
      statusCode: 200,
    };
  } catch (err: any) {
    return {
      authorized: false,
      statusCode: 500,
      error: err?.message || "Internal error verifying document upload authorization",
    };
  }
}

/**
 * Verifies if clinician has permission to submit a clinical review for a specific document.
 */
export async function verifyDocumentReviewAccess(
  supabase: SupabaseClient,
  doctorId: string,
  documentId: string
): Promise<DocumentReviewAuthResult> {
  try {
    const { data: document, error: docError } = await supabase
      .from("patient_documents")
      .select("*")
      .eq("id", documentId)
      .maybeSingle();

    if (docError || !document) {
      return {
        authorized: false,
        statusCode: docError ? 500 : 404,
        error: docError ? "Failed to locate document" : "Document not found",
      };
    }

    const { data: docMembership } = await supabase
      .from("clinic_memberships")
      .select("role, status")
      .eq("user_id", doctorId)
      .eq("clinic_id", document.clinic_id)
      .eq("role", "doctor")
      .eq("status", "active")
      .maybeSingle();

    if (!docMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Clinician is not an active doctor in this clinic",
      };
    }

    const { data: careTeam } = await supabase
      .from("patient_care_teams")
      .select("id, status")
      .eq("doctor_id", doctorId)
      .eq("patient_id", document.patient_id)
      .eq("clinic_id", document.clinic_id)
      .eq("status", "active")
      .maybeSingle();

    if (!careTeam) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Cannot review documents for patients outside your active care team",
      };
    }

    // Verify patient is currently active (not discharged or suspended)
    const { data: patientMembership } = await supabase
      .from("clinic_memberships")
      .select("status")
      .eq("user_id", document.patient_id)
      .eq("clinic_id", document.clinic_id)
      .eq("role", "patient")
      .eq("status", "active")
      .maybeSingle();

    if (!patientMembership) {
      return {
        authorized: false,
        statusCode: 403,
        error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic",
      };
    }

    return {
      authorized: true,
      document,
      clinicId: document.clinic_id,
      patientId: document.patient_id,
      doctorId,
      statusCode: 200,
    };
  } catch (err: any) {
    return {
      authorized: false,
      statusCode: 500,
      error: err?.message || "Error verifying document review permission",
    };
  }
}

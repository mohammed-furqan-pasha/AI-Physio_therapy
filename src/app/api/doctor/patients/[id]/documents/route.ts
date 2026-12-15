import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { validateDoctorPatientRelationship } from "@/lib/supabase/prescription-auth";
import {
  getPatientDocuments,
  insertPatientDocument,
  logDocumentAccessEvent,
} from "@/lib/supabase/patient-documents";
import {
  validateFileBufferMagicBytes,
  sanitizeFileName,
  generateDocumentStoragePath,
  uploadDocumentFile,
  deleteDocumentFile,
} from "@/lib/supabase/document-storage";
import {
  DOCUMENT_CATEGORIES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  DocumentCategory,
} from "@/types/patient-document";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: { id: string };
}

/**
 * GET /api/doctor/patients/[id]/documents
 * Returns all medical records for an active care-team patient in the clinician's clinic.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const targetPatientId = params.id;

  // Verify doctor-patient care-team relationship in this clinic
  const careTeamCheck = await validateDoctorPatientRelationship(
    supabase,
    doctorId,
    targetPatientId,
    clinicId
  );

  if (!careTeamCheck.valid) {
    return NextResponse.json(
      { error: careTeamCheck.error || "Patient is not assigned to your care team" },
      { status: careTeamCheck.statusCode || 403 }
    );
  }

  // Verify patient membership is active (not suspended or discharged)
  const { data: patientMembership } = await supabase
    .from("clinic_memberships")
    .select("status")
    .eq("user_id", targetPatientId)
    .eq("clinic_id", clinicId)
    .eq("role", "patient")
    .eq("status", "active")
    .maybeSingle();

  if (!patientMembership) {
    return NextResponse.json(
      { error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic" },
      { status: 403 }
    );
  }

  const result = await getPatientDocuments(supabase, targetPatientId, clinicId);

  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ success: true, documents: result.documents });
}

/**
 * POST /api/doctor/patients/[id]/documents
 * Allows an authorized doctor to upload a clinical document for their care-team patient.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const targetPatientId = params.id;

  // Verify doctor-patient care-team relationship
  const careTeamCheck = await validateDoctorPatientRelationship(
    supabase,
    doctorId,
    targetPatientId,
    clinicId
  );

  if (!careTeamCheck.valid) {
    return NextResponse.json(
      { error: careTeamCheck.error || "Patient is not assigned to your care team" },
      { status: careTeamCheck.statusCode || 403 }
    );
  }

  // Verify patient membership is active (not suspended or discharged)
  const { data: patientMembership } = await supabase
    .from("clinic_memberships")
    .select("status")
    .eq("user_id", targetPatientId)
    .eq("clinic_id", clinicId)
    .eq("role", "patient")
    .eq("status", "active")
    .maybeSingle();

  if (!patientMembership) {
    return NextResponse.json(
      { error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic" },
      { status: 403 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const category = formData.get("category") as DocumentCategory | null;
    const description = (formData.get("description") as string | null) || null;

    if (!file) {
      return NextResponse.json({ error: "No document file provided" }, { status: 400 });
    }

    if (!category) {
      return NextResponse.json({ error: "Document category is required" }, { status: 400 });
    }

    const validCategory = DOCUMENT_CATEGORIES.some((c) => c.value === category);
    if (!validCategory) {
      return NextResponse.json(
        { error: `Invalid category: ${category}` },
        { status: 400 }
      );
    }

    if (file.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 10MB maximum limit" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const magicCheck = validateFileBufferMagicBytes(buffer, file.type);

    if (!magicCheck.valid) {
      return NextResponse.json(
        { error: magicCheck.error || "File validation failed" },
        { status: 400 }
      );
    }

    const documentId = crypto.randomUUID();
    const safeFileName = sanitizeFileName(file.name);
    const storagePath = generateDocumentStoragePath(
      clinicId,
      targetPatientId,
      documentId,
      safeFileName
    );

    // 1. Storage upload
    const uploadResult = await uploadDocumentFile(
      supabase,
      storagePath,
      buffer,
      file.type
    );

    if (!uploadResult.success) {
      return NextResponse.json(
        { error: uploadResult.error || "Failed to upload document to secure storage" },
        { status: 500 }
      );
    }

    // 2. Metadata insertion (marked reviewed by uploading clinician by default or pending)
    const insertResult = await insertPatientDocument(supabase, {
      id: documentId,
      clinic_id: clinicId,
      patient_id: targetPatientId,
      uploaded_by: doctorId,
      file_name: safeFileName,
      file_size: file.size,
      mime_type: file.type,
      storage_path: storagePath,
      document_category: category,
      description: description?.trim() || null,
      review_status: "reviewed", // Doctor-uploaded documents are reviewed by the uploading clinician
    });

    if (!insertResult.success || !insertResult.document) {
      try {
        await deleteDocumentFile(supabase, storagePath);
      } catch (cleanupErr) {
        console.error("[Storage Rollback Error] Failed to delete orphaned doctor-uploaded object:", storagePath, cleanupErr);
      }
      return NextResponse.json(
        { error: insertResult.error || "Failed to save document metadata" },
        { status: 500 }
      );
    }

    // 3. Log access audit event
    const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0] || null;
    const userAgent = req.headers.get("user-agent") || null;
    await logDocumentAccessEvent(supabase, {
      document_id: documentId,
      user_id: doctorId,
      action: "upload",
      ip_address: ipAddress,
      user_agent: userAgent,
    });

    return NextResponse.json(
      { success: true, document: insertResult.document },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Internal error uploading medical record" },
      { status: 500 }
    );
  }
}

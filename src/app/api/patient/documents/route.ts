import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requirePatient } from "@/lib/supabase/clinic-auth";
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

/**
 * GET /api/patient/documents
 * Returns all medical records for the authenticated activated patient in their clinic.
 */
export async function GET() {
  const supabase = createClient();
  const auth = await requirePatient(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { patientId, clinicId, isActivated } = auth.context;

  if (!isActivated || !clinicId) {
    return NextResponse.json(
      { error: "Forbidden: Patient account is not activated with an active clinic membership" },
      { status: 403 }
    );
  }

  const result = await getPatientDocuments(supabase, patientId, clinicId);

  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ success: true, documents: result.documents });
}

/**
 * POST /api/patient/documents
 * Accepts multipart/form-data upload of a patient medical record (PDF, JPEG, PNG).
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const auth = await requirePatient(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { patientId, clinicId, isActivated } = auth.context;

  if (!isActivated || !clinicId) {
    return NextResponse.json(
      { error: "Forbidden: Patient account must be activated to upload medical records" },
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

    // Inspect file buffer magic bytes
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
      patientId,
      documentId,
      safeFileName
    );

    // 1. Upload to private bucket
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

    // 2. Insert metadata record in patient_documents
    const insertResult = await insertPatientDocument(supabase, {
      id: documentId,
      clinic_id: clinicId,
      patient_id: patientId,
      uploaded_by: patientId,
      file_name: safeFileName,
      file_size: file.size,
      mime_type: file.type,
      storage_path: storagePath,
      document_category: category,
      description: description?.trim() || null,
      review_status: "pending",
    });

    if (!insertResult.success || !insertResult.document) {
      // Best-effort rollback uploaded storage object on metadata failure to prevent orphan files
      try {
        await deleteDocumentFile(supabase, storagePath);
      } catch (cleanupErr) {
        console.error("[Storage Rollback Error] Failed to delete orphaned storage object:", storagePath, cleanupErr);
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
      user_id: patientId,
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

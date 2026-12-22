import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import {
  MEDICAL_RECORDS_BUCKET,
  validateFileBufferMagicBytes,
} from "@/lib/supabase/document-storage";
import { fetchExercisesServer } from "@/lib/supabase/exercises-server";
import {
  extractExercisesWithGemini,
  GeminiExtractionError,
  getConfiguredGeminiModel,
  isGeminiApiKeyConfigured,
} from "@/lib/gemini/document-extractor";
import { mapExtractedExercisesWithCatalog } from "@/lib/gemini/catalog-matcher";
import {
  beginDocumentExtraction,
  completeDocumentExtraction,
  failDocumentExtraction,
  listDocumentExtractions,
} from "@/lib/supabase/document-extractions/extraction-server";
import {
  ALLOWED_MIME_TYPES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
} from "@/types/patient-document";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface RouteParams {
  params: { id: string };
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
};

/**
 * GET /api/doctor/documents/[id]/extract
 * Lists all saved AI extraction drafts for an authorized care-team patient's document.
 */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const documentId = params.id;

  const accessCheck = await verifyDocumentReadAccess(supabase, doctorId, documentId);
  if (!accessCheck.authorized || !accessCheck.document) {
    return NextResponse.json(
      { error: accessCheck.error || "Forbidden" },
      { status: accessCheck.statusCode || 403, headers: NO_STORE_HEADERS }
    );
  }

  if (accessCheck.document.clinic_id !== clinicId) {
    return NextResponse.json(
      { error: "Forbidden: Cross-clinic access denied" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const result = await listDocumentExtractions(supabase, documentId, clinicId);
  if (!result.success) {
    return NextResponse.json(
      { error: result.error || "Failed to load document extractions" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { success: true, extractions: result.extractions },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * POST /api/doctor/documents/[id]/extract
 * Triggers Gemini-assisted rehabilitation exercise extraction for an authorized document.
 * Persists a validated AI draft only — NEVER creates active treatment_programs or prescriptions.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const documentId = params.id;

  // 1. Verify active doctor, care-team link, active patient, and exact clinic ownership
  const accessCheck = await verifyDocumentReadAccess(supabase, doctorId, documentId);
  if (!accessCheck.authorized || !accessCheck.document) {
    return NextResponse.json(
      { error: accessCheck.error || "Forbidden" },
      { status: accessCheck.statusCode || 403, headers: NO_STORE_HEADERS }
    );
  }

  const doc = accessCheck.document;

  if (doc.clinic_id !== clinicId) {
    return NextResponse.json(
      { error: "Forbidden: Cross-clinic extraction denied" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  // 2. Verify document metadata consistency and supported file type/size
  const expectedPrefix = `${doc.clinic_id}/${doc.patient_id}/${doc.id}/`;
  if (!doc.storage_path || !doc.storage_path.startsWith(expectedPrefix)) {
    return NextResponse.json(
      { error: "Document storage path failed integrity verification", code: "INVALID_STORAGE_PATH" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(doc.mime_type)) {
    return NextResponse.json(
      {
        error: `Unsupported document format (${doc.mime_type}). Only PDF, JPEG, and PNG are supported.`,
        code: "UNSUPPORTED_FILE",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (doc.file_size <= 0 || doc.file_size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    return NextResponse.json(
      {
        error: "Document file size is outside the permitted 10 MB extraction limit.",
        code: "UNSUPPORTED_FILE",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // 3. Fail fast if Gemini credentials are not configured (before downloading PHI)
  if (!isGeminiApiKeyConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error: "GEMINI_API_KEY is not configured on the server. AI extraction is unavailable.",
        code: "MISSING_API_KEY",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  // 4. Parse optional idempotency key
  let idempotencyKey: string | null = req.headers?.get("x-idempotency-key")?.trim() || null;
  if (!idempotencyKey) {
    try {
      const body = await req.json();
      if (body && typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) {
        idempotencyKey = body.idempotencyKey.trim().slice(0, 128);
      }
    } catch {
      // Empty body is valid for POST
    }
  }

  const configuredModel = getConfiguredGeminiModel();

  // 5. Initialize extraction record (checks idempotency, in-flight lock, and rate limit)
  const beginResult = await beginDocumentExtraction(supabase, {
    documentId: doc.id,
    clinicId: doc.clinic_id,
    patientId: doc.patient_id,
    doctorId,
    model: configuredModel,
    idempotencyKey,
  });

  if (beginResult.status === "reused" && beginResult.existingExtraction) {
    return NextResponse.json(
      {
        success: true,
        reused: true,
        extraction: beginResult.existingExtraction,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (beginResult.status !== "created" || !beginResult.extractionId) {
    return NextResponse.json(
      {
        success: false,
        error: beginResult.error || "Unable to start AI extraction",
        code: beginResult.status === "rate_limited" ? "RATE_LIMITED" : "EXTRACTION_INIT_FAILED",
      },
      { status: beginResult.statusCode, headers: NO_STORE_HEADERS }
    );
  }

  const extractionId = beginResult.extractionId;

  try {
    // 6. Download private document bytes directly on server (never send signed URLs to Gemini)
    const { data: blob, error: downloadError } = await supabase.storage
      .from(MEDICAL_RECORDS_BUCKET)
      .download(doc.storage_path);

    if (downloadError || !blob) {
      await failDocumentExtraction(supabase, {
        extractionId,
        errorCode: "STORAGE_DOWNLOAD_FAILED",
        errorMessage: "Failed to read private medical document from storage.",
      });
      return NextResponse.json(
        {
          success: false,
          error: "Failed to read private medical document from storage.",
          code: "STORAGE_DOWNLOAD_FAILED",
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 7. Validate file signature magic bytes before sending to Gemini
    const magicCheck = validateFileBufferMagicBytes(buffer, doc.mime_type);
    if (!magicCheck.valid) {
      await failDocumentExtraction(supabase, {
        extractionId,
        errorCode: "UNSUPPORTED_FILE",
        errorMessage: magicCheck.error || "Document file signature validation failed.",
      });
      return NextResponse.json(
        {
          success: false,
          error: magicCheck.error || "Document file signature validation failed.",
          code: "UNSUPPORTED_FILE",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 8. Run Gemini extraction
    const { model, output } = await extractExercisesWithGemini(buffer, doc.mime_type);

    // 9. Match extracted exercises conservatively against active catalog
    const catalog = await fetchExercisesServer();
    const mappedExercises = mapExtractedExercisesWithCatalog(output.exercises, catalog);

    // 10. Persist validated draft and extracted exercises
    const completeResult = await completeDocumentExtraction(supabase, {
      extractionId,
      documentId: doc.id,
      clinicId: doc.clinic_id,
      patientId: doc.patient_id,
      doctorId,
      model,
      documentSummary: output.document_summary,
      rawExtractionJson: output as unknown as Record<string, unknown>,
      validationWarnings: output.warnings,
      exercises: mappedExercises,
    });

    if (!completeResult.success || !completeResult.extraction) {
      await failDocumentExtraction(supabase, {
        extractionId,
        errorCode: "PERSISTENCE_FAILED",
        errorMessage: completeResult.error || "Failed to persist AI extraction draft.",
      });
      return NextResponse.json(
        {
          success: false,
          error: completeResult.error || "Failed to persist AI extraction draft.",
          code: "PERSISTENCE_FAILED",
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        extraction: completeResult.extraction,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    if (err instanceof GeminiExtractionError) {
      await failDocumentExtraction(supabase, {
        extractionId,
        errorCode: err.code,
        errorMessage: err.message,
      });
      return NextResponse.json(
        {
          success: false,
          error: err.message,
          code: err.code,
        },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }

    await failDocumentExtraction(supabase, {
      extractionId,
      errorCode: "INTERNAL_EXTRACTION_ERROR",
      errorMessage: "Unexpected error during AI document extraction.",
    });

    return NextResponse.json(
      {
        success: false,
        error: "Unexpected error during AI document extraction.",
        code: "INTERNAL_EXTRACTION_ERROR",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

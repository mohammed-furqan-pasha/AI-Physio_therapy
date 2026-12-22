jest.mock("@google/genai", () => ({
  GoogleGenAI: jest.fn(),
  ThinkingLevel: {
    MINIMAL: "MINIMAL",
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
    XHIGH: "XHIGH",
  },
  Type: {
    OBJECT: "OBJECT",
    STRING: "STRING",
    INTEGER: "INTEGER",
    BOOLEAN: "BOOLEAN",
    ARRAY: "ARRAY",
  },
}));

jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body: any, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: async () => body,
    })),
  },
}));

import { GET, POST } from "@/app/api/doctor/documents/[id]/extract/route";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import { validateFileBufferMagicBytes } from "@/lib/supabase/document-storage";
import { fetchExercisesServer } from "@/lib/supabase/exercises-server";
import {
  extractExercisesWithGemini,
  GeminiExtractionError,
  isGeminiApiKeyConfigured,
  getConfiguredGeminiModel,
} from "@/lib/gemini/document-extractor";
import {
  beginDocumentExtraction,
  completeDocumentExtraction,
  failDocumentExtraction,
  listDocumentExtractions,
} from "@/lib/supabase/document-extractions/extraction-server";
import { FALLBACK_EXERCISES } from "@/config/exercises";

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

jest.mock("@/lib/supabase/clinic-auth", () => ({
  requireDoctor: jest.fn(),
}));

jest.mock("@/lib/supabase/document-auth", () => ({
  verifyDocumentReadAccess: jest.fn(),
}));

jest.mock("@/lib/supabase/document-storage", () => ({
  MEDICAL_RECORDS_BUCKET: "patient-medical-records",
  validateFileBufferMagicBytes: jest.fn(),
}));

jest.mock("@/lib/supabase/exercises-server", () => ({
  fetchExercisesServer: jest.fn(),
}));

jest.mock("@/lib/gemini/document-extractor", () => {
  const actual = jest.requireActual("@/lib/gemini/document-extractor");
  return {
    ...actual,
    extractExercisesWithGemini: jest.fn(),
    isGeminiApiKeyConfigured: jest.fn(),
    getConfiguredGeminiModel: jest.fn(() => "gemini-4-hydrogen"),
  };
});

jest.mock("@/lib/supabase/document-extractions/extraction-server", () => ({
  beginDocumentExtraction: jest.fn(),
  completeDocumentExtraction: jest.fn(),
  failDocumentExtraction: jest.fn(),
  listDocumentExtractions: jest.fn(),
}));

describe("Doctor Document Extraction API (/api/doctor/documents/[id]/extract)", () => {
  const docId = "33333333-3333-3333-3333-333333333333";
  const clinicId = "11111111-1111-1111-1111-111111111111";
  const patientId = "22222222-2222-2222-2222-222222222222";
  const doctorId = "44444444-4444-4444-4444-444444444444";

  const validDoc = {
    id: docId,
    clinic_id: clinicId,
    patient_id: patientId,
    uploaded_by: patientId,
    file_name: "rehab_plan.pdf",
    file_size: 2048,
    mime_type: "application/pdf",
    storage_path: `${clinicId}/${patientId}/${docId}/rehab_plan.pdf`,
    document_category: "discharge_summary",
    review_status: "pending",
  };

  let mockFrom: jest.Mock;
  let mockDownload: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFrom = jest.fn();
    mockDownload = jest.fn().mockResolvedValue({
      data: {
        arrayBuffer: async () => Buffer.from("%PDF-1.7\nBicep Curl 3x10"),
      },
      error: null,
    });

    (createClient as jest.Mock).mockReturnValue({
      from: mockFrom,
      storage: {
        from: jest.fn().mockReturnValue({ download: mockDownload }),
      },
    });
    (isGeminiApiKeyConfigured as jest.Mock).mockReturnValue(true);
    (getConfiguredGeminiModel as jest.Mock).mockReturnValue("gemini-4-hydrogen");
    (validateFileBufferMagicBytes as jest.Mock).mockReturnValue({
      valid: true,
      detectedMimeType: "application/pdf",
    });
    (fetchExercisesServer as jest.Mock).mockResolvedValue(FALLBACK_EXERCISES);
  });

  function buildPostRequest(headers: Record<string, string> = {}, body?: any): any {
    return {
      headers: {
        get: (key: string) => headers[key.toLowerCase()] ?? null,
      },
      json: async () => body ?? {},
    };
  }

  it("rejects patient or unauthenticated caller via requireDoctor (401/403)", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: false,
      response: { status: 403, json: async () => ({ error: "Forbidden" }) },
    });

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(403);
    expect(extractExercisesWithGemini).not.toHaveBeenCalled();
  });

  it("rejects unassigned doctor, suspended patient, or missing document (403/404)", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: false,
      statusCode: 403,
      error: "Forbidden: Patient is not assigned to your active clinical care team",
    });

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(403);
    expect(mockDownload).not.toHaveBeenCalled();

    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: false,
      statusCode: 404,
      error: "Medical document not found",
    });
    const res404 = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res404.status).toBe(404);
  });

  it("rejects cross-clinic document access with 403", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId: "other-clinic-uuid" },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Cross-clinic");
  });

  it("returns 503 before downloading document bytes when GEMINI_API_KEY is missing", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });
    (isGeminiApiKeyConfigured as jest.Mock).mockReturnValue(false);

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.code).toBe("MISSING_API_KEY");
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("rejects unsupported MIME types safely", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: { ...validDoc, mime_type: "application/zip" },
      statusCode: 200,
    });

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe("UNSUPPORTED_FILE");
  });

  it("handles duplicate idempotency key by returning reused extraction without calling Gemini", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });
    (beginDocumentExtraction as jest.Mock).mockResolvedValue({
      status: "reused",
      extractionId: "ext-existing",
      existingExtraction: { id: "ext-existing", extraction_status: "completed", exercises: [] },
      statusCode: 200,
    });

    const res = await POST(
      buildPostRequest({ "x-idempotency-key": "idem-123" }),
      { params: { id: docId } }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.reused).toBe(true);
    expect(json.extraction.id).toBe("ext-existing");
    expect(extractExercisesWithGemini).not.toHaveBeenCalled();
  });

  it("records sanitized failure on Gemini timeout and returns 504", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });
    (beginDocumentExtraction as jest.Mock).mockResolvedValue({
      status: "created",
      extractionId: "ext-timeout-1",
      statusCode: 201,
    });
    (extractExercisesWithGemini as jest.Mock).mockRejectedValue(
      new GeminiExtractionError("GEMINI_TIMEOUT", "AI extraction timed out", 504, true)
    );

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(504);
    expect(failDocumentExtraction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extractionId: "ext-timeout-1",
        errorCode: "GEMINI_TIMEOUT",
      })
    );
  });

  it("succeeds for authorized assigned doctor, persists draft only, and never creates prescriptions or alters medical records", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });
    (beginDocumentExtraction as jest.Mock).mockResolvedValue({
      status: "created",
      extractionId: "ext-123",
      statusCode: 201,
    });
    (extractExercisesWithGemini as jest.Mock).mockResolvedValue({
      model: "gemini-4-hydrogen",
      output: {
        document_contains_rehab_exercises: true,
        document_summary: "Upper extremity rehab protocol",
        exercises: [
          {
            source_exercise_name: "Bicep Curl",
            target_sets: 3,
            target_reps_per_set: 10,
            frequency_per_week: 3,
            duration_seconds: null,
            rest_duration_seconds: 60,
            body_side: "left",
            clinical_notes: "Slow eccentric phase",
            source_page: 1,
            source_excerpt: "Left Bicep Curl: 3 sets of 10 reps, 3x/week",
            confidence_or_uncertainty: "explicit",
            uncertainty_reason: null,
          },
        ],
        warnings: [],
      },
    });
    (completeDocumentExtraction as jest.Mock).mockImplementation(async (_sb, payload) => ({
      success: true,
      extraction: {
        id: payload.extractionId,
        document_id: payload.documentId,
        clinic_id: payload.clinicId,
        patient_id: payload.patientId,
        requested_by: payload.doctorId,
        extraction_status: "completed",
        provider: "gemini",
        model: payload.model,
        document_summary: payload.documentSummary,
        raw_extraction_json: payload.rawExtractionJson,
        validation_warnings: payload.validationWarnings,
        error_code: null,
        error_message: null,
        created_at: "2026-12-15T00:00:00Z",
        completed_at: "2026-12-15T00:00:02Z",
        exercises: payload.exercises,
      },
    }));

    const res = await POST(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.extraction.exercises[0].matched_catalog_exercise_id).toBe("bicep-curl");

    // Verify NO prescription or patient_documents table writes occurred
    expect(mockFrom).not.toHaveBeenCalledWith("treatment_programs");
    expect(mockFrom).not.toHaveBeenCalledWith("program_exercises");
    expect(mockFrom).not.toHaveBeenCalledWith("patient_documents");
  });

  it("GET lists saved extraction drafts for authorized doctor", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: validDoc,
      statusCode: 200,
    });
    (listDocumentExtractions as jest.Mock).mockResolvedValue({
      success: true,
      extractions: [{ id: "ext-123", extraction_status: "completed", exercises: [] }],
    });

    const res = await GET(buildPostRequest(), { params: { id: docId } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.extractions).toHaveLength(1);
  });
});

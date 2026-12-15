import {
  validateApprovalPayload,
  approveExtractionAndCreatePrescription,
} from "@/lib/supabase/document-approvals/approval-server";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import { createPrescription } from "@/lib/supabase/prescription-server";
import { ApproveExtractionPayload } from "@/types/document-approval";

jest.mock("@/lib/supabase/document-auth", () => ({
  verifyDocumentReadAccess: jest.fn(),
}));

jest.mock("@/lib/supabase/prescription-server", () => ({
  createPrescription: jest.fn(),
}));

describe("Document Approval Validation & Atomic Transaction Contracts", () => {
  const validCatalogIds = new Set(["bicep-curl", "bodyweight-squat", "lateral-raise"]);

  const basePayload: ApproveExtractionPayload = {
    title: "Post-Op Shoulder Rehab",
    instructions: "Perform slowly without pain",
    startDate: "2026-12-15",
    endDate: "2027-01-15",
    reviewNotes: "Verified against discharge notes",
    clinicianConfirmed: true,
    idempotencyKey: "idem-key-1",
    exercises: [
      {
        extractedExerciseId: "ext-ex-1",
        sourceExerciseName: "Shoulder Lateral Raises",
        exerciseId: "lateral-raise",
        targetSets: 3,
        targetRepsPerSet: 12,
        targetFrequencyPerWeek: 4,
        restDurationSeconds: 60,
        bodySide: "left",
        clinicalNotes: "Keep elbow slightly bent",
        orderIndex: 0,
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("1. Clinician Edit & Payload Validation", () => {
    it("accepts a valid clinician-confirmed approval payload", () => {
      const res = validateApprovalPayload(basePayload, validCatalogIds);
      expect(res.valid).toBe(true);
    });

    it("rejects approval when clinicianConfirmed is false", () => {
      const res = validateApprovalPayload(
        { ...basePayload, clinicianConfirmed: false },
        validCatalogIds
      );
      expect(res.valid).toBe(false);
      expect(res.statusCode).toBe(422);
      expect(res.code).toBe("CONFIRMATION_REQUIRED");
    });

    it("rejects approval when zero exercises are selected", () => {
      const res = validateApprovalPayload(
        { ...basePayload, exercises: [] },
        validCatalogIds
      );
      expect(res.valid).toBe(false);
      expect(res.statusCode).toBe(422);
      expect(res.code).toBe("NO_EXERCISES_SELECTED");
    });

    it("rejects invalid or non-existent catalog exercise IDs", () => {
      const res = validateApprovalPayload(
        {
          ...basePayload,
          exercises: [
            { ...basePayload.exercises[0], exerciseId: "invented-exercise-id" },
          ],
        },
        validCatalogIds
      );
      expect(res.valid).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(res.code).toBe("INVALID_CATALOG_EXERCISE");
    });

    it("rejects missing or out-of-range dosage targets (sets/reps/frequency)", () => {
      const missingSets = validateApprovalPayload(
        {
          ...basePayload,
          exercises: [
            { ...basePayload.exercises[0], targetSets: null as any },
          ],
        },
        validCatalogIds
      );
      expect(missingSets.valid).toBe(false);
      expect(missingSets.statusCode).toBe(422);

      const zeroReps = validateApprovalPayload(
        {
          ...basePayload,
          exercises: [
            { ...basePayload.exercises[0], targetRepsPerSet: 0 },
          ],
        },
        validCatalogIds
      );
      expect(zeroReps.valid).toBe(false);
      expect(zeroReps.statusCode).toBe(422);

      const highFreq = validateApprovalPayload(
        {
          ...basePayload,
          exercises: [
            { ...basePayload.exercises[0], targetFrequencyPerWeek: 35 },
          ],
        },
        validCatalogIds
      );
      expect(highFreq.valid).toBe(false);
      expect(highFreq.statusCode).toBe(422);
    });

    it("rejects invalid date range where endDate precedes startDate", () => {
      const res = validateApprovalPayload(
        { ...basePayload, startDate: "2026-12-20", endDate: "2026-12-10" },
        validCatalogIds
      );
      expect(res.valid).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(res.code).toBe("INVALID_DATE_RANGE");
    });
  });

  describe("2. Atomic Approval RPC & Lineage Guarantees", () => {
    const extractionId = "ext-111";
    const doctorId = "doc-222";
    const clinicId = "clinic-333";
    const patientId = "patient-444";
    const documentId = "doc-file-555";

    function buildSupabaseMock(rpcImpl: jest.Mock) {
      return {
        from: jest.fn((table: string) => {
          if (table === "patient_document_extractions") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: extractionId,
                  document_id: documentId,
                  clinic_id: clinicId,
                  patient_id: patientId,
                  extraction_status: "completed",
                },
                error: null,
              }),
            };
          }
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          };
        }),
        rpc: rpcImpl,
      } as any;
    }

    it("passes doctor-edited values (not blindly copied Gemini values) to atomic RPC and preserves original extraction", async () => {
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
        statusCode: 200,
      });

      const mockRpc = jest.fn().mockResolvedValue({
        data: {
          status: "approved",
          approval_id: "appr-999",
          treatment_program_id: "prog-888",
          approved_at: "2026-12-15T10:00:00Z",
        },
        error: null,
      });

      const supabase = buildSupabaseMock(mockRpc);
      const res = await approveExtractionAndCreatePrescription(supabase, {
        extractionId,
        doctorId,
        clinicId,
        payload: basePayload,
        validCatalogIds,
      });

      expect(res.success).toBe(true);
      expect(res.statusCode).toBe(201);
      expect(res.approvalId).toBe("appr-999");
      expect(res.treatmentProgramId).toBe("prog-888");
      expect(mockRpc).toHaveBeenCalledWith(
        "approve_document_extraction_and_create_prescription",
        expect.objectContaining({
          p_extraction_id: extractionId,
          p_title: "Post-Op Shoulder Rehab",
          p_idempotency_key: "idem-key-1",
          p_exercises: [
            expect.objectContaining({
              extracted_exercise_id: "ext-ex-1",
              source_exercise_name: "Shoulder Lateral Raises",
              exercise_id: "lateral-raise",
              target_sets: 3,
              target_reps_per_set: 12,
              target_frequency_per_week: 4,
            }),
          ],
        })
      );
      // Original extraction tables were never mutated directly
      expect(supabase.from).not.toHaveBeenCalledWith("patient_document_extracted_exercises");
    });

    it("returns 409 Conflict when RPC reports extraction is already approved", async () => {
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
        statusCode: 200,
      });

      const mockRpc = jest.fn().mockResolvedValue({
        data: { status: "already_approved" },
        error: null,
      });

      const supabase = buildSupabaseMock(mockRpc);
      const res = await approveExtractionAndCreatePrescription(supabase, {
        extractionId,
        doctorId,
        clinicId,
        payload: basePayload,
        validCatalogIds,
      });

      expect(res.success).toBe(false);
      expect(res.statusCode).toBe(409);
      expect(res.code).toBe("ALREADY_APPROVED");
    });

    it("returns 200 with reused=true on idempotent retry without creating duplicate treatment programs", async () => {
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
        statusCode: 200,
      });

      const mockRpc = jest.fn().mockResolvedValue({
        data: {
          status: "reused",
          approval_id: "appr-999",
          treatment_program_id: "prog-888",
          approved_at: "2026-12-15T10:00:00Z",
        },
        error: null,
      });

      const supabase = buildSupabaseMock(mockRpc);
      const res = await approveExtractionAndCreatePrescription(supabase, {
        extractionId,
        doctorId,
        clinicId,
        payload: basePayload,
        validCatalogIds,
      });

      expect(res.success).toBe(true);
      expect(res.reused).toBe(true);
      expect(res.statusCode).toBe(200);
      expect(res.treatmentProgramId).toBe("prog-888");
      expect(createPrescription).not.toHaveBeenCalled();
    });

    it("does not report success if RPC transaction rolls back with an error", async () => {
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
        statusCode: 200,
      });

      const mockRpc = jest.fn().mockResolvedValue({
        data: null,
        error: { code: "P0001", message: "Prescription creation failed: invalid exercise" },
      });

      const supabase = buildSupabaseMock(mockRpc);
      const res = await approveExtractionAndCreatePrescription(supabase, {
        extractionId,
        doctorId,
        clinicId,
        payload: basePayload,
        validCatalogIds,
      });

      expect(res.success).toBe(false);
      expect(res.statusCode).toBe(400);
      expect(res.treatmentProgramId).toBeUndefined();
      expect(res.approvalId).toBeUndefined();
    });
  });
});

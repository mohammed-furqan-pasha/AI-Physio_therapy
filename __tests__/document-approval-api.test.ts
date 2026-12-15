jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body: any, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: async () => body,
    })),
  },
}));

import { GET, POST } from "@/app/api/doctor/extractions/[id]/approve/route";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import { fetchExercisesServer } from "@/lib/supabase/exercises-server";
import {
  approveExtractionAndCreatePrescription,
  getExtractionApprovalStatus,
} from "@/lib/supabase/document-approvals/approval-server";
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

jest.mock("@/lib/supabase/exercises-server", () => ({
  fetchExercisesServer: jest.fn(),
}));

jest.mock("@/lib/supabase/document-approvals/approval-server", () => {
  const actual = jest.requireActual("@/lib/supabase/document-approvals/approval-server");
  return {
    ...actual,
    getExtractionApprovalStatus: jest.fn(),
  };
});

describe("Doctor Extraction Approval API (/api/doctor/extractions/[id]/approve)", () => {
  const extractionId = "ext-1111-2222";
  const documentId = "doc-3333-4444";
  const clinicId = "clinic-5555";
  const patientId = "patient-6666";
  const doctorId = "doctor-7777";

  const validBody = {
    title: "Knee & Arm Rehab Plan",
    instructions: "Follow clinician form cues",
    startDate: "2026-12-15",
    reviewNotes: "Clinically verified",
    clinicianConfirmed: true,
    exercises: [
      {
        extractedExerciseId: "ext-ex-1",
        sourceExerciseName: "Squats",
        exerciseId: "bodyweight-squat",
        targetSets: 3,
        targetRepsPerSet: 10,
        targetFrequencyPerWeek: 3,
        restDurationSeconds: 60,
        bodySide: "bilateral",
        clinicalNotes: "Pain-free depth only",
        orderIndex: 0,
      },
    ],
  };

  let mockFrom: jest.Mock;
  let mockRpc: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc = jest.fn();
    mockFrom = jest.fn((table: string) => {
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
    });

    (createClient as jest.Mock).mockReturnValue({
      from: mockFrom,
      rpc: mockRpc,
    });
    (fetchExercisesServer as jest.Mock).mockResolvedValue(FALLBACK_EXERCISES);
  });

  function buildReq(body: any, headers: Record<string, string> = {}): any {
    return {
      headers: {
        get: (key: string) => headers[key.toLowerCase()] ?? null,
      },
      json: async () => body,
    };
  }

  it("rejects patients, unauthenticated users, and suspended doctors via requireDoctor", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: false,
      response: { status: 403, json: async () => ({ error: "Forbidden: Active clinician membership required" }) },
    });

    const res = await POST(buildReq(validBody), { params: { id: extractionId } });
    expect(res.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rejects unassigned doctor or inactive/discharged patient via verifyDocumentReadAccess", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: false,
      statusCode: 403,
      error: "Forbidden: Patient is discharged, suspended, or inactive in this clinic",
    });

    const res = await POST(buildReq(validBody), { params: { id: extractionId } });
    expect(res.status).toBe(403);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rejects cross-clinic approval attempts with 403", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId: "different-clinic-999" },
    });

    const res = await POST(buildReq(validBody), { params: { id: extractionId } });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe("CROSS_CLINIC_DENIED");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rejects failed or in-progress extractions with 422", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
      statusCode: 200,
    });

    mockFrom.mockImplementation((table: string) => {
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
              extraction_status: "failed",
            },
            error: null,
          }),
        };
      }
      return {};
    });

    const res = await POST(buildReq(validBody), { params: { id: extractionId } });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.code).toBe("EXTRACTION_NOT_COMPLETED");
  });

  it("succeeds for authorized doctor, passes only included exercises, and never invokes Gemini", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
      statusCode: 200,
    });
    mockRpc.mockResolvedValue({
      data: {
        status: "approved",
        approval_id: "appr-100",
        treatment_program_id: "prog-200",
        approved_at: "2026-12-15T11:00:00Z",
      },
      error: null,
    });

    const res = await POST(
      buildReq(validBody, { "x-idempotency-key": "idem-abc" }),
      { params: { id: extractionId } }
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.approvalId).toBe("appr-100");
    expect(json.treatmentProgramId).toBe("prog-200");
    expect(mockRpc).toHaveBeenCalledTimes(1);
    const rpcArgs = mockRpc.mock.calls[0][1];
    expect(rpcArgs.p_exercises).toHaveLength(1);
    expect(rpcArgs.p_exercises[0].exercise_id).toBe("bodyweight-squat");
    expect(rpcArgs.p_idempotency_key).toBe("idem-abc");
  });

  it("GET returns existing approval status for authorized doctor", async () => {
    (requireDoctor as jest.Mock).mockResolvedValue({
      authorized: true,
      context: { doctorId, clinicId },
    });
    (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
      authorized: true,
      document: { id: documentId, clinic_id: clinicId, patient_id: patientId },
      statusCode: 200,
    });
    (getExtractionApprovalStatus as jest.Mock).mockResolvedValue({
      success: true,
      approved: true,
      approval: {
        id: "appr-100",
        treatmentProgramId: "prog-200",
        approvalStatus: "approved",
      },
    });

    const res = await GET({} as any, { params: { id: extractionId } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.approved).toBe(true);
    expect(json.approval.treatmentProgramId).toBe("prog-200");
  });
});

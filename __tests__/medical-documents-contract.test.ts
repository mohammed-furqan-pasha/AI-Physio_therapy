import {
  verifyDocumentReadAccess,
  verifyDocumentUploadAccess,
  verifyDocumentReviewAccess,
} from "@/lib/supabase/document-auth";
import { PatientDocument } from "@/types/patient-document";

describe("Medical Documents Authorization & Tenancy Contracts", () => {
  const mockDoc: PatientDocument = {
    id: "doc-001",
    clinic_id: "clinic-alpha",
    patient_id: "patient-101",
    uploaded_by: "patient-101",
    file_name: "lumbar_mri.pdf",
    file_size: 2048500,
    mime_type: "application/pdf",
    storage_path: "clinic-alpha/patient-101/doc-001/lumbar_mri.pdf",
    document_category: "imaging_mri_xray",
    description: "L4-L5 MRI scan",
    review_status: "pending",
    created_at: "2026-03-01T10:00:00Z",
    updated_at: "2026-03-01T10:00:00Z",
  };

  describe("verifyDocumentReadAccess", () => {
    it("should return 404 when document does not exist", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, "patient-101", "non-existent");
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(404);
      expect(res.error).toContain("Medical document not found");
    });

    it("should authorize patient viewing their own document in their active clinic", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "patient", status: "active", clinic_id: "clinic-alpha" },
                error: null,
              }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, "patient-101", "doc-001");
      expect(res.authorized).toBe(true);
      expect(res.role).toBe("patient");
      expect(res.statusCode).toBe(200);
      expect(res.document?.id).toBe("doc-001");
    });

    it("should reject patient if their clinic membership is inactive or missing", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, "patient-101", "doc-001");
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Active clinic patient membership required");
    });

    it("should authorize clinician with active care team relationship in the same clinic", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: "care-1", status: "active" },
                error: null,
              }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, "doctor-555", "doc-001");
      expect(res.authorized).toBe(true);
      expect(res.role).toBe("doctor");
      expect(res.statusCode).toBe(200);
    });

    it("should reject clinician if they have NO active care team link to the patient", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, "doctor-555", "doc-001");
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Patient is not assigned to your active clinical care team");
    });
  });

  describe("verifyDocumentUploadAccess", () => {
    it("should authorize patient uploading for themselves in their clinic", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({
            data: { role: "patient", status: "active", clinic_id: "clinic-alpha" },
            error: null,
          }),
        }),
      } as any;

      const res = await verifyDocumentUploadAccess(
        mockSupabase,
        "patient-101",
        "patient-101",
        "clinic-alpha"
      );
      expect(res.authorized).toBe(true);
      expect(res.role).toBe("patient");
    });

    it("should authorize doctor uploading for care team patient in their clinic", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: "care-1", status: "active" },
                error: null,
              }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentUploadAccess(
        mockSupabase,
        "doctor-555",
        "patient-101",
        "clinic-alpha"
      );
      expect(res.authorized).toBe(true);
      expect(res.role).toBe("doctor");
    });

    it("should reject doctor uploading for an unassigned patient", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentUploadAccess(
        mockSupabase,
        "doctor-555",
        "patient-999",
        "clinic-alpha"
      );
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Patient is not assigned to your active care team");
    });
  });

  describe("verifyDocumentReviewAccess", () => {
    it("should authorize clinician review when care team link exists", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: "care-1", status: "active" },
                error: null,
              }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReviewAccess(mockSupabase, "doctor-555", "doc-001");
      expect(res.authorized).toBe(true);
      expect(res.clinicId).toBe("clinic-alpha");
      expect(res.patientId).toBe("patient-101");
    });

    it("should reject review if clinician is not on the patient's care team", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: mockDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { role: "doctor", status: "active" },
                error: null,
              }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReviewAccess(mockSupabase, "doctor-unassigned", "doc-001");
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Cannot review documents for patients outside your active care team");
    });
  });
});

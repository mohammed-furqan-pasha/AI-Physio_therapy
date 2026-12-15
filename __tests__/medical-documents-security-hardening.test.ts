import {
  verifyDocumentReadAccess,
  verifyDocumentUploadAccess,
  verifyDocumentReviewAccess,
} from "@/lib/supabase/document-auth";
import {
  validateFileBufferMagicBytes,
  sanitizeFileName,
  generateDocumentStoragePath,
  deleteDocumentFile,
} from "@/lib/supabase/document-storage";
import {
  insertPatientDocument,
  insertDocumentReview,
  logDocumentAccessEvent,
} from "@/lib/supabase/patient-documents";
import { PatientDocument } from "@/types/patient-document";

describe("Medical Documents Security Hardening & Edge-Case Validation", () => {
  const baseDoc: PatientDocument = {
    id: "33333333-3333-3333-3333-333333333333",
    clinic_id: "11111111-1111-1111-1111-111111111111",
    patient_id: "22222222-2222-2222-2222-222222222222",
    uploaded_by: "22222222-2222-2222-2222-222222222222",
    file_name: "mri_lumbar.pdf",
    file_size: 1048576,
    mime_type: "application/pdf",
    storage_path: "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/33333333-3333-3333-3333-333333333333/mri_lumbar.pdf",
    document_category: "imaging_mri_xray",
    description: "Post-op lumbar scan",
    review_status: "pending",
    created_at: "2026-03-01T12:00:00Z",
    updated_at: "2026-03-01T12:00:00Z",
  };

  describe("1. Suspended / Discharged Patient Access Restrictions", () => {
    it("should deny read access to a suspended or discharged patient", async () => {
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: baseDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              // Patient membership status is 'suspended' instead of 'active'
              maybeSingle: jest.fn().mockResolvedValue({
                data: null,
                error: null,
              }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, baseDoc.patient_id, baseDoc.id);
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Active clinic patient membership required");
    });

    it("should deny clinician access if the target patient is discharged or suspended", async () => {
      const doctorId = "44444444-4444-4444-4444-444444444444";
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: baseDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn((field: string, val: string) => {
                const chain: any = {
                  select: jest.fn().mockReturnThis(),
                  eq: jest.fn().mockReturnThis(),
                  maybeSingle: jest.fn(),
                };
                if (val === doctorId) {
                  // Doctor is active
                  chain.maybeSingle.mockResolvedValue({ data: { role: "doctor", status: "active" }, error: null });
                } else if (val === baseDoc.patient_id) {
                  // Patient is discharged or missing active membership
                  chain.maybeSingle.mockResolvedValue({ data: null, error: null });
                }
                return chain;
              }),
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: "care-1", status: "active" }, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, doctorId, baseDoc.id);
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("discharged, suspended, or inactive");
    });
  });

  describe("2. Unassigned Doctor & Cross-Clinic Tenancy Protection", () => {
    it("should deny doctor access if care team assignment does not exist", async () => {
      const doctorId = "55555555-5555-5555-5555-555555555555";
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: baseDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: { role: "doctor", status: "active" }, error: null }),
            };
          }
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              // Doctor is NOT in patient's care team
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, doctorId, baseDoc.id);
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Patient is not assigned to your active clinical care team");
    });

    it("should deny doctor access if doctor belongs to a different clinic", async () => {
      const foreignDoctorId = "66666666-6666-6666-6666-666666666666";
      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_documents") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({ data: baseDoc, error: null }),
            };
          }
          if (table === "clinic_memberships") {
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              // Doctor is NOT in document's clinic_alpha
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            };
          }
          return {};
        }),
      } as any;

      const res = await verifyDocumentReadAccess(mockSupabase, foreignDoctorId, baseDoc.id);
      expect(res.authorized).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.error).toContain("Clinician is not an active member of this clinic");
    });
  });

  describe("3. Storage Path & Filename Sanitation", () => {
    it("should enforce exact 4-segment structure: clinic/patient/document/safe_file", () => {
      const path = generateDocumentStoragePath(
        "clinic-1",
        "patient-1",
        "doc-1",
        "lumbar scan.pdf"
      );
      const segments = path.split("/");
      expect(segments).toHaveLength(4);
      expect(segments[0]).toBe("clinic-1");
      expect(segments[1]).toBe("patient-1");
      expect(segments[2]).toBe("doc-1");
      expect(segments[3]).toBe("lumbar_scan.pdf");
    });

    it("should prevent directory traversal and null byte injection in storage paths", () => {
      const maliciousName = "../../root/secrets\0.pdf";
      const sanitized = sanitizeFileName(maliciousName);
      expect(sanitized.includes("..")).toBe(false);
      expect(sanitized.includes("\0")).toBe(false);
      expect(sanitized).toBe("secrets.pdf");
    });
  });

  describe("4. Best-Effort Cleanup on Metadata Write Failure", () => {
    it("deleteDocumentFile safely deletes uploaded storage object on rollback", async () => {
      const mockRemove = jest.fn().mockResolvedValue({ error: null });
      const mockSupabase = {
        storage: {
          from: jest.fn().mockReturnValue({ remove: mockRemove }),
        },
      } as any;

      const res = await deleteDocumentFile(mockSupabase, baseDoc.storage_path);
      expect(res.success).toBe(true);
      expect(mockRemove).toHaveBeenCalledWith([baseDoc.storage_path]);
    });

    it("deleteDocumentFile handles storage errors gracefully during rollback", async () => {
      const mockRemove = jest.fn().mockResolvedValue({ error: { message: "Storage network error" } });
      const mockSupabase = {
        storage: {
          from: jest.fn().mockReturnValue({ remove: mockRemove }),
        },
      } as any;

      const res = await deleteDocumentFile(mockSupabase, baseDoc.storage_path);
      expect(res.success).toBe(false);
      expect(res.error).toBe("Storage network error");
    });
  });

  describe("5. Audit Log RPC & Review RPC Contract Alignment", () => {
    it("logDocumentAccessEvent should route view actions to log_document_access_token_issued RPC", async () => {
      const mockRpc = jest.fn().mockResolvedValue({ data: true, error: null });
      const mockSupabase = {
        rpc: mockRpc,
      } as any;

      const res = await logDocumentAccessEvent(mockSupabase, {
        document_id: baseDoc.id,
        user_id: baseDoc.patient_id,
        action: "view",
        ip_address: "10.0.0.1",
        user_agent: "Mozilla/5.0",
      });

      expect(res.success).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith("log_document_access_token_issued", {
        p_document_id: baseDoc.id,
        p_action: "view_token_issued",
        p_ip_address: "10.0.0.1",
        p_user_agent: "Mozilla/5.0",
      });
    });

    it("logDocumentAccessTokenIssued explicitly differentiates signed URL issuance from completed downloads", async () => {
      const mockRpc = jest.fn().mockResolvedValue({ data: true, error: null });
      const mockSupabase = {
        rpc: mockRpc,
      } as any;

      const res = await logDocumentAccessEvent(mockSupabase, {
        document_id: baseDoc.id,
        user_id: baseDoc.patient_id,
        action: "download_token_issued",
        ip_address: "10.0.0.2",
        user_agent: "Curl/8.0",
      });

      expect(res.success).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith("log_document_access_token_issued", {
        p_document_id: baseDoc.id,
        p_action: "download_token_issued",
        p_ip_address: "10.0.0.2",
        p_user_agent: "Curl/8.0",
      });
    });

    it("insertDocumentReview should call record_clinical_document_review RPC when available", async () => {
      const mockReviewResponse = {
        id: "rev-999",
        document_id: baseDoc.id,
        doctor_id: "doc-1",
        clinical_note: "Patient is recovering well. Cleared for core stability progression.",
        review_status: "reviewed",
        created_at: new Date().toISOString(),
      };
      const mockRpc = jest.fn().mockResolvedValue({ data: mockReviewResponse, error: null });
      const mockSupabase = {
        rpc: mockRpc,
      } as any;

      const res = await insertDocumentReview(mockSupabase, {
        document_id: baseDoc.id,
        doctor_id: "doc-1",
        clinic_id: baseDoc.clinic_id,
        clinical_note: "Patient is recovering well. Cleared for core stability progression.",
        review_status: "reviewed",
      });

      expect(res.success).toBe(true);
      expect(res.review?.id).toBe("rev-999");
      expect(mockRpc).toHaveBeenCalledWith("record_clinical_document_review", {
        p_document_id: baseDoc.id,
        p_clinical_note: "Patient is recovering well. Cleared for core stability progression.",
        p_review_status: "reviewed",
      });
    });
  });
});

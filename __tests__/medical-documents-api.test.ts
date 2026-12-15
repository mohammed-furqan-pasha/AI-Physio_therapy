jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body: any, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: async () => body,
    })),
  },
}));

import { GET as getPatientDocs, POST as postPatientDoc } from "@/app/api/patient/documents/route";
import { GET as getDoctorPatientDocs, POST as postDoctorPatientDoc } from "@/app/api/doctor/patients/[id]/documents/route";
import { POST as postDoctorReview } from "@/app/api/doctor/documents/[id]/reviews/route";
import { GET as getDocumentAccess } from "@/app/api/documents/[id]/access/route";
import { createClient } from "@/lib/supabase/server";
import { requirePatient, requireDoctor } from "@/lib/supabase/clinic-auth";
import { validateDoctorPatientRelationship } from "@/lib/supabase/prescription-auth";
import {
  getPatientDocuments,
  insertPatientDocument,
  insertDocumentReview,
  logDocumentAccessEvent,
  logDocumentAccessTokenIssued,
} from "@/lib/supabase/patient-documents";
import {
  validateFileBufferMagicBytes,
  uploadDocumentFile,
  createDocumentSignedUrl,
  deleteDocumentFile,
} from "@/lib/supabase/document-storage";
import { verifyDocumentReviewAccess, verifyDocumentReadAccess } from "@/lib/supabase/document-auth";

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

jest.mock("@/lib/supabase/clinic-auth", () => ({
  requirePatient: jest.fn(),
  requireDoctor: jest.fn(),
}));

jest.mock("@/lib/supabase/prescription-auth", () => ({
  validateDoctorPatientRelationship: jest.fn(),
}));

jest.mock("@/lib/supabase/patient-documents", () => ({
  getPatientDocuments: jest.fn(),
  insertPatientDocument: jest.fn(),
  insertDocumentReview: jest.fn(),
  logDocumentAccessEvent: jest.fn(),
  logDocumentAccessTokenIssued: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock("@/lib/supabase/document-storage", () => ({
  validateFileBufferMagicBytes: jest.fn(),
  sanitizeFileName: jest.fn((name: string) => (name ? name.replace(/[^a-zA-Z0-9.\-_]/g, "_") : "document")),
  generateDocumentStoragePath: jest.fn(
    (c, p, d, f) => `${c}/${p}/${d}/${f}`
  ),
  uploadDocumentFile: jest.fn(),
  createDocumentSignedUrl: jest.fn(),
  deleteDocumentFile: jest.fn(),
}));

jest.mock("@/lib/supabase/document-auth", () => ({
  verifyDocumentReviewAccess: jest.fn(),
  verifyDocumentReadAccess: jest.fn(),
}));

describe("Medical Documents API Routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (createClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: { status: "active" },
          error: null,
        }),
      }),
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: "user-default" } },
          error: null,
        }),
      },
    });
  });

  describe("GET /api/patient/documents", () => {
    it("returns 401/403 if patient is unauthorized", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: false,
        response: {
          status: 401,
          json: async () => ({ error: "Unauthorized" }),
        },
      });

      const res = await getPatientDocs();
      expect(res.status).toBe(401);
    });

    it("returns 403 if patient is unactivated or clinicId is null", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: true,
        context: {
          patientId: "patient-1",
          clinicId: null,
          isActivated: false,
        },
      });

      const res = await getPatientDocs();
      expect(res.status).toBe(403);
    });

    it("returns 200 with documents when patient is active", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: true,
        context: {
          patientId: "patient-1",
          clinicId: "clinic-1",
          isActivated: true,
        },
      });
      (getPatientDocuments as jest.Mock).mockResolvedValue({
        success: true,
        documents: [{ id: "doc-1", file_name: "test.pdf" }],
      });

      const res = await getPatientDocs();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.documents).toHaveLength(1);
    });
  });

  describe("POST /api/patient/documents", () => {
    it("rejects request if file is missing", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { patientId: "p1", clinicId: "c1", isActivated: true },
      });

      const mockFormData = {
        get: jest.fn((key: string) => {
          if (key === "category") return "clinical_note";
          return null;
        }),
      };
      const req = {
        formData: jest.fn().mockResolvedValue(mockFormData),
        headers: { get: jest.fn().mockReturnValue(null) },
      } as any;

      const res = await postPatientDoc(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain("No document file provided");
    });

    it("rejects request if magic bytes validation fails", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { patientId: "p1", clinicId: "c1", isActivated: true },
      });

      const mockFile = {
        name: "malicious.pdf",
        type: "application/pdf",
        size: 500,
        arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(10)),
      };
      const mockFormData = {
        get: jest.fn((key: string) => {
          if (key === "file") return mockFile;
          if (key === "category") return "clinical_note";
          return null;
        }),
      };
      const req = {
        formData: jest.fn().mockResolvedValue(mockFormData),
        headers: { get: jest.fn().mockReturnValue(null) },
      } as any;

      (validateFileBufferMagicBytes as jest.Mock).mockReturnValue({
        valid: false,
        error: "Spoofed file detected",
      });

      const res = await postPatientDoc(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe("Spoofed file detected");
    });

    it("successfully uploads and persists valid document", async () => {
      (requirePatient as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { patientId: "p1", clinicId: "c1", isActivated: true },
      });

      const mockFile = {
        name: "scan.pdf",
        type: "application/pdf",
        size: 1024,
        arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(10)),
      };
      const mockFormData = {
        get: jest.fn((key: string) => {
          if (key === "file") return mockFile;
          if (key === "category") return "imaging_mri_xray";
          return null;
        }),
      };
      const req = {
        formData: jest.fn().mockResolvedValue(mockFormData),
        headers: { get: jest.fn().mockReturnValue("127.0.0.1") },
      } as any;

      (validateFileBufferMagicBytes as jest.Mock).mockReturnValue({ valid: true });
      (uploadDocumentFile as jest.Mock).mockResolvedValue({ success: true });
      (insertPatientDocument as jest.Mock).mockResolvedValue({
        success: true,
        document: { id: "doc-new", file_name: "scan.pdf" },
      });

      const res = await postPatientDoc(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.document.id).toBe("doc-new");
      expect(logDocumentAccessEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: "upload" })
      );
    });
  });

  describe("GET /api/doctor/patients/[id]/documents", () => {
    it("returns 403 if doctor has no care team assignment with patient", async () => {
      (requireDoctor as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { doctorId: "doc-1", clinicId: "c1" },
      });
      (validateDoctorPatientRelationship as jest.Mock).mockResolvedValue({
        valid: false,
        error: "Patient not assigned to doctor",
        statusCode: 403,
      });

      const req = {} as any;
      const res = await getDoctorPatientDocs(req, { params: { id: "p-99" } });
      expect(res.status).toBe(403);
    });

    it("returns 200 with patient documents when doctor is assigned", async () => {
      (requireDoctor as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { doctorId: "doc-1", clinicId: "c1" },
      });
      (validateDoctorPatientRelationship as jest.Mock).mockResolvedValue({
        valid: true,
      });
      (getPatientDocuments as jest.Mock).mockResolvedValue({
        success: true,
        documents: [{ id: "doc-1", file_name: "mri.pdf" }],
      });

      const req = {} as any;
      const res = await getDoctorPatientDocs(req, { params: { id: "p-99" } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.documents).toHaveLength(1);
    });
  });

  describe("POST /api/doctor/documents/[id]/reviews", () => {
    it("rejects review if doctor lacks care-team permission on document", async () => {
      (requireDoctor as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { doctorId: "doc-1", clinicId: "c1" },
      });
      (verifyDocumentReviewAccess as jest.Mock).mockResolvedValue({
        authorized: false,
        statusCode: 403,
        error: "Forbidden",
      });

      const req = {} as any;
      const res = await postDoctorReview(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(403);
    });

    it("rejects review if clinical note is empty", async () => {
      (requireDoctor as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { doctorId: "doc-1", clinicId: "c1" },
      });
      (verifyDocumentReviewAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        clinicId: "c1",
        patientId: "p1",
        document: { id: "doc-1" },
      });

      const req = {
        json: jest.fn().mockResolvedValue({ clinical_note: "  ", review_status: "reviewed" }),
        headers: { get: jest.fn().mockReturnValue(null) },
      } as any;

      const res = await postDoctorReview(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain("cannot be empty");
    });

    it("records clinical review and updates document status", async () => {
      (requireDoctor as jest.Mock).mockResolvedValue({
        authorized: true,
        context: { doctorId: "doc-1", clinicId: "c1" },
      });
      (verifyDocumentReviewAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        clinicId: "c1",
        patientId: "p1",
        document: { id: "doc-1" },
      });

      const req = {
        json: jest.fn().mockResolvedValue({
          clinical_note: "Normal alignment noted.",
          review_status: "reviewed",
        }),
        headers: { get: jest.fn().mockReturnValue(null) },
      } as any;

      (insertDocumentReview as jest.Mock).mockResolvedValue({
        success: true,
        review: { id: "rev-1", clinical_note: "Normal alignment noted." },
      });

      const res = await postDoctorReview(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.review.id).toBe("rev-1");
      expect(json.documentStatus).toBe("reviewed");
    });
  });

  describe("GET /api/documents/[id]/access", () => {
    it("returns 401 if caller is unauthenticated", async () => {
      (createClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: new Error("No session") }),
        },
      });

      const req = { headers: { get: jest.fn().mockReturnValue(null) } } as any;
      const res = await getDocumentAccess(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(401);
    });

    it("returns 403 if caller is unauthorized to read document", async () => {
      (createClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: "user-x" } }, error: null }),
        },
      });
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: false,
        statusCode: 403,
        error: "Forbidden",
      });

      const req = { headers: { get: jest.fn().mockReturnValue(null) } } as any;
      const res = await getDocumentAccess(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(403);
    });

    it("returns 200 with signed URL and logs view event if authorized", async () => {
      (createClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: "p1" } }, error: null }),
        },
      });
      (verifyDocumentReadAccess as jest.Mock).mockResolvedValue({
        authorized: true,
        document: {
          id: "doc-1",
          file_name: "test.pdf",
          mime_type: "application/pdf",
          storage_path: "c1/p1/doc-1/test.pdf",
        },
      });
      (createDocumentSignedUrl as jest.Mock).mockResolvedValue({
        signedUrl: "https://storage.supabase.co/signed?token=xyz",
      });

      const req = {
        headers: { get: jest.fn().mockReturnValue("192.168.1.1") },
      } as any;
      const res = await getDocumentAccess(req, { params: { id: "doc-1" } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.signedUrl).toBe("https://storage.supabase.co/signed?token=xyz");
      expect(json.expiresIn).toBe(60);
      expect(logDocumentAccessTokenIssued).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: "view_token_issued" })
      );
    });
  });
});

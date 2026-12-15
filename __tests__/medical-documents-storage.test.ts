import {
  validateFileBufferMagicBytes,
  sanitizeFileName,
  generateDocumentStoragePath,
  uploadDocumentFile,
  createDocumentSignedUrl,
  deleteDocumentFile,
  MEDICAL_RECORDS_BUCKET,
} from "@/lib/supabase/document-storage";
import { MAX_DOCUMENT_FILE_SIZE_BYTES } from "@/types/patient-document";

describe("Medical Documents Storage & Security Validation", () => {
  describe("validateFileBufferMagicBytes", () => {
    it("should accept valid PDF header with application/pdf MIME type", () => {
      const pdfBuffer = Buffer.from("%PDF-1.7\nSample content");
      const result = validateFileBufferMagicBytes(pdfBuffer, "application/pdf");
      expect(result.valid).toBe(true);
      expect(result.detectedMimeType).toBe("application/pdf");
    });

    it("should reject PDF file if declared MIME type is spoofed", () => {
      const pdfBuffer = Buffer.from("%PDF-1.4\nTest document");
      const result = validateFileBufferMagicBytes(pdfBuffer, "image/png");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("does not match detected PDF file signature");
    });

    it("should accept valid JPEG header with image/jpeg MIME type", () => {
      const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      const result = validateFileBufferMagicBytes(jpegBuffer, "image/jpeg");
      expect(result.valid).toBe(true);
      expect(result.detectedMimeType).toBe("image/jpeg");
    });

    it("should reject JPEG buffer if declared MIME type is spoofed as PDF", () => {
      const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
      const result = validateFileBufferMagicBytes(jpegBuffer, "application/pdf");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("does not match detected JPEG file signature");
    });

    it("should accept valid PNG header with image/png MIME type", () => {
      const pngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ]);
      const result = validateFileBufferMagicBytes(pngBuffer, "image/png");
      expect(result.valid).toBe(true);
      expect(result.detectedMimeType).toBe("image/png");
    });

    it("should reject buffer with random executable/text bytes", () => {
      const exeBuffer = Buffer.from("MZ\x90\x00\x03\x00\x00\x00");
      const result = validateFileBufferMagicBytes(exeBuffer, "application/pdf");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("does not match any authorized medical document signature");
    });

    it("should reject empty buffer", () => {
      const emptyBuffer = Buffer.alloc(0);
      const result = validateFileBufferMagicBytes(emptyBuffer, "application/pdf");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("empty");
    });

    it("should reject buffer exceeding 10MB maximum limit", () => {
      // Mock an oversized buffer without allocating 11MB RAM
      const oversizedBuffer = {
        length: MAX_DOCUMENT_FILE_SIZE_BYTES + 1024,
      } as unknown as Buffer;

      const result = validateFileBufferMagicBytes(oversizedBuffer, "application/pdf");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("exceeds maximum allowed size of 10MB");
    });

    it("should reject unauthorized MIME types like application/zip or text/plain", () => {
      const buffer = Buffer.from("PK\x03\x04ziparchive");
      const result = validateFileBufferMagicBytes(buffer, "application/zip");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Unsupported MIME type");
    });
  });

  describe("sanitizeFileName", () => {
    it("should strip directory traversal characters", () => {
      expect(sanitizeFileName("../../../etc/passwd.pdf")).toBe("passwd.pdf");
      expect(sanitizeFileName("..\\..\\windows\\system32\\calc.png")).toBe("calc.png");
    });

    it("should sanitize spaces and special symbols into safe characters", () => {
      expect(sanitizeFileName("mri scan #1 (final)!.pdf")).toBe("mri_scan__1__final__.pdf");
    });

    it("should strip null bytes", () => {
      expect(sanitizeFileName("malicious\0file.pdf")).toBe("maliciousfile.pdf");
    });

    it("should fallback to 'document' for empty or dangerous filenames", () => {
      expect(sanitizeFileName("")).toBe("document");
      expect(sanitizeFileName("..")).toBe("document");
      expect(sanitizeFileName(".")).toBe("document");
    });
  });

  describe("generateDocumentStoragePath", () => {
    it("should format server-side private path: clinic/patient/document/filename", () => {
      const path = generateDocumentStoragePath(
        "clinic-123",
        "patient-456",
        "doc-789",
        "lumbar-mri.pdf"
      );
      expect(path).toBe("clinic-123/patient-456/doc-789/lumbar-mri.pdf");
    });

    it("should prevent path-traversal injection into storage paths", () => {
      const path = generateDocumentStoragePath(
        "clinic-123",
        "patient-456",
        "doc-789",
        "../../escape.pdf"
      );
      expect(path).toBe("clinic-123/patient-456/doc-789/escape.pdf");
      expect(path.includes("..")).toBe(false);
    });
  });

  describe("Supabase Storage Operations", () => {
    it("uploadDocumentFile should call supabase storage with private bucket", async () => {
      const mockUpload = jest.fn().mockResolvedValue({ error: null });
      const mockSupabase = {
        storage: {
          from: jest.fn().mockReturnValue({ upload: mockUpload }),
        },
      } as any;

      const buffer = Buffer.from("%PDF-1.4");
      const res = await uploadDocumentFile(
        mockSupabase,
        "clinic-1/patient-1/doc-1/test.pdf",
        buffer,
        "application/pdf"
      );

      expect(mockSupabase.storage.from).toHaveBeenCalledWith(MEDICAL_RECORDS_BUCKET);
      expect(mockUpload).toHaveBeenCalledWith(
        "clinic-1/patient-1/doc-1/test.pdf",
        buffer,
        { contentType: "application/pdf", upsert: false }
      );
      expect(res.success).toBe(true);
    });

    it("createDocumentSignedUrl should generate short-lived signed URL", async () => {
      const mockCreateSignedUrl = jest
        .fn()
        .mockResolvedValue({ data: { signedUrl: "https://storage.supabase.co/signed?token=abc" }, error: null });
      const mockSupabase = {
        storage: {
          from: jest.fn().mockReturnValue({ createSignedUrl: mockCreateSignedUrl }),
        },
      } as any;

      const res = await createDocumentSignedUrl(
        mockSupabase,
        "clinic-1/patient-1/doc-1/test.pdf",
        60
      );

      expect(mockSupabase.storage.from).toHaveBeenCalledWith(MEDICAL_RECORDS_BUCKET);
      expect(mockCreateSignedUrl).toHaveBeenCalledWith(
        "clinic-1/patient-1/doc-1/test.pdf",
        60
      );
      expect(res.signedUrl).toBe("https://storage.supabase.co/signed?token=abc");
    });

    it("deleteDocumentFile should remove file from bucket on rollback", async () => {
      const mockRemove = jest.fn().mockResolvedValue({ error: null });
      const mockSupabase = {
        storage: {
          from: jest.fn().mockReturnValue({ remove: mockRemove }),
        },
      } as any;

      const res = await deleteDocumentFile(
        mockSupabase,
        "clinic-1/patient-1/doc-1/test.pdf"
      );

      expect(mockSupabase.storage.from).toHaveBeenCalledWith(MEDICAL_RECORDS_BUCKET);
      expect(mockRemove).toHaveBeenCalledWith(["clinic-1/patient-1/doc-1/test.pdf"]);
      expect(res.success).toBe(true);
    });
  });
});

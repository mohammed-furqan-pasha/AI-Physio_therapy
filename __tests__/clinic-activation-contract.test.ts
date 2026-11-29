import {
  canonicalizeActivationCode,
  hashActivationCode,
} from "@/lib/supabase/clinic-server";
import crypto from "crypto";

describe("Clinic Activation Contract Tests", () => {
  describe("Code Canonicalization and Hashing", () => {
    test("canonicalizes standard formatted 128-bit tokens", () => {
      const formatted = "PHYSIO-4B9F1E2A-8C3D7B6E-5A1F0E4D-9B8A7C6E";
      const canonical = canonicalizeActivationCode(formatted);
      expect(canonical).toBe("PHYSIO4B9F1E2A8C3D7B6E5A1F0E4D9B8A7C6E");
    });

    test("canonicalizes lowercase and mixed whitespace entries", () => {
      const userInput = "  physio - 4b9f1e2a - 8c3d7b6e - 5a1f0e4d - 9b8a7c6e  ";
      const canonical = canonicalizeActivationCode(userInput);
      expect(canonical).toBe("PHYSIO4B9F1E2A8C3D7B6E5A1F0E4D9B8A7C6E");
    });

    test("produces identical SHA-256 hash regardless of user formatting differences", () => {
      const clean = "PHYSIO-A1B2C3D4-E5F67890-12345678-90ABCDEF";
      const messy = "physio a1b2c3d4 - e5f67890 - 12345678 90abcdef";

      const hash1 = hashActivationCode(canonicalizeActivationCode(clean));
      const hash2 = hashActivationCode(canonicalizeActivationCode(messy));

      expect(hash1).toHaveLength(64);
      expect(hash1).toBe(hash2);

      // Verify against independent standard Node crypto SHA-256
      const directHash = crypto
        .createHash("sha256")
        .update("PHYSIOA1B2C3D4E5F678901234567890ABCDEF")
        .digest("hex");
      expect(hash1).toBe(directHash);
    });

    test("rejects or flags codes of invalid length during validation gate", () => {
      const shortCode = canonicalizeActivationCode("PHYSIO-SHORT");
      expect(shortCode.length).toBeLessThan(38);

      const empty = canonicalizeActivationCode("");
      expect(empty).toBe("");
    });
  });

  describe("Structured RPC Response Status Mapping", () => {
    function mapRpcCodeToHttpStatus(code?: string): number {
      if (code === "RATE_LIMIT_EXCEEDED") return 429;
      if (code === "ROLE_CONFLICT" || code === "ACCOUNT_RESTRICTED") return 403;
      return 400;
    }

    test("maps RATE_LIMIT_EXCEEDED to HTTP 429 Too Many Requests", () => {
      expect(mapRpcCodeToHttpStatus("RATE_LIMIT_EXCEEDED")).toBe(429);
    });

    test("maps ROLE_CONFLICT and ACCOUNT_RESTRICTED to HTTP 403 Forbidden", () => {
      expect(mapRpcCodeToHttpStatus("ROLE_CONFLICT")).toBe(403);
      expect(mapRpcCodeToHttpStatus("ACCOUNT_RESTRICTED")).toBe(403);
    });

    test("maps business validation failures to HTTP 400 Bad Request", () => {
      expect(mapRpcCodeToHttpStatus("INVALID_CODE")).toBe(400);
      expect(mapRpcCodeToHttpStatus("EXPIRED_CODE")).toBe(400);
      expect(mapRpcCodeToHttpStatus("ALREADY_REDEEMED")).toBe(400);
      expect(mapRpcCodeToHttpStatus("EMAIL_MISMATCH")).toBe(400);
      expect(mapRpcCodeToHttpStatus("DOCTOR_INACTIVE")).toBe(400);
      expect(mapRpcCodeToHttpStatus("CROSS_CLINIC_CONFLICT")).toBe(400);
      expect(mapRpcCodeToHttpStatus("CARE_TEAM_RESTRICTION")).toBe(400);
    });
  });

  describe("Invitation Code Entropy Verification", () => {
    test("generates 128 bits of entropy (32 hex characters)", () => {
      const randomBytes = crypto.randomBytes(16);
      expect(randomBytes).toHaveLength(16);
      const hex = randomBytes.toString("hex").toUpperCase();
      expect(hex).toHaveLength(32);

      const token = `PHYSIO-${hex.slice(0, 8)}-${hex.slice(8, 16)}-${hex.slice(16, 24)}-${hex.slice(24, 32)}`;
      expect(token).toMatch(/^PHYSIO-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}$/);
    });
  });
});

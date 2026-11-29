import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { canonicalizeActivationCode, hashActivationCode } from "@/lib/supabase/clinic-server";
import crypto from "crypto";

export const dynamic = "force-dynamic";

interface InviteRequestBody {
  patientEmail?: string;
  patientName?: string;
  expiresInHours?: number;
}

export async function POST(request: NextRequest) {
  const supabase = createClient();
  const authCheck = await requireDoctor(supabase);

  if (!authCheck.authorized) {
    return authCheck.response;
  }

  const { clinicId, doctorId } = authCheck.context;

  let body: InviteRequestBody = {};
  try {
    body = await request.json();
  } catch {
    // Body is optional
  }

  const patientEmail = body.patientEmail?.trim().toLowerCase() || null;
  const hours =
    typeof body.expiresInHours === "number" && body.expiresInHours > 0
      ? Math.min(body.expiresInHours, 720) // max 30 days
      : 72; // default 72 hours

  const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();

  // Generate 128 bits (16 bytes) of cryptographically secure random entropy
  const randomBytes = crypto.randomBytes(16);
  const hex = randomBytes.toString("hex").toUpperCase(); // 32 hex characters

  // User-facing formatted token: PHYSIO-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
  const plaintextCode = `PHYSIO-${hex.slice(0, 8)}-${hex.slice(8, 16)}-${hex.slice(16, 24)}-${hex.slice(24, 32)}`;

  // Canonicalize before hashing so hyphenation differences during patient entry don't break validation
  const canonical = canonicalizeActivationCode(plaintextCode);
  const codeHash = hashActivationCode(canonical);

  try {
    const { error: insertError } = await supabase
      .from("clinic_activation_codes")
      .insert({
        code_hash: codeHash,
        clinic_id: clinicId,
        doctor_id: doctorId,
        patient_email: patientEmail,
        expires_at: expiresAt,
      });

    if (insertError) {
      if (
        insertError.code === "42P01" ||
        insertError.message?.includes("does not exist")
      ) {
        return NextResponse.json(
          {
            error:
              "Clinic database setup is pending. Please execute the Milestone 1 SQL migration in your Supabase SQL editor.",
          },
          { status: 503 }
        );
      }
      console.error("Failed to insert activation code:", insertError.code);
      return NextResponse.json(
        { error: "Failed to generate activation code" },
        { status: 500 }
      );
    }

    // Return the plaintext code ONLY in this single immediate response.
    // Plaintext is NEVER stored in database, and NEVER logged.
    return NextResponse.json(
      {
        code: plaintextCode,
        expiresAt,
        patientEmail,
        message:
          "Activation code generated successfully (128-bit entropy). Share this single-use code with your patient.",
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Exception generating activation code:", err instanceof Error ? err.name : "UnknownError");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

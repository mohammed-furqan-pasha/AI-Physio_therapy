import { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export interface AuthenticatedDoctorContext {
  user: User;
  clinicId: string;
  doctorId: string;
}

export interface AuthenticatedPatientContext {
  user: User;
  clinicId: string | null;
  clinicName?: string | null;
  patientId: string;
  isActivated: boolean;
}

/**
 * Validates that the request comes from an authenticated clinician with an
 * active doctor membership in public.clinic_memberships.
 * Never trusts client-supplied role parameters or cookies.
 */
export async function requireDoctor(
  supabase: SupabaseClient
): Promise<
  | { authorized: true; context: AuthenticatedDoctorContext }
  | { authorized: false; response: NextResponse }
> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const { data: membership, error: memberError } = await supabase
    .from("clinic_memberships")
    .select("clinic_id, role, status")
    .eq("user_id", user.id)
    .eq("role", "doctor")
    .eq("status", "active")
    .maybeSingle();

  if (memberError) {
    if (
      memberError.code === "42P01" ||
      memberError.message?.includes("does not exist")
    ) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            error:
              "Clinic database setup is pending. Please review and apply the Milestone 1 migration in Supabase SQL editor.",
          },
          { status: 503 }
        ),
      };
    }
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Failed to verify clinic membership" },
        { status: 500 }
      ),
    };
  }

  if (!membership) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden: Active clinician membership required" },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true,
    context: {
      user,
      clinicId: membership.clinic_id,
      doctorId: user.id,
    },
  };
}

/**
 * Validates that the request comes from an authenticated patient.
 * Rejects doctors attempting to call patient activation endpoints.
 */
export async function requirePatient(
  supabase: SupabaseClient
): Promise<
  | { authorized: true; context: AuthenticatedPatientContext }
  | { authorized: false; response: NextResponse }
> {
  const tAuthStart = performance.now();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  const authMs = performance.now() - tAuthStart;

  if (process.env.NODE_ENV === "development") {
    console.log(`[perf] patient_plan.auth_ms: ${authMs.toFixed(1)}ms`);
  }

  if (authError || !user) {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const tMemberStart = performance.now();
  const { data: membership } = await supabase
    .from("clinic_memberships")
    .select("clinic_id, role, status, clinics(name)")
    .eq("user_id", user.id)
    .maybeSingle();
  const memberMs = performance.now() - tMemberStart;

  if (process.env.NODE_ENV === "development") {
    console.log(`[perf] patient_plan.membership_ms: ${memberMs.toFixed(1)}ms`);
  }

  // Clinicians cannot act as patients
  if (membership?.role === "doctor" && membership.status === "active") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden: Clinicians cannot redeem patient activation codes" },
        { status: 403 }
      ),
    };
  }

  const clinicData = Array.isArray((membership as any)?.clinics)
    ? (membership as any).clinics[0]
    : (membership as any)?.clinics;

  return {
    authorized: true,
    context: {
      user,
      clinicId: membership?.clinic_id ?? null,
      clinicName: clinicData?.name ?? null,
      patientId: user.id,
      isActivated: membership?.role === "patient" && membership?.status === "active",
    },
  };
}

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

  const { data: membership } = await supabase
    .from("clinic_memberships")
    .select("clinic_id, role, status")
    .eq("user_id", user.id)
    .maybeSingle();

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

  return {
    authorized: true,
    context: {
      user,
      clinicId: membership?.clinic_id ?? null,
      patientId: user.id,
      isActivated: membership?.role === "patient" && membership?.status === "active",
    },
  };
}

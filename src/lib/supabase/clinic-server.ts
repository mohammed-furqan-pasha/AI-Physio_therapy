import { SupabaseClient } from "@supabase/supabase-js";
import { UserClinicContext, DoctorPatientSummary } from "@/types/clinic";
import crypto from "crypto";

/**
 * Normalizes an activation code to a canonical alphanumeric string
 * (removes hyphens, spaces, and uppercases) before cryptographic hashing.
 */
export function canonicalizeActivationCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Computes the SHA-256 hex digest of a canonical activation code.
 */
export function hashActivationCode(canonicalCode: string): string {
  return crypto.createHash("sha256").update(canonicalCode).digest("hex");
}

/**
 * Server-side helper to determine clinic tenancy and authenticated role.
 * Queries public.clinic_memberships and public.clinics.
 * Never trusts client-supplied role identifiers.
 *
 * If the database tables have not been created yet (migration pending),
 * catches the database error gracefully and flags migrationPending: true.
 */
export async function getUserClinicContext(
  supabase: SupabaseClient,
  userId: string
): Promise<UserClinicContext> {
  try {
    const { data: membership, error } = await supabase
      .from("clinic_memberships")
      .select("id, role, status, clinic_id, clinics(id, name)")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      // Table doesn't exist yet (migration pending in live DB)
      if (
        error.code === "42P01" ||
        error.message?.includes("does not exist") ||
        error.message?.includes("relation")
      ) {
        return {
          role: "patient",
          clinic: null,
          isActivated: false,
          migrationPending: true,
        };
      }
      console.warn("Error querying clinic_memberships:", error.code);
      return {
        role: "patient",
        clinic: null,
        isActivated: false,
      };
    }

    if (!membership) {
      // Authenticated user exists but has no clinic membership yet (unactivated patient)
      return {
        role: "patient",
        clinic: null,
        isActivated: false,
        membershipStatus: null,
      };
    }

    const clinicData = Array.isArray(membership.clinics)
      ? membership.clinics[0]
      : membership.clinics;

    const clinic = clinicData
      ? { id: clinicData.id, name: clinicData.name }
      : null;

    const isActive = membership.status === "active";

    return {
      role: membership.role as "doctor" | "patient",
      clinic,
      isActivated: isActive,
      membershipStatus: membership.status,
    };
  } catch (err) {
    console.error("Exception in getUserClinicContext:", err instanceof Error ? err.name : "UnknownError");
    return {
      role: "patient",
      clinic: null,
      isActivated: false,
      migrationPending: true,
    };
  }
}

/**
 * Retrieves the doctor's assigned patients directory.
 * Scoped strictly to the authenticated doctor's care team in public.patient_care_teams.
 * Never returns patients outside the doctor's assigned active roster.
 */
export async function getDoctorAssignedPatients(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string
): Promise<DoctorPatientSummary[]> {
  try {
    const { data: careTeams, error } = await supabase
      .from("patient_care_teams")
      .select("patient_id, status, assigned_at")
      .eq("doctor_id", doctorId)
      .eq("clinic_id", clinicId)
      .eq("status", "active")
      .order("assigned_at", { ascending: false });

    if (error || !careTeams || careTeams.length === 0) {
      return [];
    }

    // For each patient on the active care team, fetch session summary and profile
    const summaries: DoctorPatientSummary[] = [];

    for (const team of careTeams) {
      const patientId = team.patient_id;

      // Query sessions count and latest session (scoped by patient_id under doctor RLS policy)
      const { data: sessions } = await supabase
        .from("sessions")
        .select("completed_at")
        .eq("user_id", patientId)
        .order("completed_at", { ascending: false })
        .limit(1);

      // Query profile info (e.g. guardian / metadata if present)
      const { data: profile } = await supabase
        .from("profiles")
        .select("guardian_name")
        .eq("user_id", patientId)
        .maybeSingle();

      summaries.push({
        patientId,
        patientEmail: `patient-${patientId.slice(0, 8)}@clinic.local`,
        fullName: profile?.guardian_name
          ? `Patient (${profile.guardian_name})`
          : `Patient #${patientId.slice(0, 8)}`,
        assignedAt: team.assigned_at,
        status: team.status as "active" | "discharged" | "inactive",
        totalSessions: sessions ? sessions.length : 0,
        lastSessionDate: sessions && sessions[0] ? sessions[0].completed_at : null,
      });
    }

    return summaries;
  } catch (err) {
    console.error("Exception fetching assigned patients:", err instanceof Error ? err.name : "UnknownError");
    return [];
  }
}

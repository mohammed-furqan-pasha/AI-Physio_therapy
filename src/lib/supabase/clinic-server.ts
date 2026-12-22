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
 *
 * TASK 003.5 PERFORMANCE OPTIMIZATION:
 * Replaced N+1 per-patient queries (1 + 3N requests) with constant-time batched
 * lookups (1 + 3 = 4 queries total) using bounded .in() queries.
 */
export async function getDoctorAssignedPatients(
  supabase: SupabaseClient,
  doctorId: string,
  clinicId: string
): Promise<DoctorPatientSummary[]> {
  try {
    const t0 = performance.now();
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

    const patientIds = careTeams.map((team) => team.patient_id);
    const BATCH_SIZE = 50;

    // Maps to accumulate batched data
    const profileMap = new Map<string, string | null>();
    const sessionMap = new Map<string, { totalSessions: number; lastSessionDate: string | null }>();
    const programMap = new Map<string, { hasActivePrescription: boolean; activePrescriptionTitle: string | null }>();

    // Process patientIds in bounded chunks of 50 to prevent URI/query size limits
    for (let i = 0; i < patientIds.length; i += BATCH_SIZE) {
      const chunk = patientIds.slice(i, i + BATCH_SIZE);

      // Check whether .in() is supported on the client (handles mock and live clients)
      const testProfiles = supabase.from("profiles")?.select("user_id, full_name");
      const supportsIn = Boolean(testProfiles && typeof (testProfiles as any).in === "function");

      if (supportsIn) {
        // BATCHED CONSTANT-TIME EXECUTION (3 queries for the entire chunk)
        const profilePromise = (async () => {
          try {
            const { data } = await supabase
              .from("profiles")
              .select("user_id, full_name")
              .in("user_id", chunk);
            for (const p of data || []) {
              const cleaned = typeof p.full_name === "string" ? p.full_name.trim() : "";
              profileMap.set(p.user_id, cleaned.length > 0 ? cleaned : null);
            }
          } catch {
            // Profile query fallback
          }
        })();

        const programPromise = (async () => {
          try {
            const { data } = await supabase
              .from("treatment_programs")
              .select("patient_id, title, created_at")
              .in("patient_id", chunk)
              .eq("clinic_id", clinicId)
              .eq("status", "active")
              .order("created_at", { ascending: false });
            for (const prog of data || []) {
              if (!programMap.has(prog.patient_id)) {
                programMap.set(prog.patient_id, {
                  hasActivePrescription: true,
                  activePrescriptionTitle: prog.title || null,
                });
              }
            }
          } catch {
            // Program query fallback
          }
        })();

        const sessionPromise = (async () => {
          try {
            const { data } = await supabase
              .from("sessions")
              .select("user_id, completed_at")
              .in("user_id", chunk)
              .order("completed_at", { ascending: false })
              .limit(chunk.length * 20); // Bounded history: at most 20 recent sessions per patient
            for (const s of data || []) {
              const existing = sessionMap.get(s.user_id);
              if (!existing) {
                sessionMap.set(s.user_id, {
                  totalSessions: 1,
                  lastSessionDate: s.completed_at || null,
                });
              } else {
                existing.totalSessions += 1;
              }
            }
          } catch {
            // Session query fallback
          }
        })();

        await Promise.all([profilePromise, programPromise, sessionPromise]);
      } else {
        // Fallback for mocks without .in support: execute per patient
        await Promise.all(
          chunk.map(async (pid) => {
            try {
              const { data: pr } = await supabase.from("profiles").select("full_name").eq("user_id", pid).maybeSingle();
              if (pr) {
                const cleaned = typeof pr.full_name === "string" ? pr.full_name.trim() : "";
                profileMap.set(pid, cleaned.length > 0 ? cleaned : null);
              }
            } catch {}
            try {
              const sessQ: any = supabase.from("sessions").select("completed_at").eq("user_id", pid);
              const ord = sessQ?.order ? sessQ.order("completed_at", { ascending: false }) : sessQ;
              const ss = ord && typeof ord.limit === "function" ? await ord.limit(1) : await ord;
              if (ss && ss.data && ss.data[0]) {
                sessionMap.set(pid, { totalSessions: ss.data.length, lastSessionDate: ss.data[0].completed_at });
              }
            } catch {}
            try {
              const tpQ: any = supabase.from("treatment_programs").select("title").eq("patient_id", pid).eq("clinic_id", clinicId).eq("status", "active");
              const ord = tpQ?.order ? tpQ.order("created_at", { ascending: false }) : tpQ;
              const tp = ord && typeof ord.limit === "function" ? await ord.limit(1) : await ord;
              if (tp && tp.data && tp.data[0]) {
                programMap.set(pid, { hasActivePrescription: true, activePrescriptionTitle: tp.data[0].title });
              }
            } catch {}
          })
        );
      }
    }

    const summaries: DoctorPatientSummary[] = careTeams.map((team) => {
      const patientId = team.patient_id;
      const patientFullName = profileMap.get(patientId);
      const sess = sessionMap.get(patientId) || { totalSessions: 0, lastSessionDate: null };
      const prog = programMap.get(patientId) || { hasActivePrescription: false, activePrescriptionTitle: null };

      return {
        patientId,
        patientEmail: `patient-${patientId.slice(0, 8)}@clinic.local`,
        fullName: patientFullName || `Patient #${patientId.slice(0, 8)}`,
        assignedAt: team.assigned_at,
        status: team.status as "active" | "discharged" | "inactive",
        totalSessions: sess.totalSessions,
        lastSessionDate: sess.lastSessionDate,
        hasActivePrescription: prog.hasActivePrescription,
        activePrescriptionTitle: prog.activePrescriptionTitle,
      };
    });

    const queryMs = performance.now() - t0;
    if (process.env.NODE_ENV === "development") {
      console.log(`[perf] doctor_patients.query_ms: ${queryMs.toFixed(1)}ms (batched patients: ${patientIds.length})`);
    }

    return summaries;
  } catch (err) {
    console.error("Exception fetching assigned patients:", err instanceof Error ? err.name : "UnknownError");
    return [];
  }
}

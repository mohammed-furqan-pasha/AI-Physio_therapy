import { createClient } from "@/lib/supabase/client";
import { ProfileStats } from "@/types/gamification";

interface ProfileRow {
  xp_total: number;
  current_streak: number;
  longest_streak: number;
  last_session_date: string | null;
  level: number;
  full_name?: string | null;
  age?: number | null;
  guardian_name?: string | null;
  guardian_relation?: string | null;
  guardian_phone?: string | null;
  guardian_email?: string | null;
}

export function validatePatientFullName(rawName: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  if (typeof rawName !== "string") {
    return { valid: false, error: "Full name is required." };
  }
  const normalized = rawName.trim().replace(/\s+/g, " ");
  if (normalized.length === 0) {
    return { valid: false, error: "Full name is required." };
  }
  if (normalized.length < 2 || normalized.length > 100) {
    return {
      valid: false,
      error: "Full name must be between 2 and 100 characters.",
    };
  }
  if (!/^[\p{L}\p{M}\s.'-]+$/u.test(normalized)) {
    return {
      valid: false,
      error: "Full name may only contain letters, spaces, periods, hyphens, and apostrophes.",
    };
  }
  return { valid: true, normalized };
}

export interface ProfileFetchResult {
  profile: ProfileStats | null;
  error?: string | null;
  errorCode?: string | null;
  diagnostic?: {
    authUserId?: string | null;
    hasSession?: boolean;
    operationFailed?: string;
  };
}

export function defaultInitialProfileStats(): ProfileStats {
  return {
    xpTotal: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastSessionDate: null,
    level: 1,
    fullName: null,
    age: null,
    guardianName: null,
    guardianRelation: null,
    guardianPhone: null,
    guardianEmail: null,
  };
}

function rowToProfileStats(row: ProfileRow): ProfileStats {
  return {
    xpTotal: row.xp_total ?? 0,
    currentStreak: row.current_streak ?? 0,
    longestStreak: row.longest_streak ?? 0,
    lastSessionDate: row.last_session_date ?? null,
    level: row.level ?? 1,
    fullName: row.full_name ?? null,
    age: row.age ?? null,
    guardianName: row.guardian_name ?? null,
    guardianRelation: row.guardian_relation ?? null,
    guardianPhone: row.guardian_phone ?? null,
    guardianEmail: row.guardian_email ?? null,
  };
}

/**
 * Detailed profile fetcher that returns diagnostic error details if any operation fails.
 * Resilient to auth session timing differences and nullable/optional columns.
 */
export async function fetchProfileDetails(): Promise<ProfileFetchResult> {
  const supabase = createClient();

  // 1. Resolve authenticated user via getUser() with getSession() fallback
  let user: { id: string; email?: string } | null = null;
  try {
    const { data: userData } = await supabase.auth.getUser();
    if (userData?.user) {
      user = userData.user;
    } else {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user) {
        user = sessionData.session.user;
      }
    }
  } catch {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      user = sessionData?.session?.user ?? null;
    } catch {
      user = null;
    }
  }

  if (!user) {
    return {
      profile: null,
      error: "Authentication session not found in browser. Please sign in again.",
      errorCode: "AUTH_SESSION_MISSING",
      diagnostic: {
        authUserId: null,
        hasSession: false,
        operationFailed: "auth.getUser/getSession",
      },
    };
  }

  // 2. Query public.profiles by authenticated user_id
  let existingData: ProfileRow | null = null;
  let queryError: { code?: string; message?: string } | null = null;

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "xp_total, current_streak, longest_streak, last_session_date, level, full_name, age, guardian_name, guardian_relation, guardian_phone, guardian_email"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      queryError = error;
      // Fallback query with core columns in case optional guardian columns triggered an error
      const { data: coreData, error: coreError } = await supabase
        .from("profiles")
        .select("xp_total, current_streak, longest_streak, last_session_date, level")
        .eq("user_id", user.id)
        .maybeSingle();

      if (coreData) {
        existingData = coreData as ProfileRow;
        queryError = null;
      } else if (coreError) {
        queryError = coreError;
      }
    } else if (data) {
      existingData = data as ProfileRow;
    }
  } catch (err) {
    queryError = {
      message: err instanceof Error ? err.message : "Unknown query error",
      code: "QUERY_EXCEPTION",
    };
  }

  // If a database error occurred and we could not retrieve existing data
  if (queryError) {
    return {
      profile: null,
      error: `Database query failed: ${queryError.message ?? "Unknown database error"}`,
      errorCode: queryError.code ?? "QUERY_ERROR",
      diagnostic: {
        authUserId: user.id,
        hasSession: true,
        operationFailed: "profiles.select",
      },
    };
  }

  // 3. Existing profile record found: preserve and return immediately
  if (existingData) {
    return {
      profile: rowToProfileStats(existingData),
    };
  }

  // 4. No profile row exists yet. Check if caller is a clinician.
  // Clinician-only accounts (role === 'doctor') do not get patient gamification profiles.
  try {
    const { data: membership } = await supabase
      .from("clinic_memberships")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (membership?.role === "doctor") {
      return {
        profile: null,
        error: "Clinician accounts do not have patient gamification profiles.",
        errorCode: "CLINICIAN_ACCOUNT",
        diagnostic: {
          authUserId: user.id,
          hasSession: true,
          operationFailed: "clinician_guard",
        },
      };
    }
  } catch {
    // If clinic_memberships check encounters an error, proceed to initialize patient profile
  }

  // 5. Patient profile initialization: Idempotently insert default zero-state profile
  try {
    const { data: created, error: insertError } = await supabase
      .from("profiles")
      .insert({
        user_id: user.id,
        xp_total: 0,
        current_streak: 0,
        longest_streak: 0,
        level: 1,
      })
      .select("xp_total, current_streak, longest_streak, last_session_date, level")
      .maybeSingle();

    if (insertError) {
      // Concurrent insert collision (23505 unique constraint): re-fetch existing record
      if (insertError.code === "23505") {
        const { data: retryData, error: retryError } = await supabase
          .from("profiles")
          .select("xp_total, current_streak, longest_streak, last_session_date, level")
          .eq("user_id", user.id)
          .maybeSingle();

        if (retryData) {
          return {
            profile: rowToProfileStats(retryData as ProfileRow),
          };
        }

        return {
          profile: null,
          error: `Concurrent profile resolution failed: ${retryError?.message ?? "Could not read profile"}`,
          errorCode: retryError?.code ?? "RETRY_ERROR",
          diagnostic: {
            authUserId: user.id,
            hasSession: true,
            operationFailed: "profiles.retrySelect",
          },
        };
      }

      // Do NOT fake a successful database write; report the genuine failure
      return {
        profile: null,
        error: `Failed to initialize profile row: ${insertError.message}`,
        errorCode: insertError.code ?? "INSERT_ERROR",
        diagnostic: {
          authUserId: user.id,
          hasSession: true,
          operationFailed: "profiles.insert",
        },
      };
    }

    if (created) {
      return {
        profile: rowToProfileStats(created as ProfileRow),
      };
    }
  } catch (err) {
    return {
      profile: null,
      error: `Unexpected error during profile initialization: ${err instanceof Error ? err.message : "Unknown error"}`,
      errorCode: "INIT_EXCEPTION",
      diagnostic: {
        authUserId: user.id,
        hasSession: true,
        operationFailed: "profiles.insert_exception",
      },
    };
  }

  return {
    profile: null,
    error: "Profile could not be initialized or retrieved.",
    errorCode: "PROFILE_UNRESOLVED",
    diagnostic: {
      authUserId: user.id,
      hasSession: true,
      operationFailed: "unresolved",
    },
  };
}

/**
 * Standard fetchProfile returning ProfileStats | null for backward compatibility.
 */
export async function fetchProfile(): Promise<ProfileStats | null> {
  const result = await fetchProfileDetails();
  return result.profile;
}

/**
 * Updates the authenticated patient's own full_name in public.profiles.
 * Uses auth.uid() from the active Supabase session and preserves all existing stats.
 */
export async function updateOwnPatientFullName(rawName: string): Promise<{
  success: boolean;
  fullName?: string;
  error?: string;
}> {
  const validation = validatePatientFullName(rawName);
  if (!validation.valid || !validation.normalized) {
    return { success: false, error: validation.error || "Invalid full name." };
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Authentication required to update profile name." };
  }

  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update({ full_name: validation.normalized })
    .eq("user_id", user.id)
    .select("full_name")
    .maybeSingle();

  if (updateError) {
    return {
      success: false,
      error: updateError.message || "Failed to update full name.",
    };
  }

  if (!updated) {
    const { error: insertError } = await supabase.from("profiles").insert({
      user_id: user.id,
      full_name: validation.normalized,
      xp_total: 0,
      current_streak: 0,
      longest_streak: 0,
      level: 1,
    });

    if (insertError) {
      return {
        success: false,
        error: insertError.message || "Failed to save full name.",
      };
    }
  }

  return { success: true, fullName: validation.normalized };
}

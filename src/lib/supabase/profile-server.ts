import { SupabaseClient } from "@supabase/supabase-js";
import { ProfileStats } from "@/types/gamification";

interface ProfileRow {
  xp_total: number;
  current_streak: number;
  longest_streak: number;
  last_session_date: string | null;
  level: number;
  age?: number | null;
  guardian_name?: string | null;
  guardian_relation?: string | null;
  guardian_phone?: string | null;
  guardian_email?: string | null;
}

function rowToStats(row: ProfileRow): ProfileStats {
  return {
    xpTotal: row.xp_total ?? 0,
    currentStreak: row.current_streak ?? 0,
    longestStreak: row.longest_streak ?? 0,
    lastSessionDate: row.last_session_date ?? null,
    level: row.level ?? 1,
    age: row.age ?? null,
    guardianName: row.guardian_name ?? null,
    guardianRelation: row.guardian_relation ?? null,
    guardianPhone: row.guardian_phone ?? null,
    guardianEmail: row.guardian_email ?? null,
  };
}

/**
 * Fetches the caller's profile row, creating a default one if it somehow
 * doesn't exist yet (e.g. the user existed before the on_auth_user_created
 * trigger was added). Server-side only — takes an already-authenticated
 * Supabase client (cookies-based, from lib/supabase/server.ts).
 */
export async function getOrCreateProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<ProfileStats> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "xp_total, current_streak, longest_streak, last_session_date, level, age, guardian_name, guardian_relation, guardian_phone, guardian_email"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  if (data) return rowToStats(data as ProfileRow);

  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert({
      user_id: userId,
      xp_total: 0,
      current_streak: 0,
      longest_streak: 0,
      level: 1,
    })
    .select(
      "xp_total, current_streak, longest_streak, last_session_date, level, age, guardian_name, guardian_relation, guardian_phone, guardian_email"
    )
    .maybeSingle();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retryData, error: retryError } = await supabase
        .from("profiles")
        .select(
          "xp_total, current_streak, longest_streak, last_session_date, level, age, guardian_name, guardian_relation, guardian_phone, guardian_email"
        )
        .eq("user_id", userId)
        .maybeSingle();

      if (retryError) throw retryError;
      if (retryData) return rowToStats(retryData as ProfileRow);
    }
    throw insertError;
  }

  if (created) return rowToStats(created as ProfileRow);

  return {
    xpTotal: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastSessionDate: null,
    level: 1,
    age: null,
    guardianName: null,
    guardianRelation: null,
    guardianPhone: null,
    guardianEmail: null,
  };
}

export async function updateProfile(
  supabase: SupabaseClient,
  userId: string,
  updates: {
    xpTotal: number;
    currentStreak: number;
    longestStreak: number;
    lastSessionDate: string;
    level: number;
  }
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({
      xp_total: updates.xpTotal,
      current_streak: updates.currentStreak,
      longest_streak: updates.longestStreak,
      last_session_date: updates.lastSessionDate,
      level: updates.level,
    })
    .eq("user_id", userId);

  if (error) throw error;
}

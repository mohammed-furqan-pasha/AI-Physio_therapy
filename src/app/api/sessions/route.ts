import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateProfile, updateProfile } from "@/lib/supabase/profile-server";
import { evaluateStreak } from "@/lib/gamification/streak";
import { calculateLevel, calculateSessionXp } from "@/lib/gamification/xp";
import { SessionSummaryPayload } from "@/types/session";
import { FinishSessionResult } from "@/types/gamification";
import { verifySessionPrescriptionAuthorization } from "@/lib/supabase/prescription-auth";

/**
 * The ONLY database write in the live-session flow. Fires once, when the
 * user clicks "Finish Session". XP and streaks are computed here — the
 * server-side "should never trust client-submitted numbers" boundary —
 * the client only sends reps/duration/angles; XP is never accepted from
 * the client even if a future payload includes it.
 */
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: SessionSummaryPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    exerciseId,
    exerciseName,
    totalReps,
    durationSeconds,
    maxAngle,
    formWarningsEncountered,
    completedAt,
    painLevel,
    setCount,
    repsPerMinute,
    paceCategory,
  } = payload;

  if (
    !exerciseId ||
    !exerciseName ||
    typeof totalReps !== "number" ||
    typeof durationSeconds !== "number" ||
    typeof maxAngle !== "number" ||
    !completedAt ||
    typeof painLevel !== "number" || painLevel < 0 || painLevel > 10 ||
    typeof setCount !== "number" ||
    typeof repsPerMinute !== "number" ||
    !["slow", "moderate", "fast"].includes(paceCategory)
  ) {
    return NextResponse.json(
      { error: "Missing or invalid session summary fields" },
      { status: 400 }
    );
  }

  const tAuthStart = performance.now();

  // TASK 003.5: Run authorization verification concurrently with profile read
  // (Zero unauthorized writes: profile read is read-only when profile exists, and authorization check is strictly enforced before any session insert)
  const [prescriptionAuth, profile] = await Promise.all([
    verifySessionPrescriptionAuthorization(
      supabase,
      user.id,
      exerciseId,
      (payload as any).programId,
      (payload as any).programExerciseId
    ),
    getOrCreateProfile(supabase, user.id),
  ]);

  const authMs = performance.now() - tAuthStart;
  if (process.env.NODE_ENV === "development") {
    console.log(`[perf] session.auth_and_profile_ms: ${authMs.toFixed(1)}ms`);
  }

  if (!prescriptionAuth.authorized) {
    return NextResponse.json(
      { error: prescriptionAuth.error || "Forbidden: Exercise is not prescribed in an active treatment plan" },
      { status: prescriptionAuth.statusCode }
    );
  }

  try {
    // Server date is the source of truth for streak evaluation, per spec —
    // never trust a client-supplied date for this comparison.
    const todayISODate = new Date().toISOString().slice(0, 10);
    const tWriteStart = performance.now();

    const { newStreak, newLongestStreak, isNewStreakDay } = evaluateStreak(
      profile.lastSessionDate,
      profile.currentStreak,
      profile.longestStreak,
      todayISODate
    );

    const xpEarned = calculateSessionXp(totalReps, newStreak);
    const newXpTotal = profile.xpTotal + xpEarned;
    const newLevel = calculateLevel(newXpTotal);
    const leveledUp = newLevel > profile.level;

    const sessionInsertPayload: Record<string, any> = {
      user_id: user.id,
      exercise_id: exerciseId,
      exercise_name: exerciseName,
      total_reps: totalReps,
      duration_seconds: durationSeconds,
      max_angle: maxAngle,
      form_warnings_encountered: formWarningsEncountered ?? [],
      completed_at: completedAt,
      pain_level: painLevel,
      set_count: setCount,
      reps_per_minute: repsPerMinute,
      pace_category: paceCategory,
      xp_earned: xpEarned,
      program_id: prescriptionAuth.programId ?? null,
      program_exercise_id: prescriptionAuth.programExerciseId ?? null,
    };

    let sessionRow: any = null;
    const { data: insertedData, error: sessionError } = await supabase
      .from("sessions")
      .insert(sessionInsertPayload)
      .select()
      .single();

    if (sessionError) {
      // If error is caused by missing program_id column in un-migrated DB, fallback without columns
      if (
        sessionError.code === "42703" ||
        sessionError.message?.includes("program_id") ||
        sessionError.message?.includes("program_exercise_id")
      ) {
        delete sessionInsertPayload.program_id;
        delete sessionInsertPayload.program_exercise_id;
        const { data: retryData, error: retryError } = await supabase
          .from("sessions")
          .insert(sessionInsertPayload)
          .select()
          .single();
        if (retryError) throw retryError;
        sessionRow = retryData;
      } else {
        throw sessionError;
      }
    } else {
      sessionRow = insertedData;
    }

    await updateProfile(supabase, user.id, {
      xpTotal: newXpTotal,
      currentStreak: newStreak,
      longestStreak: newLongestStreak,
      lastSessionDate: todayISODate,
      level: newLevel,
    });

    const writeMs = performance.now() - tWriteStart;
    if (process.env.NODE_ENV === "development") {
      console.log(`[perf] session.write_ms: ${writeMs.toFixed(1)}ms`);
    }

    const result: FinishSessionResult = {
      session: {
        id: sessionRow.id,
        totalReps,
        xpEarned,
        completedAt,
      },
      profile: {
        xpTotal: newXpTotal,
        currentStreak: newStreak,
        longestStreak: newLongestStreak,
        lastSessionDate: todayISODate,
        level: newLevel,
      },
      leveledUp,
      streakExtended: isNewStreakDay && newStreak > 1,
    };

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("Failed to save session / update profile:", err);
    return NextResponse.json({ error: "Failed to save session" }, { status: 500 });
  }
}

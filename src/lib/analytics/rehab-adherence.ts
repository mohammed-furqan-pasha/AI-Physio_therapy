import { TreatmentProgram, AdherenceMetrics, PatientSessionHistoryItem, ExerciseAdherenceBreakdown } from "@/types/prescription";

/**
 * Calculates mathematically sound, evidence-grounded adherence metrics
 * comparing prescribed targets against verified completed session records.
 *
 * Mixed-Frequency Support:
 * - Computes scheduled occurrences per exercise based on targetFrequencyPerWeek.
 * - Caps completed occurrences per exercise to its prescribed target to ensure
 *   over-performing one exercise does not falsely inflate adherence for skipped exercises.
 * - Distinguishes schedule adherence, repetition volume, movement quality, and pain trends.
 * - Does NOT compute an invented or unvalidated clinical recovery score.
 */
export function calculateRehabAdherence(
  program: TreatmentProgram,
  sessions: PatientSessionHistoryItem[],
  windowDays: number = 7
): AdherenceMetrics {
  const activeExercises = program.exercises.filter((ex) => ex.status === "active");

  // If no active exercises, return zero metrics
  if (activeExercises.length === 0) {
    return {
      programId: program.id,
      scheduledWeeklySessions: 0,
      completedSessionsInWindow: 0,
      adherencePercentage: 0,
      targetWeeklyVolumeReps: 0,
      actualWeeklyVolumeReps: 0,
      volumePercentage: 0,
      averagePainScore: null,
      painTrend: "insufficient_data",
      totalFormWarnings: 0,
      windowDays,
      perExerciseAdherence: [],
    };
  }

  const now = new Date();
  const programStartDate = new Date(program.startDate);

  // If program starts in future, do not count past or missed sessions
  if (programStartDate.getTime() > now.getTime()) {
    return {
      programId: program.id,
      scheduledWeeklySessions: 0,
      completedSessionsInWindow: 0,
      adherencePercentage: 100,
      targetWeeklyVolumeReps: 0,
      actualWeeklyVolumeReps: 0,
      volumePercentage: 0,
      averagePainScore: null,
      painTrend: "insufficient_data",
      totalFormWarnings: 0,
      windowDays,
      perExerciseAdherence: activeExercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        targetFrequencyPerWeek: ex.targetFrequencyPerWeek,
        completedOccurrences: 0,
        adherencePercentage: 100,
        targetWeeklyVolumeReps: 0,
        actualWeeklyVolumeReps: 0,
      })),
    };
  }

  // Determine window start time, clamped by program start date if newer
  const rawWindowStart = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const windowStartTime = Math.max(rawWindowStart, programStartDate.getTime());

  // Clamped by program end date if expired
  const windowEndTime = program.endDate
    ? Math.min(now.getTime(), new Date(program.endDate).getTime())
    : now.getTime();

  // Target weekly volume (sum of reps * sets * frequency for all exercises)
  const targetWeeklyVolumeReps = activeExercises.reduce((acc, ex) => {
    return acc + ex.targetSets * ex.targetRepsPerSet * ex.targetFrequencyPerWeek;
  }, 0);

  const prescribedExerciseIds = new Set(activeExercises.map((e) => e.exerciseId));

  // Filter eligible completed sessions within window
  const eligibleSessions = sessions.filter((session) => {
    const sessionTime = new Date(session.completedAt).getTime();
    if (sessionTime < windowStartTime || sessionTime > windowEndTime) return false;

    // Must be linked to this program OR match an exercise prescribed in this program
    const isProgramLinked = session.programId === program.id;
    const matchesPrescribedExercise = prescribedExerciseIds.has(session.exerciseId);

    return isProgramLinked || matchesPrescribedExercise;
  });

  // Sort sessions chronologically (oldest to newest)
  const sortedSessions = [...eligibleSessions].sort(
    (a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime()
  );

  // De-duplicate same-exercise rapid repeats (< 5 minutes apart) to prevent gaming
  const filteredSessions: PatientSessionHistoryItem[] = [];
  for (const s of sortedSessions) {
    const prev = filteredSessions[filteredSessions.length - 1];
    if (
      prev &&
      prev.exerciseId === s.exerciseId &&
      Math.abs(new Date(s.completedAt).getTime() - new Date(prev.completedAt).getTime()) < 5 * 60 * 1000
    ) {
      continue; // Skip rapid duplicate
    }
    filteredSessions.push(s);
  }

  // Calculate per-exercise adherence and compliant occurrences
  let totalScheduledOccurrences = 0;
  let totalCompliantOccurrences = 0;

  const perExerciseAdherence: ExerciseAdherenceBreakdown[] = activeExercises.map((ex) => {
    const exSessions = filteredSessions.filter((s) => s.exerciseId === ex.exerciseId);
    const completedOccurrences = exSessions.length;
    const exTargetVolume = ex.targetSets * ex.targetRepsPerSet * ex.targetFrequencyPerWeek;
    const exActualVolume = exSessions.reduce((acc, s) => acc + (s.totalReps || 0), 0);

    totalScheduledOccurrences += ex.targetFrequencyPerWeek;
    // Cap compliant occurrences at the target so extra sessions of exercise A
    // cannot compensate for missed sessions of exercise B
    totalCompliantOccurrences += Math.min(completedOccurrences, ex.targetFrequencyPerWeek);

    const exAdherence = ex.targetFrequencyPerWeek > 0
      ? Math.min(100, Math.round((completedOccurrences / ex.targetFrequencyPerWeek) * 100))
      : 0;

    return {
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      targetFrequencyPerWeek: ex.targetFrequencyPerWeek,
      completedOccurrences,
      adherencePercentage: exAdherence,
      targetWeeklyVolumeReps: exTargetVolume,
      actualWeeklyVolumeReps: exActualVolume,
    };
  });

  const completedSessionsInWindow = filteredSessions.length;

  // Mathematically sound composite adherence across mixed-frequency exercises
  const adherencePercentage = totalScheduledOccurrences > 0
    ? Math.min(100, Math.round((totalCompliantOccurrences / totalScheduledOccurrences) * 100))
    : 0;

  // Actual volume reps in window
  const actualWeeklyVolumeReps = filteredSessions.reduce((acc, s) => acc + (s.totalReps || 0), 0);
  const volumePercentage =
    targetWeeklyVolumeReps > 0
      ? Math.round((actualWeeklyVolumeReps / targetWeeklyVolumeReps) * 100)
      : 0;

  // Total form warnings
  const totalFormWarnings = filteredSessions.reduce(
    (acc, s) => acc + (s.formWarningsCount || 0),
    0
  );

  // Pain analysis
  const sessionsWithPain = filteredSessions.filter(
    (s) => typeof s.painLevel === "number" && s.painLevel >= 0
  );

  let averagePainScore: number | null = null;
  let painTrend: "improving" | "stable" | "worsening" | "insufficient_data" = "insufficient_data";

  if (sessionsWithPain.length > 0) {
    const painSum = sessionsWithPain.reduce((acc, s) => acc + s.painLevel, 0);
    averagePainScore = Math.round((painSum / sessionsWithPain.length) * 10) / 10;

    if (sessionsWithPain.length >= 2) {
      const half = Math.floor(sessionsWithPain.length / 2);
      const earlyHalf = sessionsWithPain.slice(0, half);
      const recentHalf = sessionsWithPain.slice(half);

      const earlyAvg = earlyHalf.reduce((acc, s) => acc + s.painLevel, 0) / earlyHalf.length;
      const recentAvg = recentHalf.reduce((acc, s) => acc + s.painLevel, 0) / recentHalf.length;

      if (recentAvg <= earlyAvg - 0.75) {
        painTrend = "improving";
      } else if (recentAvg >= earlyAvg + 0.75) {
        painTrend = "worsening";
      } else {
        painTrend = "stable";
      }
    }
  }

  return {
    programId: program.id,
    scheduledWeeklySessions: totalScheduledOccurrences,
    completedSessionsInWindow,
    adherencePercentage,
    targetWeeklyVolumeReps,
    actualWeeklyVolumeReps,
    volumePercentage,
    averagePainScore,
    painTrend,
    totalFormWarnings,
    windowDays,
    perExerciseAdherence,
  };
}

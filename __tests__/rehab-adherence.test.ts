import { calculateRehabAdherence } from "@/lib/analytics/rehab-adherence";
import { TreatmentProgram, PatientSessionHistoryItem } from "@/types/prescription";

describe("Rehabilitation Adherence and Progress Analytics Engine", () => {
  const baseProgram: TreatmentProgram = {
    id: "prog-test-1",
    clinicId: "clinic-1",
    patientId: "patient-1",
    doctorId: "doctor-1",
    title: "Post-Op Knee Protocol",
    startDate: "2026-11-01",
    status: "active",
    version: 1,
    exercises: [
      {
        id: "pe-1",
        programId: "prog-test-1",
        exerciseId: "squats",
        targetSets: 3,
        targetRepsPerSet: 10,
        targetFrequencyPerWeek: 4,
        restDurationSeconds: 60,
        orderIndex: 0,
        status: "active",
        version: 1,
      },
      {
        id: "pe-2",
        programId: "prog-test-1",
        exerciseId: "bicep-curl",
        targetSets: 2,
        targetRepsPerSet: 12,
        targetFrequencyPerWeek: 3,
        restDurationSeconds: 60,
        orderIndex: 1,
        status: "active",
        version: 1,
      },
    ],
  };

  test("calculates scheduled occurrences and target volume correctly for mixed-frequency plans", () => {
    // Scheduled occurrences = 4 (squats) + 3 (bicep-curl) = 7
    // Target volume = (3 * 10 * 4) + (2 * 12 * 3) = 120 + 72 = 192 reps
    const result = calculateRehabAdherence(baseProgram, []);
    expect(result.scheduledWeeklySessions).toBe(7);
    expect(result.targetWeeklyVolumeReps).toBe(192);
    expect(result.completedSessionsInWindow).toBe(0);
    expect(result.adherencePercentage).toBe(0);
    expect(result.averagePainScore).toBeNull();
    expect(result.painTrend).toBe("insufficient_data");
    expect(result.perExerciseAdherence.length).toBe(2);
    expect(result.perExerciseAdherence[0].targetFrequencyPerWeek).toBe(4);
    expect(result.perExerciseAdherence[1].targetFrequencyPerWeek).toBe(3);
  });

  test("evaluates completed sessions within 7-day window and calculates volume percentage", () => {
    const now = new Date();
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(); // Outside 7-day window!

    const mockSessions: PatientSessionHistoryItem[] = [
      {
        id: "s-1",
        exerciseId: "squats",
        exerciseName: "Squats",
        completedAt: fourDaysAgo,
        totalReps: 30,
        setCount: 3,
        durationSeconds: 180,
        painLevel: 4,
        formWarningsCount: 1,
        formWarnings: ["Keep your knees aligned with toes"],
        repsPerMinute: 10,
        paceCategory: "moderate",
        programId: "prog-test-1",
      },
      {
        id: "s-2",
        exerciseId: "squats",
        exerciseName: "Squats",
        completedAt: twoDaysAgo,
        totalReps: 30,
        setCount: 3,
        durationSeconds: 175,
        painLevel: 2,
        formWarningsCount: 0,
        formWarnings: [],
        repsPerMinute: 11,
        paceCategory: "moderate",
        programId: "prog-test-1",
      },
      {
        id: "s-old",
        exerciseId: "squats",
        exerciseName: "Squats",
        completedAt: tenDaysAgo, // Out of window
        totalReps: 30,
        setCount: 3,
        durationSeconds: 180,
        painLevel: 6,
        formWarningsCount: 2,
        formWarnings: [],
        repsPerMinute: 10,
        paceCategory: "moderate",
        programId: "prog-test-1",
      },
    ];

    const result = calculateRehabAdherence(baseProgram, mockSessions, 7);

    // 2 sessions of squats completed in window (out of 4 scheduled squats, 0 of 3 bicep curls)
    // Compliant occurrences = 2 (squats) + 0 (bicep curls) = 2 out of 7 total scheduled: round(2/7 * 100) = 29%
    expect(result.completedSessionsInWindow).toBe(2);
    expect(result.adherencePercentage).toBe(29);

    // Actual volume = 30 + 30 = 60 reps. Target = 192. Volume % = round((60 / 192) * 100) = 31%
    expect(result.actualWeeklyVolumeReps).toBe(60);
    expect(result.volumePercentage).toBe(31);

    // Average pain: (4 + 2) / 2 = 3.0
    expect(result.averagePainScore).toBe(3.0);

    // Pain trend: went from 4 down to 2 -> improving!
    expect(result.painTrend).toBe("improving");

    // Total form warnings in window: 1 + 0 = 1
    expect(result.totalFormWarnings).toBe(1);
  });

  test("prevents cross-exercise compensation in mixed-frequency plans (overdoing one exercise does not satisfy another)", () => {
    const now = new Date();
    // Patient completes 6 squats (prescribed 4) and 0 bicep curls (prescribed 3)
    const sessions: PatientSessionHistoryItem[] = Array.from({ length: 6 }).map((_, i) => ({
      id: `s-squat-${i}`,
      exerciseId: "squats",
      exerciseName: "Squats",
      completedAt: new Date(now.getTime() - (i + 1) * 20 * 60 * 1000).toISOString(),
      totalReps: 30,
      setCount: 3,
      durationSeconds: 180,
      painLevel: 2,
      formWarningsCount: 0,
      formWarnings: [],
      repsPerMinute: 10,
      paceCategory: "moderate",
      programId: "prog-test-1",
    }));

    const result = calculateRehabAdherence(baseProgram, sessions, 7);

    // Squats compliant occurrences are capped at 4 (target). Bicep curls compliant occurrences = 0.
    // Total compliant = 4 / 7 = 57%
    expect(result.adherencePercentage).toBe(57);
    expect(result.perExerciseAdherence[0].completedOccurrences).toBe(6);
    expect(result.perExerciseAdherence[0].adherencePercentage).toBe(100);
    expect(result.perExerciseAdherence[1].completedOccurrences).toBe(0);
    expect(result.perExerciseAdherence[1].adherencePercentage).toBe(0);
  });

  test("does not penalize future-dated treatment programs", () => {
    const futureProgram: TreatmentProgram = {
      ...baseProgram,
      startDate: "2099-01-01",
    };

    const result = calculateRehabAdherence(futureProgram, []);
    expect(result.scheduledWeeklySessions).toBe(0);
    expect(result.completedSessionsInWindow).toBe(0);
    expect(result.adherencePercentage).toBe(100);
  });

  test("de-duplicates rapid repeat submissions within 5 minutes to prevent gaming", () => {
    const now = new Date();
    const sessionTime1 = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
    const sessionTime2 = new Date(now.getTime() - 59 * 60 * 1000).toISOString(); // 1 minute later (duplicate!)

    const sessions: PatientSessionHistoryItem[] = [
      {
        id: "s-rapid-1",
        exerciseId: "squats",
        exerciseName: "Squats",
        completedAt: sessionTime1,
        totalReps: 30,
        setCount: 3,
        durationSeconds: 180,
        painLevel: 2,
        formWarningsCount: 0,
        formWarnings: [],
        repsPerMinute: 10,
        paceCategory: "moderate",
        programId: "prog-test-1",
      },
      {
        id: "s-rapid-2",
        exerciseId: "squats",
        exerciseName: "Squats",
        completedAt: sessionTime2,
        totalReps: 30,
        setCount: 3,
        durationSeconds: 180,
        painLevel: 2,
        formWarningsCount: 0,
        formWarnings: [],
        repsPerMinute: 10,
        paceCategory: "moderate",
        programId: "prog-test-1",
      },
    ];

    const result = calculateRehabAdherence(baseProgram, sessions, 7);
    expect(result.completedSessionsInWindow).toBe(1); // 1 session counted, 1 skipped as rapid duplicate
  });
});

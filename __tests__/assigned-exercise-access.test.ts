import { fetchPatientPrescribedExercises } from "@/lib/supabase/patient-exercises";

// Mock global fetch for testing the client wrapper
describe("Patient Assigned Exercise Access Gating", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("returns empty list and isActivated: false when endpoint returns 403 (unactivated patient)", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: jest.fn().mockResolvedValue({
        error: "Forbidden: Please activate clinic membership with an invite code",
      }),
    });

    const result = await fetchPatientPrescribedExercises();
    expect(result.isActivated).toBe(false);
    expect(result.hasPlan).toBe(false);
    expect(result.assignedExercises).toEqual([]);
    expect(result.message).toContain("activate clinic membership");
  });

  test("returns hasPlan: false with clinical message when patient is activated but has no prescription", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        hasPlan: false,
        program: null,
        exercises: [],
        isActivated: true,
        clinicName: "Elite Physio Clinic",
        message: "Your clinician has not assigned exercises yet.",
      }),
    });

    const result = await fetchPatientPrescribedExercises();
    expect(result.isActivated).toBe(true);
    expect(result.hasPlan).toBe(false);
    expect(result.assignedExercises.length).toBe(0);
    expect(result.message).toBe("Your clinician has not assigned exercises yet.");
  });

  test("correctly maps and returns only assigned exercises with prescription targets", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        hasPlan: true,
        isActivated: true,
        clinicName: "Elite Physio Clinic",
        program: {
          id: "prog-999",
          title: "Knee Strength Phase 1",
          startDate: "2026-11-20",
          status: "active",
        },
        exercises: [
          {
            id: "pe-10",
            programId: "prog-999",
            exerciseId: "bodyweight-squat",
            targetSets: 4,
            targetRepsPerSet: 15,
            targetFrequencyPerWeek: 3,
            bodySide: "bilateral",
            restDurationSeconds: 45,
            clinicalNotes: "Keep chest upright",
            status: "active",
          },
          {
            id: "pe-11",
            programId: "prog-999",
            exerciseId: "bicep-curl",
            targetSets: 3,
            targetRepsPerSet: 10,
            targetFrequencyPerWeek: 2,
            bodySide: "bilateral",
            restDurationSeconds: 60,
            status: "paused", // Should be filtered out!
          },
        ],
      }),
    });

    const result = await fetchPatientPrescribedExercises();
    expect(result.isActivated).toBe(true);
    expect(result.hasPlan).toBe(true);
    // Only the active exercise is returned
    expect(result.assignedExercises.length).toBe(1);
    expect(result.assignedExercises[0].id).toBe("bodyweight-squat");
    expect(result.assignedExercises[0].name).toBe("Bodyweight Squat");
    expect(result.assignedExercises[0].targetSets).toBe(4);
    expect(result.assignedExercises[0].targetRepsPerSet).toBe(15);
    expect(result.assignedExercises[0].clinicalNotes).toBe("Keep chest upright");
  });
});

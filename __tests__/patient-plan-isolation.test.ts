import {
  fetchPatientPrescribedExercises,
  clearPatientPrescriptionCache,
  setPatientPrescriptionAccountScope,
} from "@/lib/supabase/patient-exercises";

describe("Patient Plan In-Flight Deduplication and Account Isolation", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearPatientPrescriptionCache();
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearPatientPrescriptionCache();
  });

  test("concurrent calls for the same account share the exact same in-flight fetch promise", async () => {
    let callCount = 0;
    const mockResponseData = {
      isActivated: true,
      hasPlan: true,
      clinicName: "Elite Physio Clinic",
      program: {
        id: "prog-101",
        clinic_id: "clinic-1",
        patient_id: "patient-alice",
        doctor_id: "doc-1",
        title: "Knee Protocol",
        status: "active",
      },
      exercises: [
        {
          id: "pe-1",
          program_id: "prog-101",
          exercise_id: "squats",
          target_sets: 3,
          target_reps_per_set: 10,
          target_frequency_per_week: 3,
          status: "active",
        },
      ],
    };

    global.fetch = jest.fn().mockImplementation(async () => {
      callCount++;
      // Simulate minor network delay
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        ok: true,
        json: async () => mockResponseData,
      } as Response;
    });

    setPatientPrescriptionAccountScope("patient-alice");

    // Dispatch two concurrent fetches in the same event loop
    const [result1, result2] = await Promise.all([
      fetchPatientPrescribedExercises(false, "patient-alice"),
      fetchPatientPrescribedExercises(false, "patient-alice"),
    ]);

    expect(callCount).toBe(1);
    expect(result1.hasPlan).toBe(true);
    expect(result2.hasPlan).toBe(true);
    expect(result1.program?.id).toBe("prog-101");
    expect(result2.program?.id).toBe("prog-101");
  });

  test("switching account scope invalidates existing in-flight cache and prevents cross-account data leakage", async () => {
    const responses = [
      {
        ok: true,
        json: async () => ({
          isActivated: true,
          hasPlan: true,
          clinicName: "Elite Physio Clinic",
          program: { id: "prog-alice", title: "Alice Plan" },
          exercises: [{ id: "pe-a", exerciseId: "squats", status: "active" }],
        }),
      },
      {
        ok: true,
        json: async () => ({
          isActivated: true,
          hasPlan: false,
          clinicName: "Elite Physio Clinic",
          program: null,
          exercises: [],
        }),
      },
    ];
    let callIdx = 0;
    global.fetch = jest.fn().mockImplementation(async () => {
      const resp = responses[callIdx++] || responses[0];
      await new Promise((resolve) => setTimeout(resolve, 30));
      return resp as Response;
    });

    // Start fetch for Alice
    const alicePromise = fetchPatientPrescribedExercises(false, "patient-alice");

    // Immediate account switch to Bob before Alice settles
    setPatientPrescriptionAccountScope("patient-bob");

    // Bob starts a fetch under new account scope
    const bobPromise = fetchPatientPrescribedExercises(false, "patient-bob");

    const [aliceResult, bobResult] = await Promise.all([alicePromise, bobPromise]);

    expect(aliceResult.hasPlan).toBe(true);
    // Bob must NOT have inherited Alice's plan
    expect(bobResult.hasPlan).toBe(false);
    expect(bobResult.program).toBeNull();
  });

  test("clearPatientPrescriptionCache resets in-flight cache on logout", async () => {
    let fetchCount = 0;
    global.fetch = jest.fn().mockImplementation(async () => {
      fetchCount++;
      return {
        ok: true,
        json: async () => ({
          isActivated: true,
          hasPlan: true,
          clinicName: "Clinic",
          program: { id: `prog-${fetchCount}`, title: "Plan" },
          exercises: [{ id: "pe-1", exerciseId: "squats", status: "active" }],
        }),
      } as Response;
    });

    await fetchPatientPrescribedExercises(false, "user-1");
    expect(fetchCount).toBe(1);

    // Explicit cache clearing on logout
    clearPatientPrescriptionCache();

    await fetchPatientPrescribedExercises(false, "user-2");
    expect(fetchCount).toBe(2);
  });
});

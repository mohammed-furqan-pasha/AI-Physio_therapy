import { fetchPatientPrescribedExercises } from "@/lib/supabase/patient-exercises";

describe("Patient Dashboard Fetching & Deduplication Contract", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("in-flight deduplication: multiple concurrent calls share single fetch request", async () => {
    let fetchCount = 0;
    global.fetch = jest.fn().mockImplementation(() => {
      fetchCount++;
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            json: async () => ({
              hasPlan: true,
              isActivated: true,
              clinicName: "Apex Clinic",
              program: {
                id: "prog-1",
                title: "Shoulder Rehab",
                startDate: "2026-01-01",
                status: "active",
              },
              exercises: [
                {
                  id: "pe-1",
                  programId: "prog-1",
                  exerciseId: "bicep-curl",
                  targetSets: 3,
                  targetRepsPerSet: 12,
                  targetFrequencyPerWeek: 4,
                  status: "active",
                },
              ],
            }),
          });
        }, 50);
      });
    });

    // Fire 3 simultaneous calls
    const [res1, res2, res3] = await Promise.all([
      fetchPatientPrescribedExercises(),
      fetchPatientPrescribedExercises(),
      fetchPatientPrescribedExercises(),
    ]);

    expect(fetchCount).toBe(1);
    expect(res1.hasPlan).toBe(true);
    expect(res2.hasPlan).toBe(true);
    expect(res3.hasPlan).toBe(true);
    expect(res1.assignedExercises[0].id).toBe("bicep-curl");
  });

  test("distinguishes error response from empty treatment plan", async () => {
    // 1. Error response (500)
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: "Database error retrieving treatment plan" }),
    });

    const errorResult = await fetchPatientPrescribedExercises(true);
    expect(errorResult.isError).toBe(true);
    expect(errorResult.hasPlan).toBe(false);
    expect(errorResult.message).toContain("Database error retrieving treatment plan");
    expect(errorResult.assignedExercises).toHaveLength(0);

    // 2. Valid empty plan (200 with hasPlan: false)
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        hasPlan: false,
        isActivated: true,
        clinicName: "Apex Clinic",
        message: "Your clinician has not assigned exercises yet.",
      }),
    });

    const emptyResult = await fetchPatientPrescribedExercises(true);
    expect(emptyResult.isError).toBe(false);
    expect(emptyResult.hasPlan).toBe(false);
    expect(emptyResult.message).toContain("has not assigned exercises yet");
    expect(emptyResult.assignedExercises).toHaveLength(0);
  });

  test("never falls back to global catalog when patient has no plan or on failure", async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: "Server error" }),
    });

    const failResult = await fetchPatientPrescribedExercises(true);
    expect(failResult.assignedExercises).toHaveLength(0);
  });
});

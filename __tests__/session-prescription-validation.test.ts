import { verifySessionPrescriptionAuthorization } from "@/lib/supabase/prescription-auth";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Session Submission Server-Side Clinical Authorization Contract", () => {
  const patientId = "patient-auth-123";
  const clinicId = "clinic-456";
  const doctorId = "doctor-789";
  const programId = "program-abc";
  const programExerciseId = "pe-xyz";

  test("rejects when patient does not have active clinic membership", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: null, // No membership!
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("does not have an active clinic membership");
  });

  test("rejects when patient has no active clinician care team", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: null, // No care team!
                error: null,
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("not actively assigned to a clinician care team");
  });

  test("rejects when patient has no active treatment program", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({ data: [], error: null })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("No active treatment plan prescribed");
  });

  test("rejects when submitted exercise is not assigned in the patient's active program", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [{ id: programId, status: "active", clinic_id: clinicId, doctor_id: doctorId }],
                  error: null,
                })
              ),
            }),
          };
        }
        if (table === "program_exercises") {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [], // Exercise not prescribed!
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "unprescribed-exercise"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("is not prescribed in your active treatment plan");
  });

  test("authorizes when active clinic membership, care team, program, and exercise assignment all match", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [{ id: programId, status: "active", clinic_id: clinicId, doctor_id: doctorId }],
                  error: null,
                })
              ),
            }),
          };
        }
        if (table === "program_exercises") {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [
                    {
                      id: programExerciseId,
                      program_id: programId,
                      exercise_id: "squats",
                      status: "active",
                    },
                  ],
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(true);
    expect(result.statusCode).toBe(200);
    expect(result.programId).toBe(programId);
    expect(result.programExerciseId).toBe(programExerciseId);
    expect(result.clinicId).toBe(clinicId);
    expect(result.doctorId).toBe(doctorId);
  });

  test("rejects when candidate programExerciseId does not match the active program assignment", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [{ id: programId, status: "active", clinic_id: clinicId, doctor_id: doctorId }],
                  error: null,
                })
              ),
            }),
          };
        }
        if (table === "program_exercises") {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [], // Candidate ID does not match
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats",
      programId,
      "wrong-pe-id"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("Provided prescription linkage IDs do not match");
  });

  test("rejects when treatment program has expired", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [
                    {
                      id: programId,
                      status: "active",
                      clinic_id: clinicId,
                      doctor_id: doctorId,
                      start_date: "2026-01-01",
                      end_date: "2026-01-15", // Expired in the past!
                    },
                  ],
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("not currently active (either future-dated or expired)");
  });

  test("rejects when treatment program starts in the future", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "clinic_memberships") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { clinic_id: clinicId, role: "patient", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { doctor_id: doctorId, status: "active" },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              then: jest.fn().mockImplementation((resolve) =>
                resolve({
                  data: [
                    {
                      id: programId,
                      status: "active",
                      clinic_id: clinicId,
                      doctor_id: doctorId,
                      start_date: "2099-01-01", // Future date!
                      end_date: null,
                    },
                  ],
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const result = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "squats"
    );

    expect(result.authorized).toBe(false);
    expect(result.statusCode).toBe(403);
    expect(result.error).toContain("not currently active (either future-dated or expired)");
  });
});

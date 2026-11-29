import { verifySessionPrescriptionAuthorization } from "@/lib/supabase/prescription-auth";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Complete End-to-End Prescription and Session Data Flow", () => {
  const patientId = "patient-flow-111";
  const clinicId = "clinic-flow-222";
  const doctorId = "doctor-flow-333";
  const programId = "program-flow-444";
  const programExerciseId = "pe-flow-555";
  const exerciseId = "bodyweight-squat";

  test("verifies full transmission of prescription linkage (programId, programExerciseId) from session", async () => {
    // 1. Client Finish Session packages telemetry payload
    const clientPayload = {
      exerciseId,
      exerciseName: "Bodyweight Squat",
      programId,
      programExerciseId,
      totalReps: 30,
      setCount: 3,
      durationSeconds: 120,
      maxAngle: 90,
      formWarningsEncountered: ["Keep your knees aligned with toes"],
      completedAt: new Date().toISOString(),
      painLevel: 2,
      repsPerMinute: 15,
      paceCategory: "moderate" as const,
    };

    expect(clientPayload.programId).toBe(programId);
    expect(clientPayload.programExerciseId).toBe(programExerciseId);
    expect(clientPayload.exerciseId).toBe("bodyweight-squat");

    // 2. Server verifies the transmitted candidate IDs against the database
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
                      exercise_id: exerciseId,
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

    const authResult = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      clientPayload.exerciseId,
      clientPayload.programId,
      clientPayload.programExerciseId
    );

    expect(authResult.authorized).toBe(true);
    expect(authResult.programId).toBe(programId);
    expect(authResult.programExerciseId).toBe(programExerciseId);
    expect(authResult.clinicId).toBe(clinicId);
    expect(authResult.doctorId).toBe(doctorId);
  });

  test("rejects when client attempts to submit session with tampered exerciseId not matching programExerciseId", async () => {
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
                  data: [], // tampered exerciseId doesn't match!
                  error: null,
                })
              ),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const authResult = await verifySessionPrescriptionAuthorization(
      mockSupabase,
      patientId,
      "unauthorized-tampered-exercise",
      programId,
      programExerciseId
    );

    expect(authResult.authorized).toBe(false);
    expect(authResult.statusCode).toBe(403);
    expect(authResult.error).toContain("Forbidden");
  });
});

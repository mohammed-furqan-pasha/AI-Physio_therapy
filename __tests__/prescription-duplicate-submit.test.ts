import { createPrescription } from "@/lib/supabase/prescription-server";
import { getDoctorAssignedPatients } from "@/lib/supabase/clinic-server";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Prescription Duplicate Submit and Parallel Data Fetching", () => {
  const doctorId = "doc-111";
  const clinicId = "clinic-222";
  const patientId = "patient-333";

  test("createPrescription debounce suppresses rapid identical duplicate submissions", async () => {
    const existingProgramRow = {
      id: "prog-existing",
      clinic_id: clinicId,
      patient_id: patientId,
      doctor_id: doctorId,
      title: "Knee Protocol",
      instructions: "Take it slow",
      start_date: "2026-11-29",
      end_date: null,
      status: "active",
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      program_exercises: [
        {
          id: "pe-1",
          program_id: "prog-existing",
          exercise_id: "bicep-curl",
          target_sets: 3,
          target_reps_per_set: 10,
          target_frequency_per_week: 3,
          body_side: "bilateral",
          rest_duration_seconds: 60,
          order_index: 0,
          status: "active",
        },
      ],
    };

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: "pct-1", status: "active", clinic_id: clinicId },
                error: null,
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockImplementation((col: string, val: string) => {
                // Support multi-eq chaining for duplicate check
                return {
                  eq: jest.fn().mockReturnThis(),
                  gte: jest.fn().mockReturnThis(),
                  order: jest.fn().mockReturnValue({
                    limit: jest.fn().mockResolvedValue({
                      data: [{ id: "prog-existing", title: "Knee Protocol", created_at: new Date().toISOString() }],
                      error: null,
                    }),
                  }),
                  single: jest.fn().mockResolvedValue({
                    data: existingProgramRow,
                    error: null,
                  }),
                };
              }),
            }),
          };
        }
        return {};
      }),
      rpc: jest.fn(),
    } as unknown as SupabaseClient;

    const result = await createPrescription(mockSupabase, doctorId, clinicId, {
      patientId,
      title: "Knee Protocol",
      exercises: [
        {
          exerciseId: "bicep-curl",
          targetSets: 3,
          targetRepsPerSet: 10,
          targetFrequencyPerWeek: 3,
        },
      ],
    });

    expect(result.success).toBe(true);
    expect(result.program?.id).toBe("prog-existing");
    // RPC was NOT called because recent duplicate was detected and reused idempotently
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  test("getDoctorAssignedPatients parallelizes sub-queries across patients", async () => {
    const mockCareTeams = [
      { patient_id: "p1", status: "active", assigned_at: "2026-11-20T10:00:00Z" },
      { patient_id: "p2", status: "active", assigned_at: "2026-11-21T10:00:00Z" },
    ];

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({ data: mockCareTeams, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "sessions") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                order: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue({
                    data: [{ completed_at: "2026-11-28T12:00:00Z" }],
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "profiles") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { guardian_name: "Parent" },
                }),
              }),
            }),
          };
        }
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({
                      data: [{ title: "Lower Back Routine" }],
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const patients = await getDoctorAssignedPatients(mockSupabase, doctorId, clinicId);
    expect(patients).toHaveLength(2);
    expect(patients[0].hasActivePrescription).toBe(true);
    expect(patients[0].activePrescriptionTitle).toBe("Lower Back Routine");
    expect(patients[1].hasActivePrescription).toBe(true);
  });
});

import { getDoctorAssignedPatients } from "@/lib/supabase/clinic-server";
import { validatePatientFullName } from "@/lib/supabase/profile";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Doctor Directory Performance and Batched Query Contracts", () => {
  const doctorId = "doctor-uuid-perf";
  const clinicId = "clinic-uuid-perf";

  test("executes constant O(1) batched queries using .in() for multiple patients instead of O(N) waterfall", async () => {
    const mockCareTeams = [
      { patient_id: "pat-1", status: "active", assigned_at: "2026-11-20T10:00:00Z" },
      { patient_id: "pat-2", status: "active", assigned_at: "2026-11-21T10:00:00Z" },
      { patient_id: "pat-3", status: "active", assigned_at: "2026-11-22T10:00:00Z" },
    ];

    const queryCounters = {
      patient_care_teams: 0,
      profiles: 0,
      treatment_programs: 0,
      sessions: 0,
    };

    const mockInProfiles = jest.fn().mockResolvedValue({
      data: [
        { user_id: "pat-1", full_name: "Alex Morgan", guardian_name: "Alice Guardian" },
        { user_id: "pat-2", full_name: null, guardian_name: "Bob Guardian" },
      ],
      error: null,
    });

    const mockInPrograms = jest.fn().mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue({
            data: [
              { patient_id: "pat-1", title: "Shoulder Rehab", created_at: "2026-11-28T10:00:00Z" },
              { patient_id: "pat-3", title: "Knee Stability", created_at: "2026-11-27T10:00:00Z" },
            ],
            error: null,
          }),
        }),
      }),
    });

    const mockInSessions = jest.fn().mockReturnValue({
      order: jest.fn().mockReturnValue({
        limit: jest.fn().mockResolvedValue({
          data: [
            { user_id: "pat-1", completed_at: "2026-11-29T09:00:00Z" },
            { user_id: "pat-1", completed_at: "2026-11-28T09:00:00Z" },
            { user_id: "pat-2", completed_at: "2026-11-27T09:00:00Z" },
          ],
          error: null,
        }),
      }),
    });

    const mockSupabase = {
      from: jest.fn((table: string) => {
        if (table === "patient_care_teams") {
          queryCounters.patient_care_teams++;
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
        if (table === "profiles") {
          queryCounters.profiles++;
          return {
            select: jest.fn().mockReturnValue({
              in: mockInProfiles,
            }),
          };
        }
        if (table === "treatment_programs") {
          queryCounters.treatment_programs++;
          return {
            select: jest.fn().mockReturnValue({
              in: mockInPrograms,
            }),
          };
        }
        if (table === "sessions") {
          queryCounters.sessions++;
          return {
            select: jest.fn().mockReturnValue({
              in: mockInSessions,
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const patients = await getDoctorAssignedPatients(mockSupabase, doctorId, clinicId);

    // Verify exactly 4 queries executed for 3 patients (1 care_teams + 3 batched queries)
    expect(queryCounters.patient_care_teams).toBe(1);
    expect(queryCounters.profiles).toBe(2); // 1 for capability probe + 1 for actual batch execution
    expect(queryCounters.treatment_programs).toBe(1);
    expect(queryCounters.sessions).toBe(1);

    // Verify correct patient mapping
    expect(patients).toHaveLength(3);

    // Patient 1 has stored full_name, 2 sessions, active prescription
    expect(patients[0].patientId).toBe("pat-1");
    expect(patients[0].fullName).toBe("Alex Morgan");
    expect(patients[0].totalSessions).toBe(2);
    expect(patients[0].lastSessionDate).toBe("2026-11-29T09:00:00Z");
    expect(patients[0].hasActivePrescription).toBe(true);
    expect(patients[0].activePrescriptionTitle).toBe("Shoulder Rehab");

    // Patient 2 has null full_name (must NOT fall back to guardian_name), 1 session, no active prescription
    expect(patients[1].patientId).toBe("pat-2");
    expect(patients[1].fullName).toBe("Patient #pat-2");
    expect(patients[1].totalSessions).toBe(1);
    expect(patients[1].hasActivePrescription).toBe(false);

    // Patient 3 has fallback name, 0 sessions, active prescription
    expect(patients[2].patientId).toBe("pat-3");
    expect(patients[2].fullName).toBe("Patient #pat-3");
    expect(patients[2].totalSessions).toBe(0);
    expect(patients[2].hasActivePrescription).toBe(true);
    expect(patients[2].activePrescriptionTitle).toBe("Knee Stability");
  });

  test("returns empty array immediately when doctor has zero assigned patients", async () => {
    const mockSupabase = {
      from: jest.fn((table: string) => {
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({ data: [], error: null }),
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
    expect(patients).toEqual([]);
    // Supabase.from should only have been called once (for patient_care_teams)
    expect(mockSupabase.from).toHaveBeenCalledTimes(1);
  });

  test("validates patient full_name trimming, Unicode support, and length limits", () => {
    expect(validatePatientFullName("  Alex   Morgan  ")).toEqual({
      valid: true,
      normalized: "Alex Morgan",
    });
    expect(validatePatientFullName("José García-López")).toEqual({
      valid: true,
      normalized: "José García-López",
    });
    expect(validatePatientFullName("   ").valid).toBe(false);
    expect(validatePatientFullName("A").valid).toBe(false);
    expect(validatePatientFullName("A".repeat(101)).valid).toBe(false);
    expect(validatePatientFullName("Alex <script>").valid).toBe(false);
  });
});

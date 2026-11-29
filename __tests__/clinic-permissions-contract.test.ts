import {
  getUserClinicContext,
  getDoctorAssignedPatients,
} from "@/lib/supabase/clinic-server";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Clinic Permissions and Access Control Contracts", () => {
  describe("getUserClinicContext", () => {
    test("returns active doctor context when membership has role 'doctor' and status 'active'", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: "mem-1",
                  role: "doctor",
                  status: "active",
                  clinic_id: "clinic-1",
                  clinics: { id: "clinic-1", name: "Main Physical Therapy Clinic" },
                },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const context = await getUserClinicContext(mockSupabase, "doc-user-123");
      expect(context.role).toBe("doctor");
      expect(context.isActivated).toBe(true);
      expect(context.clinic?.name).toBe("Main Physical Therapy Clinic");
      expect(context.migrationPending).toBeUndefined();
    });

    test("returns unactivated patient context when no membership record exists", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: null,
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const context = await getUserClinicContext(mockSupabase, "new-user-456");
      expect(context.role).toBe("patient");
      expect(context.isActivated).toBe(false);
      expect(context.clinic).toBeNull();
    });

    test("flags migrationPending: true when clinic_memberships table does not exist (42P01)", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: null,
                error: { code: "42P01", message: "relation \"clinic_memberships\" does not exist" },
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const context = await getUserClinicContext(mockSupabase, "any-user");
      expect(context.role).toBe("patient");
      expect(context.isActivated).toBe(false);
      expect(context.migrationPending).toBe(true);
    });
  });

  describe("getDoctorAssignedPatients contract", () => {
    test("queries patient_care_teams strictly scoped to doctorId and clinicId with assigned_at ordering", async () => {
      const mockOrder = jest.fn().mockResolvedValue({
        data: [
          {
            patient_id: "patient-1",
            status: "active",
            assigned_at: "2026-11-20T10:00:00Z",
          },
        ],
        error: null,
      });

      const mockEqStatus = jest.fn().mockReturnValue({ order: mockOrder });
      const mockEqClinic = jest.fn().mockReturnValue({ eq: mockEqStatus });
      const mockEqDoctor = jest.fn().mockReturnValue({ eq: mockEqClinic });
      const mockSelectCareTeams = jest.fn().mockReturnValue({ eq: mockEqDoctor });

      const mockSessionsLimit = jest.fn().mockResolvedValue({
        data: [{ completed_at: "2026-11-25T14:30:00Z" }],
      });
      const mockSessionsOrder = jest.fn().mockReturnValue({ limit: mockSessionsLimit });
      const mockSessionsEq = jest.fn().mockReturnValue({ order: mockSessionsOrder });
      const mockSessionsSelect = jest.fn().mockReturnValue({ eq: mockSessionsEq });

      const mockProfileMaybeSingle = jest.fn().mockResolvedValue({
        data: { guardian_name: "Jane Doe" },
      });
      const mockProfileEq = jest.fn().mockReturnValue({ maybeSingle: mockProfileMaybeSingle });
      const mockProfileSelect = jest.fn().mockReturnValue({ eq: mockProfileEq });

      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === "patient_care_teams") {
            return { select: mockSelectCareTeams };
          }
          if (table === "sessions") {
            return { select: mockSessionsSelect };
          }
          if (table === "profiles") {
            return { select: mockProfileSelect };
          }
          return {};
        }),
      } as unknown as SupabaseClient;

      const patients = await getDoctorAssignedPatients(
        mockSupabase,
        "doc-uuid-1",
        "clinic-uuid-1"
      );

      // Verify care teams query scoping
      expect(mockSelectCareTeams).toHaveBeenCalledWith("patient_id, status, assigned_at");
      expect(mockEqDoctor).toHaveBeenCalledWith("doctor_id", "doc-uuid-1");
      expect(mockEqClinic).toHaveBeenCalledWith("clinic_id", "clinic-uuid-1");
      expect(mockEqStatus).toHaveBeenCalledWith("status", "active");
      expect(mockOrder).toHaveBeenCalledWith("assigned_at", { ascending: false });

      // Verify results mapping
      expect(patients).toHaveLength(1);
      expect(patients[0].patientId).toBe("patient-1");
      expect(patients[0].assignedAt).toBe("2026-11-20T10:00:00Z");
      expect(patients[0].totalSessions).toBe(1);
      expect(patients[0].lastSessionDate).toBe("2026-11-25T14:30:00Z");
    });
  });
});

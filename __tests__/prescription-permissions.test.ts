import { validateDoctorPatientRelationship } from "@/lib/supabase/prescription-auth";
import { createPrescription, updatePrescription } from "@/lib/supabase/prescription-server";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Prescription Permissions and Authorization Contract", () => {
  const doctorId = "doc-uuid-111";
  const clinicId = "clinic-uuid-222";
  const patientId = "patient-uuid-333";

  describe("validateDoctorPatientRelationship", () => {
    test("authorizes when active patient_care_teams record exists for doctor and patient", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: "team-1", status: "active", clinic_id: clinicId },
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await validateDoctorPatientRelationship(
        mockSupabase,
        doctorId,
        patientId,
        clinicId
      );

      expect(result.valid).toBe(true);
      expect(result.clinicId).toBe(clinicId);
    });

    test("rejects with 403 when care team status is discharged or inactive", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: null, // query has .eq("status", "active"), so discharged returns null
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await validateDoctorPatientRelationship(
        mockSupabase,
        doctorId,
        patientId,
        clinicId
      );

      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(403);
    });
  });

  describe("createPrescription", () => {
    test("rejects prescription creation if care team link is invalid", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: null,
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await createPrescription(mockSupabase, doctorId, clinicId, {
        patientId,
        title: "Knee Rehab",
        exercises: [
          {
            exerciseId: "squats",
            targetSets: 3,
            targetRepsPerSet: 10,
            targetFrequencyPerWeek: 3,
          },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(403);
    });

    test("validates target metrics (rejects sets <= 0 or frequency <= 0)", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: "team-1", status: "active", clinic_id: clinicId },
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await createPrescription(mockSupabase, doctorId, clinicId, {
        patientId,
        title: "Knee Rehab",
        exercises: [
          {
            exerciseId: "squats",
            targetSets: 0, // invalid!
            targetRepsPerSet: 10,
            targetFrequencyPerWeek: 3,
          },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.error).toContain("Target sets must be greater than 0");
    });

    test("successfully creates program via atomic RPC when authorized", async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: { program_id: "prog-123", success: true },
          error: null,
        }),
        from: jest.fn().mockImplementation((table: string) => {
          if (table === "patient_care_teams") {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnThis(),
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { id: "team-1", status: "active", clinic_id: clinicId },
                  error: null,
                }),
              }),
            };
          }
          if (table === "treatment_programs") {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: {
                      id: "prog-123",
                      clinic_id: clinicId,
                      patient_id: patientId,
                      doctor_id: doctorId,
                      title: "Shoulder Protocol",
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
                          program_id: "prog-123",
                          exercise_id: "bicep-curl",
                          target_sets: 3,
                          target_reps_per_set: 12,
                          target_frequency_per_week: 4,
                          body_side: "bilateral",
                          rest_duration_seconds: 60,
                          clinical_notes: null,
                          order_index: 0,
                          status: "active",
                          version: 1,
                          created_at: new Date().toISOString(),
                          updated_at: new Date().toISOString(),
                        },
                      ],
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {};
        }),
      } as unknown as SupabaseClient;

      const result = await createPrescription(mockSupabase, doctorId, clinicId, {
        patientId,
        title: "Shoulder Protocol",
        exercises: [
          {
            exerciseId: "bicep-curl",
            targetSets: 3,
            targetRepsPerSet: 12,
            targetFrequencyPerWeek: 4,
          },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.program?.id).toBe("prog-123");
      expect(result.program?.exercises.length).toBe(1);
    });

    test("validates date ordering (rejects endDate < startDate)", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: "team-1", status: "active", clinic_id: clinicId },
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await createPrescription(mockSupabase, doctorId, clinicId, {
        patientId,
        title: "Knee Rehab",
        startDate: "2026-12-01",
        endDate: "2026-11-01", // Inverted date!
        exercises: [
          {
            exerciseId: "squats",
            targetSets: 3,
            targetRepsPerSet: 10,
            targetFrequencyPerWeek: 3,
          },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.error).toContain("End date cannot be before start date");
    });

    test("validates upper bounds on target metrics (rejects sets > 20 or reps > 100)", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: "team-1", status: "active", clinic_id: clinicId },
              error: null,
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await createPrescription(mockSupabase, doctorId, clinicId, {
        patientId,
        title: "Extreme Protocol",
        exercises: [
          {
            exerciseId: "squats",
            targetSets: 50, // exceeds 20!
            targetRepsPerSet: 10,
            targetFrequencyPerWeek: 3,
          },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.error).toContain("Target sets must be between 1 and 20");
    });
  });

  describe("updatePrescription", () => {
    test("rejects update when doctor does not own the prescription", async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: "prog-1",
                  doctor_id: "different-doc",
                  clinic_id: clinicId,
                },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as SupabaseClient;

      const result = await updatePrescription(
        mockSupabase,
        doctorId,
        clinicId,
        "prog-1",
        { status: "paused" }
      );

      expect(result.success).toBe(false);
      expect(result.statusCode).toBe(403);
    });
  });
});

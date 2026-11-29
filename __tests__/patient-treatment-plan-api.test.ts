jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body: any, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: async () => body,
    })),
  },
}));

import { GET } from "@/app/api/patient/treatment-plan/route";
import { requirePatient } from "@/lib/supabase/clinic-auth";
import { createClient } from "@/lib/supabase/server";

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

jest.mock("@/lib/supabase/clinic-auth", () => ({
  requirePatient: jest.fn(),
}));

describe("Patient Treatment Plan API Route (GET /api/patient/treatment-plan)", () => {
  const mockPatientId = "patient-uuid-123";
  const mockClinicId = "clinic-uuid-456";

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("rejects unauthenticated or unauthorized patient with 401/403", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: false,
      response: {
        status: 401,
        json: async () => ({ error: "Unauthorized" }),
      },
    });

    const res = await GET();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  test("returns 403 when patient is not activated in a clinic", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: true,
      context: {
        user: { id: mockPatientId, email: "patient@test.com" },
        clinicId: null,
        patientId: mockPatientId,
        isActivated: false,
      },
    });

    const res = await GET();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.isActivated).toBe(false);
    expect(body.hasPlan).toBe(false);
  });

  test("returns 200 with hasPlan: false when patient is activated but has no prescription", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: true,
      context: {
        user: { id: mockPatientId, email: "patient@test.com" },
        clinicId: mockClinicId,
        clinicName: "Elite Physio Clinic",
        patientId: mockPatientId,
        isActivated: true,
      },
    });

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "treatment_programs") {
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
    };
    (createClient as jest.Mock).mockReturnValue(mockSupabase);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasPlan).toBe(false);
    expect(body.isActivated).toBe(true);
    expect(body.program).toBeNull();
    expect(body.message).toContain("has not assigned exercises yet");
  });

  test("successfully returns active prescription when one exists", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: true,
      context: {
        user: { id: mockPatientId, email: "patient@test.com" },
        clinicId: mockClinicId,
        clinicName: "Elite Physio Clinic",
        patientId: mockPatientId,
        isActivated: true,
      },
    });

    const mockProgram = {
      id: "prog-1",
      clinic_id: mockClinicId,
      patient_id: mockPatientId,
      doctor_id: "doc-1",
      title: "ACL Recovery Phase 1",
      instructions: "Perform daily",
      start_date: "2026-01-01",
      end_date: null,
      status: "active",
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      program_exercises: [
        {
          id: "pe-1",
          program_id: "prog-1",
          exercise_id: "bodyweight-squat",
          target_sets: 3,
          target_reps_per_set: 10,
          target_frequency_per_week: 3,
          body_side: "bilateral",
          rest_duration_seconds: 60,
          clinical_notes: "Keep knees aligned",
          order_index: 0,
          status: "active",
          version: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    };

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({ data: [mockProgram], error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };
    (createClient as jest.Mock).mockReturnValue(mockSupabase);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasPlan).toBe(true);
    expect(body.program.id).toBe("prog-1");
    expect(body.exercises).toHaveLength(1);
    expect(body.exercises[0].exerciseId).toBe("bodyweight-squat");
  });

  test("handles multiple active programs gracefully without failing with PGRST116 (takes latest)", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: true,
      context: {
        user: { id: mockPatientId, email: "patient@test.com" },
        clinicId: mockClinicId,
        clinicName: "Elite Physio Clinic",
        patientId: mockPatientId,
        isActivated: true,
      },
    });

    // Simulate 2 duplicate active programs from rapid double submission
    const duplicateProgram1 = {
      id: "prog-newest",
      clinic_id: mockClinicId,
      patient_id: mockPatientId,
      doctor_id: "doc-1",
      title: "ACL Recovery Phase 1",
      instructions: "Perform daily",
      start_date: "2026-01-01",
      end_date: null,
      status: "active",
      created_at: "2026-11-29T10:00:05Z",
      program_exercises: [
        {
          id: "pe-newest",
          program_id: "prog-newest",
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

    const duplicateProgram2 = {
      id: "prog-earlier",
      clinic_id: mockClinicId,
      patient_id: mockPatientId,
      doctor_id: "doc-1",
      title: "ACL Recovery Phase 1",
      instructions: "Perform daily",
      start_date: "2026-01-01",
      end_date: null,
      status: "active",
      created_at: "2026-11-29T10:00:00Z",
      program_exercises: [
        {
          id: "pe-earlier",
          program_id: "prog-earlier",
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
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({
                      data: [duplicateProgram1, duplicateProgram2],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };
    (createClient as jest.Mock).mockReturnValue(mockSupabase);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasPlan).toBe(true);
    expect(body.program.id).toBe("prog-newest");
    expect(body.exercises[0].exerciseId).toBe("bicep-curl");
  });

  test("handles database query error cleanly without catalog fallback", async () => {
    (requirePatient as jest.Mock).mockResolvedValue({
      authorized: true,
      context: {
        user: { id: mockPatientId, email: "patient@test.com" },
        clinicId: mockClinicId,
        clinicName: "Elite Physio Clinic",
        patientId: mockPatientId,
        isActivated: true,
      },
    });

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "treatment_programs") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    order: jest.fn().mockResolvedValue({
                      data: null,
                      error: { code: "50001", message: "Connection timeout" },
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };
    (createClient as jest.Mock).mockReturnValue(mockSupabase);

    const res = await GET();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("Database error retrieving treatment plan");
    expect(body.exercises).toBeUndefined();
  });
});

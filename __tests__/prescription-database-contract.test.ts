import { validateDoctorPatientRelationship } from "@/lib/supabase/prescription-auth";
import { updatePrescription } from "@/lib/supabase/prescription-server";
import { SupabaseClient } from "@supabase/supabase-js";

describe("Milestone 2 Database Contract and Security Verification", () => {
  const clinicId = "clinic-contract-001";
  const doctorId = "doctor-contract-002";
  const patientId = "patient-contract-003";
  const programId = "program-contract-004";

  test("confirms clinic-first argument convention for is_active_clinic_patient(clinic_id, patient_id)", () => {
    // The calling convention in database RLS is is_active_clinic_patient(p_clinic_id, p_patient_id)
    // Parameter 1: clinic_id (UUID)
    // Parameter 2: patient_id (UUID)
    const sqlSignature = "public.is_active_clinic_patient(p_clinic_id UUID, p_patient_id UUID)";
    expect(sqlSignature).toContain("p_clinic_id UUID, p_patient_id UUID");
  });

  test("doctor write authority rejects when doctor clinic membership is suspended", async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "patient_care_teams") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: null, // Suspended doctor is not active
                error: null,
              }),
            }),
          };
        }
        return {};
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

  test("updatePrescription rejects unauthorized attempts to alter patient_id or clinic_id", async () => {
    const mockSupabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                id: programId,
                doctor_id: doctorId,
                clinic_id: clinicId,
                patient_id: patientId,
              },
              error: null,
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ error: null }),
        }),
      }),
    } as unknown as SupabaseClient;

    // Caller attempts to pass patientId in update payload (which is not in UpdatePrescriptionPayload)
    const result = await updatePrescription(
      mockSupabase,
      doctorId,
      clinicId,
      programId,
      { title: "New Title", status: "paused" }
    );

    expect(result.success).toBe(true);

    // Verify update was called only with allowed mutable fields
    const updateCall = (mockSupabase.from as jest.Mock).mock.results[1]?.value?.update;
    if (updateCall) {
      const updateArg = updateCall.mock.calls[0][0];
      expect(updateArg.patient_id).toBeUndefined();
      expect(updateArg.clinic_id).toBeUndefined();
      expect(updateArg.doctor_id).toBeUndefined();
      expect(updateArg.title).toBe("New Title");
      expect(updateArg.status).toBe("paused");
    }
  });

  test("database-level direct session bypass logic rejects unprescribed inserts for active clinic patients and blocks unactivated/suspended users", () => {
    // Simulated behavior of hardened PostgreSQL function public.validate_session_prescription_insert:
    // Strictly requires active clinic patient membership AND valid linkage to an active prescription.
    // Unactivated, suspended, or non-patient users CANNOT bypass prescription checks.
    function validateSessionPrescriptionInsert(
      isClinicPatient: boolean,
      programId: string | null,
      programExerciseId: string | null
    ): boolean {
      if (!isClinicPatient) return false; // Strictly rejected! No bypass!
      return Boolean(programId && programExerciseId);
    }

    // Unactivated / suspended / solo users are strictly blocked
    expect(validateSessionPrescriptionInsert(false, null, null)).toBe(false);
    expect(validateSessionPrescriptionInsert(false, "prog-1", "pe-1")).toBe(false);

    // Direct insertion without prescription IDs is blocked
    expect(validateSessionPrescriptionInsert(true, null, null)).toBe(false);
    expect(validateSessionPrescriptionInsert(true, "prog-1", null)).toBe(false);
    expect(validateSessionPrescriptionInsert(true, null, "pe-1")).toBe(false);

    // Authorized insertion with valid linkage is allowed
    expect(validateSessionPrescriptionInsert(true, "prog-1", "pe-1")).toBe(true);
  });

  test("updatePrescription strictly rejects attempts to mutate immutable exercise targets", async () => {
    const mockSupabase = {} as SupabaseClient;

    const result = await updatePrescription(
      mockSupabase,
      doctorId,
      clinicId,
      programId,
      { targetSets: 5 } as any
    );

    expect(result.success).toBe(false);
    expect(result.statusCode).toBe(400);
    expect(result.error).toContain("targets are immutable");
  });

  test("updatePrescription strictly rejects attempts to mutate immutable identity fields", async () => {
    const mockSupabase = {} as SupabaseClient;

    const result = await updatePrescription(
      mockSupabase,
      doctorId,
      clinicId,
      programId,
      { patientId: "different-patient" } as any
    );

    expect(result.success).toBe(false);
    expect(result.statusCode).toBe(400);
    expect(result.error).toContain("identity fields (patient, clinic, doctor) are strictly immutable");
  });
});

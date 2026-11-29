export type UserRole = "doctor" | "patient";

export interface Clinic {
  id: string;
  name: string;
  createdAt?: string;
}

export interface ClinicMembership {
  id: string;
  clinicId: string;
  userId: string;
  role: UserRole;
  status: "active" | "suspended" | "inactive";
  createdAt?: string;
}

export interface PatientCareTeam {
  id: string;
  clinicId: string;
  patientId: string;
  doctorId: string;
  status: "active" | "discharged" | "inactive";
  assignedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClinicActivationCode {
  id: string;
  codeHash: string;
  clinicId: string;
  doctorId: string;
  patientEmail?: string | null;
  expiresAt: string;
  redeemedAt?: string | null;
  redeemedBy?: string | null;
  redeemedByUserId?: string | null;
  createdAt: string;
}

export interface ClinicActivationAttempt {
  id: string;
  userId: string;
  codeHash: string;
  success: boolean;
  ipAddress?: string | null;
  attemptedAt: string;
}

export interface ClinicActivationRpcResponse {
  success: boolean;
  code?: string;
  error?: string;
  clinic_id?: string;
  doctor_id?: string;
  membership_status?: string;
}

export interface DoctorPatientSummary {
  patientId: string;
  patientEmail: string;
  fullName?: string | null;
  assignedAt: string;
  status: "active" | "discharged" | "inactive";
  totalSessions: number;
  lastSessionDate?: string | null;
  hasActivePrescription?: boolean;
  activePrescriptionTitle?: string | null;
}

export interface UserClinicContext {
  role: UserRole | null;
  clinic: Clinic | null;
  isActivated: boolean;
  membershipStatus?: "active" | "suspended" | "inactive" | null;
  migrationPending?: boolean;
}

export interface ActivationResult {
  success: boolean;
  message: string;
  clinicName?: string;
}

export interface GeneratedInviteResult {
  code: string;
  expiresAt: string;
  patientEmail?: string | null;
}

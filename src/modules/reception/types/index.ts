// Domain types for the Reception module. Mock-data / local-state phase —
// no backend contracts yet, but these mirror the shape a future API would use.
import type { VisitType } from "../../../shared/data/visitTypes";

export type { VisitType };
export { VISIT_TYPE_LABELS } from "../../../shared/data/visitTypes";

export type Gender = "male" | "female";

/** Minimal patient identity, captured inline while receiving a patient —
 * Reception no longer owns a full Patient Profile module. */
export interface Patient {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  nationalId: string;
  gender?: Gender;
  createdAt: string; // ISO datetime
}

export type PatientInput = Omit<Patient, "id" | "fileNumber" | "createdAt">;

/** A future visit booked from Reception. Management/configuration of the
 * appointment system itself (hours, durations, doctor schedules, visit
 * types, statuses) lives in Settings — Reception only creates bookings. */
export interface AppointmentInput {
  patientId?: string;
  patientName: string;
  phone: string;
  doctorId: string;
  date: string; // ISO date
  time: string; // "HH:mm"
  visitType: VisitType;
  reason?: string;
  notes?: string;
}

export interface Appointment extends AppointmentInput {
  id: string;
  createdAt: string;
}

/** "استقبال العيادات" — operational clinic-reception record (not a patient
 * profile): tracks a patient's reception status for today's clinic visit. */
export type ClinicReceptionStatus = "new" | "received" | "waiting" | "withDoctor" | "completed" | "cancelled";

export const CLINIC_RECEPTION_STATUS_LABELS: Record<ClinicReceptionStatus, string> = {
  new: "جديد",
  received: "تم الاستقبال",
  waiting: "في الانتظار",
  withDoctor: "مع الطبيب",
  completed: "مكتمل",
  cancelled: "ملغي",
};

export interface ClinicReceptionInput {
  patientId?: string;
  patientName: string;
  fileNumber?: string;
  phone: string;
  nationalId: string;
  doctorId: string;
  visitType: VisitType;
  receptionDate: string; // ISO date
  receptionTime: string; // "HH:mm"
  notes?: string;
}

export interface ClinicReceptionRecord extends ClinicReceptionInput {
  id: string;
  status: ClinicReceptionStatus;
  createdAt: string;
}

/** "استقبال العمليات" — operational surgery-reception record: tracks a
 * patient's reception/readiness status for a scheduled operation. */
export type SurgeryReceptionStatus =
  | "scheduled" | "arrived" | "preparing" | "readyForSurgery"
  | "inOperatingRoom" | "completed" | "dischargedFromOperations" | "cancelled";

export const SURGERY_RECEPTION_STATUS_LABELS: Record<SurgeryReceptionStatus, string> = {
  scheduled: "مجدولة",
  arrived: "وصل المريض",
  preparing: "قيد التجهيز",
  readyForSurgery: "جاهز للعملية",
  inOperatingRoom: "داخل غرفة العمليات",
  completed: "انتهت العملية",
  dischargedFromOperations: "خرج من العمليات",
  cancelled: "ملغي",
};

export interface SurgeryReceptionInput {
  patientId?: string;
  patientName: string;
  fileNumber?: string;
  phone: string;
  surgeryType: string;
  surgeonId: string;
  department: string;
  surgeryDate: string; // ISO date
  surgeryTime: string; // "HH:mm"
  notes?: string;
}

export interface SurgeryReceptionRecord extends SurgeryReceptionInput {
  id: string;
  status: SurgeryReceptionStatus;
  arrivalTime?: string; // ISO datetime
  createdAt: string;
}

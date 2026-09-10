// Domain types for the Reception module. Mock-data / local-state phase —
// no backend contracts yet, but these mirror the shape a future API would use.

export type Gender = "male" | "female";
export type MaritalStatus = "single" | "married" | "divorced" | "widowed";

export interface Patient {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  phoneAlt?: string;
  nationalId: string;
  birthDate: string; // ISO date (yyyy-mm-dd)
  gender: Gender;
  maritalStatus?: MaritalStatus;
  email?: string;
  address?: string;
  insuranceProvider?: string;
  notes?: string;
  lastVisit?: string; // ISO date
  lastDoctorId?: string;
  createdAt: string; // ISO datetime
}

/** Fields collected by the "register new patient" form. */
export type PatientInput = Omit<Patient, "id" | "fileNumber" | "createdAt" | "lastVisit" | "lastDoctorId">;

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
}

export type VisitType = "new" | "followup" | "consultation" | "emergency";

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  new: "كشف جديد",
  followup: "متابعة",
  consultation: "استشارة",
  emergency: "طوارئ",
};

export type AppointmentStatus =
  | "confirmed" | "arrived" | "waiting" | "withDoctor" | "completed" | "cancelled" | "noShow";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  confirmed: "مؤكد",
  arrived: "حضر",
  waiting: "في الانتظار",
  withDoctor: "مع الطبيب",
  completed: "مكتمل",
  cancelled: "ملغي",
  noShow: "لم يحضر",
};

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  date: string; // ISO date
  time: string; // "HH:mm"
  visitType: VisitType;
  reason?: string;
  notes?: string;
  status: AppointmentStatus;
  arrivedAt?: string; // ISO datetime
  createdAt: string; // ISO datetime
}

/** Fields collected by the "book appointment" form. */
export interface AppointmentInput {
  patientId: string;
  doctorId: string;
  date: string;
  time: string;
  visitType: VisitType;
  reason?: string;
  notes?: string;
}

export type QueueStatus = "waiting" | "called" | "withDoctor" | "postponed" | "cancelled";

export const QUEUE_STATUS_LABELS: Record<QueueStatus, string> = {
  waiting: "في الانتظار",
  called: "تم الاستدعاء",
  withDoctor: "مع الطبيب",
  postponed: "مؤجل",
  cancelled: "ملغي",
};

export interface WaitingQueueItem {
  id: string;
  order: number;
  patientId: string;
  doctorId: string;
  appointmentId?: string;
  arrivedAt: string; // ISO datetime
  status: QueueStatus;
}

// Domain types for the Reception module. Mock-data / local-state phase —
// no backend contracts yet, but these mirror the shape a future API would use.
import type { VisitType } from "../../../shared/data/visitTypes";
import type { ContractTerms } from "../../../shared/data/contracts";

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

/** خدمة مقدمة في زيارة: لقطة من الدليل وقت الإضافة (الاسم والسعر والضريبة) فلا تتأثر الزيارة بتغيير الدليل لاحقًا. */
export interface VisitServiceLine {
  id: string;
  serviceId: string;
  code: string;
  name: string;
  /** سعر الوحدة وقت الإضافة (حسب الفئة السعرية للزيارة). */
  price: number;
  qty: number;
  /** خصم على إجمالي السطر (قيمة). */
  discount: number;
  vatPct: number;
  /** السعر المفتوح فقط يسمح بتعديل السعر من الاستقبال. */
  priceNature: "fixed" | "open";
}

/** دفعة مسددة من المريض على زيارة — تُضاف فقط ولا تُعدَّل ولا تُحذف. */
export interface VisitPayment {
  id: string;
  amount: number;
  /** ISO datetime. */
  at: string;
  /** اسم المستخدم الذي استلم الدفعة. */
  by: string;
  method: "cash";
}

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
  /** بيانات إضافية من شاشة الاستقبال (اختيارية) */
  gender?: string; nationality?: string; whatsapp?: string; dob?: string; religion?: string;
  governorate?: string; area?: string; age?: string; address?: string;
  invoiceNo?: string; invoiceDate?: string; advance?: string;
  /** كود الزيارة التلقائي (مثال: V-20261116-004) */
  visitCode?: string;
  /** رقم الدور (تسلسل ثابت لليوم) */
  queueNo?: number;
  /** التعاقد والفئة السعرية المختارين للزيارة (معرّفات من الإعدادات). */
  contractId?: string;
  priceCategoryId?: string;
  /** لقطة من شروط التعاقد وقت التسجيل؛ غيابها = مريض كاش (حصة المريض 100%). */
  contractTerms?: ContractTerms | null;
  /** خدمات الزيارة ومدفوعاتها (الحساب المالي يُحسب منهما). */
  services?: VisitServiceLine[];
  payments?: VisitPayment[];
}

export interface ClinicReceptionRecord extends ClinicReceptionInput {
  id: string;
  status: ClinicReceptionStatus;
  /** Whether the visit has been paid for — drives the payment dot in the
   * reception queue. Missing means "not paid yet". */
  paid?: boolean;
  createdAt: string;
  /** وقت دخول المريض = لحظة تسجيل الاستقبال فعليًا (ISO). يُحفظ تلقائيًا ولا يتغير بعد ذلك. */
  enteredAt?: string;
  /** اسم المستخدم الذي سجّل الاستقبال (من حساب الدخول) — لا يتغير بتعديل الزيارة لاحقًا. */
  registeredBy?: string;
  /** اسم الدخول (username) للمستخدم المسجِّل. */
  registeredByUsername?: string;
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

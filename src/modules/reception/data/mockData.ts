import type { Appointment, ClinicReceptionRecord, Patient, SurgeryReceptionRecord } from "../types";

/** Today's date as an ISO date string (yyyy-mm-dd), computed at load time so
 * the demo data always represents "today" regardless of when the app opens. */
export const TODAY = new Date().toISOString().slice(0, 10);

export const SURGERY_TYPES = ["استئصال الزائدة الدودية", "منظار المرارة", "جراحة الغضروف", "عملية اللوز", "قسطرة قلبية"];

export const OPERATING_DEPARTMENTS = ["غرفة عمليات 1", "غرفة عمليات 2", "غرفة عمليات 3", "قسم القلب"];

export const PATIENTS: Patient[] = [
  { id: "p1", fileNumber: "10001", fullName: "أحمد محمد علي", phone: "01001234567", nationalId: "29005011234567", gender: "male", createdAt: "2024-02-10T09:00:00" },
  { id: "p2", fileNumber: "10002", fullName: "سارة إبراهيم حسن", phone: "01112345678", nationalId: "29511022345678", gender: "female", createdAt: "2024-03-05T10:30:00" },
  { id: "p3", fileNumber: "10003", fullName: "محمد سعيد عبد الله", phone: "01223456789", nationalId: "28808033456789", gender: "male", createdAt: "2024-01-18T08:15:00" },
  { id: "p4", fileNumber: "10004", fullName: "منى عبد الرحمن", phone: "01034567890", nationalId: "29702154567890", gender: "female", createdAt: "2024-05-22T11:45:00" },
  { id: "p5", fileNumber: "10005", fullName: "يوسف كريم فتحي", phone: "01145678901", nationalId: "31509125678901", gender: "male", createdAt: "2024-06-30T13:20:00" },
  { id: "p6", fileNumber: "10006", fullName: "فاطمة الزهراء أحمد", phone: "01256789012", nationalId: "30003216789012", gender: "female", createdAt: "2024-07-14T09:50:00" },
];

export const CLINIC_RECEPTIONS: ClinicReceptionRecord[] = [
  {
    id: "cr1", patientId: "p1", patientName: "أحمد محمد علي", fileNumber: "10001", phone: "01001234567",
    nationalId: "29005011234567", doctorId: "d1", visitType: "followup",
    receptionDate: TODAY, receptionTime: "09:00", status: "completed", paid: true, createdAt: `${TODAY}T07:00:00`,
  },
  {
    id: "cr2", patientId: "p3", patientName: "محمد سعيد عبد الله", fileNumber: "10003", phone: "01223456789",
    nationalId: "28808033456789", doctorId: "d3", visitType: "consultation",
    receptionDate: TODAY, receptionTime: "10:00", status: "withDoctor", paid: true, createdAt: `${TODAY}T07:05:00`,
  },
  {
    id: "cr3", patientId: "p5", patientName: "يوسف كريم فتحي", fileNumber: "10005", phone: "01145678901",
    nationalId: "31509125678901", doctorId: "d5", visitType: "new",
    receptionDate: TODAY, receptionTime: "10:30", status: "waiting", paid: false, createdAt: `${TODAY}T07:10:00`,
  },
  {
    id: "cr4", patientName: "خالد نبيل عزت", fileNumber: "10007", phone: "01067891234",
    nationalId: "29011223344556", doctorId: "d2", visitType: "new",
    receptionDate: TODAY, receptionTime: "11:15", status: "new", createdAt: `${TODAY}T07:20:00`,
  },
];

export const SURGERY_RECEPTIONS: SurgeryReceptionRecord[] = [
  {
    id: "sr1", patientId: "p2", patientName: "سارة إبراهيم حسن", fileNumber: "10002", phone: "01112345678",
    surgeryType: "منظار المرارة", surgeonId: "d3", department: "غرفة عمليات 1",
    surgeryDate: TODAY, surgeryTime: "09:30", status: "inOperatingRoom",
    arrivalTime: `${TODAY}T08:30:00`, createdAt: `${TODAY}T07:00:00`,
  },
  {
    id: "sr2", patientId: "p4", patientName: "منى عبد الرحمن", fileNumber: "10004", phone: "01034567890",
    surgeryType: "استئصال الزائدة الدودية", surgeonId: "d3", department: "غرفة عمليات 2",
    surgeryDate: TODAY, surgeryTime: "12:00", status: "preparing",
    arrivalTime: `${TODAY}T10:45:00`, createdAt: `${TODAY}T07:10:00`,
  },
  {
    id: "sr3", patientName: "إسلام رمزي فؤاد", fileNumber: "10008", phone: "01278901234",
    surgeryType: "عملية اللوز", surgeonId: "d5", department: "غرفة عمليات 3",
    surgeryDate: TODAY, surgeryTime: "14:00", status: "scheduled", createdAt: `${TODAY}T07:15:00`,
  },
];

export const SEED_APPOINTMENTS: Appointment[] = [
  {
    id: "a1", patientId: "p2", patientName: "سارة إبراهيم حسن", phone: "01112345678",
    doctorId: "d2", date: TODAY, time: "11:00", visitType: "followup", reason: "متابعة حمل",
    createdAt: `${TODAY}T07:15:00`,
  },
  {
    id: "a2", patientId: "p4", patientName: "منى عبد الرحمن", phone: "01034567890",
    doctorId: "d4", date: TODAY, time: "11:30", visitType: "consultation", reason: "حساسية جلدية",
    createdAt: `${TODAY}T07:20:00`,
  },
  {
    id: "a3", patientId: "p6", patientName: "فاطمة الزهراء أحمد", phone: "01256789012",
    doctorId: "d2", date: TODAY, time: "12:30", visitType: "new", reason: "كشف نساء",
    createdAt: `${TODAY}T07:25:00`,
  },
];

import type { Appointment, Doctor, Patient, WaitingQueueItem } from "../types";

/** Today's date as an ISO date string (yyyy-mm-dd), computed at load time so the
 * demo data always represents "today" regardless of when the app is opened. */
export const TODAY = new Date().toISOString().slice(0, 10);

export const DOCTORS: Doctor[] = [
  { id: "d1", name: "د. أحمد سامي", specialty: "باطنة عامة" },
  { id: "d2", name: "د. منى الشريف", specialty: "نساء وتوليد" },
  { id: "d3", name: "د. كريم عادل", specialty: "عظام" },
  { id: "d4", name: "د. سارة يوسف", specialty: "جلدية" },
  { id: "d5", name: "د. محمود فتحي", specialty: "أطفال" },
];

export const PATIENTS: Patient[] = [
  {
    id: "p1", fileNumber: "10001", fullName: "أحمد محمد علي", phone: "01001234567",
    nationalId: "29005011234567", birthDate: "1990-05-01", gender: "male",
    maritalStatus: "married", email: "ahmed.ali@example.com", address: "المعادي، القاهرة",
    insuranceProvider: "تأمين صحي شامل", lastVisit: TODAY, lastDoctorId: "d1",
    createdAt: "2024-02-10T09:00:00",
  },
  {
    id: "p2", fileNumber: "10002", fullName: "سارة إبراهيم حسن", phone: "01112345678",
    nationalId: "29511022345678", birthDate: "1995-11-02", gender: "female",
    maritalStatus: "single", email: "sara.h@example.com", address: "مدينة نصر، القاهرة",
    insuranceProvider: undefined, lastVisit: "2024-11-20", lastDoctorId: "d2",
    createdAt: "2024-03-05T10:30:00",
  },
  {
    id: "p3", fileNumber: "10003", fullName: "محمد سعيد عبد الله", phone: "01223456789",
    nationalId: "28808033456789", birthDate: "1988-08-03", gender: "male",
    maritalStatus: "married", address: "الدقي، الجيزة",
    insuranceProvider: "مصر للتأمين", lastVisit: TODAY, lastDoctorId: "d3",
    createdAt: "2024-01-18T08:15:00",
  },
  {
    id: "p4", fileNumber: "10004", fullName: "منى عبد الرحمن", phone: "01034567890",
    nationalId: "29702154567890", birthDate: "1997-02-15", gender: "female",
    maritalStatus: "single", email: "mona.ar@example.com", address: "6 أكتوبر، الجيزة",
    lastVisit: "2025-01-10", lastDoctorId: "d4",
    createdAt: "2024-05-22T11:45:00",
  },
  {
    id: "p5", fileNumber: "10005", fullName: "يوسف كريم فتحي", phone: "01145678901",
    nationalId: "31509125678901", birthDate: "2015-09-12", gender: "male",
    address: "حلوان، القاهرة", insuranceProvider: "تأمين صحي شامل",
    lastVisit: TODAY, lastDoctorId: "d5",
    createdAt: "2024-06-30T13:20:00",
  },
  {
    id: "p6", fileNumber: "10006", fullName: "فاطمة الزهراء أحمد", phone: "01256789012",
    nationalId: "30003216789012", birthDate: "2000-03-21", gender: "female",
    maritalStatus: "single", email: "fatma.z@example.com", address: "الزمالك، القاهرة",
    lastVisit: "2024-12-02", lastDoctorId: "d2",
    createdAt: "2024-07-14T09:50:00",
  },
];

export const APPOINTMENTS: Appointment[] = [
  {
    id: "a1", patientId: "p1", doctorId: "d1", date: TODAY, time: "09:00",
    visitType: "followup", reason: "متابعة ضغط الدم", status: "completed",
    arrivedAt: `${TODAY}T08:55:00`, createdAt: `${TODAY}T07:00:00`,
  },
  {
    id: "a2", patientId: "p3", doctorId: "d3", date: TODAY, time: "10:00",
    visitType: "consultation", reason: "ألم في الركبة", status: "withDoctor",
    arrivedAt: `${TODAY}T09:50:00`, createdAt: `${TODAY}T07:05:00`,
  },
  {
    id: "a3", patientId: "p5", doctorId: "d5", date: TODAY, time: "10:30",
    visitType: "new", reason: "كشف عام", status: "waiting",
    arrivedAt: `${TODAY}T10:10:00`, createdAt: `${TODAY}T07:10:00`,
  },
  {
    id: "a4", patientId: "p2", doctorId: "d2", date: TODAY, time: "11:00",
    visitType: "followup", reason: "متابعة حمل", status: "confirmed",
    createdAt: `${TODAY}T07:15:00`,
  },
  {
    id: "a5", patientId: "p4", doctorId: "d4", date: TODAY, time: "11:30",
    visitType: "consultation", reason: "حساسية جلدية", status: "confirmed",
    createdAt: `${TODAY}T07:20:00`,
  },
  {
    id: "a6", patientId: "p6", doctorId: "d2", date: TODAY, time: "12:00",
    visitType: "new", reason: "كشف نساء", status: "cancelled",
    createdAt: `${TODAY}T07:25:00`,
  },
];

export const WAITING_QUEUE: WaitingQueueItem[] = [
  { id: "q1", order: 1, patientId: "p3", doctorId: "d3", appointmentId: "a2", arrivedAt: `${TODAY}T09:50:00`, status: "withDoctor" },
  { id: "q2", order: 2, patientId: "p5", doctorId: "d5", appointmentId: "a3", arrivedAt: `${TODAY}T10:10:00`, status: "waiting" },
];

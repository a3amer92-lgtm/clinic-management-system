import { createContext, useContext, useState, type ReactNode } from "react";
import { DOCTORS as SEED_DOCTORS, type Doctor } from "../../../shared/data/doctors";
import { CLINIC_RECEPTIONS, PATIENTS, SEED_APPOINTMENTS, SURGERY_RECEPTIONS } from "../data/mockData";
import type {
  Appointment, AppointmentInput, ClinicReceptionInput, ClinicReceptionRecord,
  ClinicReceptionStatus, Patient, SurgeryReceptionInput, SurgeryReceptionRecord,
  SurgeryReceptionStatus,
} from "../types";

interface ReceptionDataValue {
  patients: Patient[];
  doctors: Doctor[];
  addDoctor: (name: string, specialty: string) => Doctor;
  getPatientById: (id: string) => Patient | undefined;
  searchPatients: (query: string) => Patient[];

  appointments: Appointment[];
  bookAppointment: (input: AppointmentInput) => Appointment;
  cancelAppointment: (id: string) => void;

  clinicReceptions: ClinicReceptionRecord[];
  addClinicReception: (input: ClinicReceptionInput) => ClinicReceptionRecord;
  updateClinicReceptionStatus: (id: string, status: ClinicReceptionStatus) => void;

  surgeryReceptions: SurgeryReceptionRecord[];
  addSurgeryReception: (input: SurgeryReceptionInput) => SurgeryReceptionRecord;
  updateSurgeryReceptionStatus: (id: string, status: SurgeryReceptionStatus) => void;
}

const ReceptionDataContext = createContext<ReceptionDataValue | null>(null);

function nowIso() {
  return new Date().toISOString();
}

export function ReceptionDataProvider({ children }: { children: ReactNode }) {
  const [patients, setPatients] = useState<Patient[]>(PATIENTS);
  const [doctors, setDoctors] = useState<Doctor[]>(SEED_DOCTORS);
  const [appointments, setAppointments] = useState<Appointment[]>(SEED_APPOINTMENTS);
  const [clinicReceptions, setClinicReceptions] = useState<ClinicReceptionRecord[]>(CLINIC_RECEPTIONS);
  const [surgeryReceptions, setSurgeryReceptions] = useState<SurgeryReceptionRecord[]>(SURGERY_RECEPTIONS);

  function addDoctor(name: string, specialty: string): Doctor {
    const doctor: Doctor = { id: `d${Date.now()}`, name, specialty };
    setDoctors((prev) => [...prev, doctor]);
    return doctor;
  }

  function getPatientById(id: string) {
    return patients.find((p) => p.id === id);
  }

  function searchPatients(query: string): Patient[] {
    const q = query.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) =>
      p.fullName.toLowerCase().includes(q) || p.fileNumber.includes(q) || p.phone.includes(q) || p.nationalId.includes(q)
    );
  }

  /** Ensures a lightweight Patient record exists for a name/phone/nationalId
   * combo typed inline on a reception form, so future searches find them. */
  function ensurePatient(patientId: string | undefined, fullName: string, phone: string, nationalId?: string): string | undefined {
    if (patientId) return patientId;
    const existing = patients.find((p) => p.phone === phone && p.fullName === fullName);
    if (existing) return existing.id;
    if (!fullName || !phone) return undefined;
    const maxFile = patients.reduce((max, p) => Math.max(max, Number(p.fileNumber) || 0), 10000);
    const patient: Patient = {
      id: `p${Date.now()}`, fileNumber: String(maxFile + 1), fullName, phone,
      nationalId: nationalId ?? "", createdAt: nowIso(),
    };
    setPatients((prev) => [patient, ...prev]);
    return patient.id;
  }

  function bookAppointment(input: AppointmentInput): Appointment {
    const patientId = ensurePatient(input.patientId, input.patientName, input.phone);
    const appointment: Appointment = { ...input, patientId, id: `a${Date.now()}`, createdAt: nowIso() };
    setAppointments((prev) => [...prev, appointment]);
    return appointment;
  }

  function cancelAppointment(id: string) {
    setAppointments((prev) => prev.filter((a) => a.id !== id));
  }

  function addClinicReception(input: ClinicReceptionInput): ClinicReceptionRecord {
    const patientId = ensurePatient(input.patientId, input.patientName, input.phone, input.nationalId);
    const record: ClinicReceptionRecord = {
      ...input, patientId, id: `cr${Date.now()}`, status: "new", createdAt: nowIso(),
    };
    setClinicReceptions((prev) => [record, ...prev]);
    return record;
  }

  function updateClinicReceptionStatus(id: string, status: ClinicReceptionStatus) {
    setClinicReceptions((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  function addSurgeryReception(input: SurgeryReceptionInput): SurgeryReceptionRecord {
    const patientId = ensurePatient(input.patientId, input.patientName, input.phone);
    const record: SurgeryReceptionRecord = {
      ...input, patientId, id: `sr${Date.now()}`, status: "scheduled", createdAt: nowIso(),
    };
    setSurgeryReceptions((prev) => [record, ...prev]);
    return record;
  }

  function updateSurgeryReceptionStatus(id: string, status: SurgeryReceptionStatus) {
    setSurgeryReceptions((prev) =>
      prev.map((r) => (r.id === id
        ? { ...r, status, arrivalTime: status === "arrived" && !r.arrivalTime ? nowIso() : r.arrivalTime }
        : r))
    );
  }

  const value: ReceptionDataValue = {
    patients, doctors, addDoctor, getPatientById, searchPatients,
    appointments, bookAppointment, cancelAppointment,
    clinicReceptions, addClinicReception, updateClinicReceptionStatus,
    surgeryReceptions, addSurgeryReception, updateSurgeryReceptionStatus,
  };

  return <ReceptionDataContext.Provider value={value}>{children}</ReceptionDataContext.Provider>;
}

export function useReceptionData() {
  const ctx = useContext(ReceptionDataContext);
  if (!ctx) throw new Error("useReceptionData must be used within ReceptionDataProvider");
  return ctx;
}

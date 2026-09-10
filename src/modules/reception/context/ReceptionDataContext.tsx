import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { APPOINTMENTS, DOCTORS, PATIENTS, TODAY, WAITING_QUEUE } from "../data/mockData";
import type {
  Appointment, AppointmentInput, AppointmentStatus, Doctor, Patient, PatientInput,
  QueueStatus, WaitingQueueItem,
} from "../types";

interface ReceptionStats {
  todaysPatients: number;
  todaysAppointments: number;
  waitingCount: number;
  arrivedCount: number;
  remainingCount: number;
  needsActionCount: number;
}

interface ReceptionDataValue {
  patients: Patient[];
  doctors: Doctor[];
  appointments: Appointment[];
  waitingQueue: WaitingQueueItem[];
  stats: ReceptionStats;

  selectedPatientId: string | null;
  setSelectedPatientId: (id: string | null) => void;

  getPatientById: (id: string) => Patient | undefined;
  getDoctorById: (id: string) => Doctor | undefined;
  searchPatients: (query: string) => Patient[];
  addPatient: (input: PatientInput) => Patient;

  todaysAppointmentsList: Appointment[];
  bookAppointment: (input: AppointmentInput) => Appointment;
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  checkInAppointment: (id: string) => void;

  addToQueue: (patientId: string, doctorId: string, appointmentId?: string) => WaitingQueueItem;
  updateQueueStatus: (id: string, status: QueueStatus) => void;
  postponeQueueItem: (id: string) => void;
}

const ReceptionDataContext = createContext<ReceptionDataValue | null>(null);

function nowIso() {
  return new Date().toISOString();
}

export function ReceptionDataProvider({ children }: { children: ReactNode }) {
  const [patients, setPatients] = useState<Patient[]>(PATIENTS);
  const [appointments, setAppointments] = useState<Appointment[]>(APPOINTMENTS);
  const [waitingQueue, setWaitingQueue] = useState<WaitingQueueItem[]>(WAITING_QUEUE);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  function getPatientById(id: string) {
    return patients.find((p) => p.id === id);
  }

  function getDoctorById(id: string) {
    return DOCTORS.find((d) => d.id === id);
  }

  function searchPatients(query: string): Patient[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return patients.filter((p) =>
      p.fullName.toLowerCase().includes(q) ||
      p.fileNumber.includes(q) ||
      p.phone.includes(q) ||
      p.nationalId.includes(q)
    );
  }

  function addPatient(input: PatientInput): Patient {
    const maxFile = patients.reduce((max, p) => Math.max(max, Number(p.fileNumber) || 0), 10000);
    const patient: Patient = {
      ...input,
      id: `p${Date.now()}`,
      fileNumber: String(maxFile + 1),
      createdAt: nowIso(),
    };
    setPatients((prev) => [patient, ...prev]);
    return patient;
  }

  function bookAppointment(input: AppointmentInput): Appointment {
    const appointment: Appointment = {
      ...input,
      id: `a${Date.now()}`,
      status: "confirmed",
      createdAt: nowIso(),
    };
    setAppointments((prev) => [...prev, appointment]);
    return appointment;
  }

  function updateAppointmentStatus(id: string, status: AppointmentStatus) {
    setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
  }

  function addToQueue(patientId: string, doctorId: string, appointmentId?: string): WaitingQueueItem {
    let created!: WaitingQueueItem;
    setWaitingQueue((prev) => {
      const nextOrder = prev.reduce((max, q) => Math.max(max, q.order), 0) + 1;
      created = {
        id: `q${Date.now()}`,
        order: nextOrder,
        patientId,
        doctorId,
        appointmentId,
        arrivedAt: nowIso(),
        status: "waiting",
      };
      return [...prev, created];
    });
    return created;
  }

  function checkInAppointment(id: string) {
    const appointment = appointments.find((a) => a.id === id);
    if (!appointment) return;
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: "arrived", arrivedAt: nowIso() } : a))
    );
    addToQueue(appointment.patientId, appointment.doctorId, appointment.id);
  }

  function updateQueueStatus(id: string, status: QueueStatus) {
    setWaitingQueue((prev) => prev.map((q) => (q.id === id ? { ...q, status } : q)));
    if (status === "withDoctor") {
      const item = waitingQueue.find((q) => q.id === id);
      if (item?.appointmentId) updateAppointmentStatus(item.appointmentId, "withDoctor");
    }
  }

  function postponeQueueItem(id: string) {
    setWaitingQueue((prev) => {
      const nextOrder = prev.reduce((max, q) => Math.max(max, q.order), 0) + 1;
      return prev.map((q) => (q.id === id ? { ...q, status: "postponed", order: nextOrder } : q));
    });
  }

  const todaysAppointmentsList = useMemo(
    () => appointments.filter((a) => a.date === TODAY).sort((a, b) => a.time.localeCompare(b.time)),
    [appointments]
  );

  const stats: ReceptionStats = useMemo(() => {
    const todaysPatients = new Set(todaysAppointmentsList.map((a) => a.patientId)).size;
    const arrivedCount = todaysAppointmentsList.filter((a) =>
      a.status === "arrived" || a.status === "withDoctor" || a.status === "completed"
    ).length;
    const remainingCount = todaysAppointmentsList.filter((a) => a.status === "confirmed").length;
    const waitingCount = waitingQueue.filter((q) => q.status === "waiting").length;
    const needsActionCount = waitingQueue.filter((q) => q.status === "waiting" || q.status === "postponed").length;

    return {
      todaysPatients,
      todaysAppointments: todaysAppointmentsList.length,
      waitingCount,
      arrivedCount,
      remainingCount,
      needsActionCount,
    };
  }, [todaysAppointmentsList, waitingQueue]);

  const value: ReceptionDataValue = {
    patients, doctors: DOCTORS, appointments, waitingQueue, stats,
    selectedPatientId, setSelectedPatientId,
    getPatientById, getDoctorById, searchPatients, addPatient,
    todaysAppointmentsList, bookAppointment, updateAppointmentStatus, checkInAppointment,
    addToQueue, updateQueueStatus, postponeQueueItem,
  };

  return <ReceptionDataContext.Provider value={value}>{children}</ReceptionDataContext.Provider>;
}

export function useReceptionData() {
  const ctx = useContext(ReceptionDataContext);
  if (!ctx) throw new Error("useReceptionData must be used within ReceptionDataProvider");
  return ctx;
}

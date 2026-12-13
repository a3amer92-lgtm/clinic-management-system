import Modal from "./Modal";
import { useReceptionData } from "../context/ReceptionDataContext";
import { CheckCircle2 } from "lucide-react";

interface CheckInModalProps {
  onClose: () => void;
}

export default function CheckInModal({ onClose }: CheckInModalProps) {
  const { todaysAppointmentsList, patients, doctors, checkInAppointment } = useReceptionData();
  const pending = todaysAppointmentsList.filter((a) => a.status === "confirmed");

  function patientName(id: string) {
    return patients.find((p) => p.id === id)?.fullName ?? "—";
  }
  function doctorName(id: string) {
    return doctors.find((d) => d.id === id)?.name ?? "—";
  }

  return (
    <Modal title="تسجيل وصول مريض" onClose={onClose} widthClass="max-w-md">
      {pending.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-8">لا يوجد مرضى بانتظار تسجيل الوصول حاليًا</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {pending.map((a) => (
            <li key={a.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-slate-800">{patientName(a.patientId)}</p>
                <p className="text-xs text-slate-400">{a.time} — {doctorName(a.doctorId)}</p>
              </div>
              <button
                onClick={() => checkInAppointment(a.id)}
                className="flex items-center gap-1.5 text-xs font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg px-3 py-1.5 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> تسجيل الوصول
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

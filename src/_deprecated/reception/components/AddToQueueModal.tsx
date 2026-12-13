import { useState } from "react";
import Modal from "./Modal";
import { useReceptionData } from "../context/ReceptionDataContext";

interface AddToQueueModalProps {
  onClose: () => void;
  onAdded: () => void;
}

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";

export default function AddToQueueModal({ onClose, onAdded }: AddToQueueModalProps) {
  const { patients, doctors, addToQueue } = useReceptionData();
  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [error, setError] = useState("");

  function handleAdd() {
    if (!patientId || !doctorId) {
      setError("يرجى اختيار المريض والطبيب");
      return;
    }
    addToQueue(patientId, doctorId);
    onAdded();
  }

  return (
    <Modal title="إضافة إلى قائمة الانتظار" onClose={onClose} widthClass="max-w-md">
      <div className="flex flex-col gap-4">
        <div>
          <label className={labelClass}>المريض *</label>
          <select className={inputClass} value={patientId} onChange={(e) => setPatientId(e.target.value)}>
            <option value="">— اختر المريض —</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>{p.fullName} — ملف {p.fileNumber}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>الطبيب *</label>
          <select className={inputClass} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">— اختر الطبيب —</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name} — {d.specialty}</option>
            ))}
          </select>
        </div>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          <button onClick={handleAdd} className="bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            إضافة للقائمة
          </button>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors mr-auto">
            إلغاء
          </button>
        </div>
      </div>
    </Modal>
  );
}

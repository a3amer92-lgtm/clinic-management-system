import { useState } from "react";
import { CheckCircle2, Stethoscope } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { TODAY } from "../data/mockData";
import { VISIT_TYPE_LABELS, type VisitType } from "../types";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";

export default function VisitPage() {
  const { patients, doctors, selectedPatientId, bookAppointment, checkInAppointment } = useReceptionData();

  const [patientId, setPatientId] = useState(selectedPatientId ?? "");
  const [doctorId, setDoctorId] = useState("");
  const [visitType, setVisitType] = useState<VisitType>("new");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState(false);

  function nowTime() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function handleSubmit() {
    const e: Record<string, string> = {};
    if (!patientId) e.patientId = "اختر المريض";
    if (!doctorId) e.doctorId = "اختر الطبيب";
    setErrors(e);
    if (Object.keys(e).length) return;

    const appointment = bookAppointment({ patientId, doctorId, date: TODAY, time: nowTime(), visitType, reason });
    checkInAppointment(appointment.id);
    setSuccess(true);
  }

  function reset() {
    setSuccess(false);
    setPatientId(""); setDoctorId(""); setVisitType("new"); setReason("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">تسجيل زيارة</h1>
        <p className="text-sm text-slate-500 mt-0.5">تسجيل زيارة فورية (بدون موعد مسبق) وإضافة المريض مباشرة لقائمة الانتظار</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-lg">
        {success ? (
          <div className="flex flex-col items-center text-center gap-3 py-6">
            <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-primary-700" />
            </div>
            <h4 className="font-semibold text-slate-800">تم تسجيل الزيارة وإضافة المريض لقائمة الانتظار</h4>
            <button onClick={reset} className="mt-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
              تسجيل زيارة أخرى
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <label className={labelClass}>المريض *</label>
              <select className={inputClass} value={patientId} onChange={(e) => setPatientId(e.target.value)}>
                <option value="">— اختر المريض —</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.fullName} — ملف {p.fileNumber}</option>
                ))}
              </select>
              {errors.patientId && <p className={errorClass}>{errors.patientId}</p>}
            </div>

            <div>
              <label className={labelClass}>الطبيب *</label>
              <select className={inputClass} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                <option value="">— اختر الطبيب —</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} — {d.specialty}</option>
                ))}
              </select>
              {errors.doctorId && <p className={errorClass}>{errors.doctorId}</p>}
            </div>

            <div>
              <label className={labelClass}>نوع الزيارة</label>
              <select className={inputClass} value={visitType} onChange={(e) => setVisitType(e.target.value as VisitType)}>
                {Object.entries(VISIT_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>سبب الزيارة</label>
              <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="اختياري" />
            </div>

            <button
              onClick={handleSubmit}
              className="flex items-center justify-center gap-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors mt-2"
            >
              <Stethoscope className="w-4 h-4" /> تسجيل الزيارة
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

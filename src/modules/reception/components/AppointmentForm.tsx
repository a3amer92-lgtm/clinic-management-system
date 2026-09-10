import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { TODAY } from "../data/mockData";
import type { Appointment, VisitType } from "../types";
import { VISIT_TYPE_LABELS } from "../types";

interface AppointmentFormProps {
  initialPatientId?: string;
  onBooked: (appointment: Appointment) => void;
  onCancel?: () => void;
}

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";

export default function AppointmentForm({ initialPatientId, onBooked, onCancel }: AppointmentFormProps) {
  const { patients, doctors, bookAppointment } = useReceptionData();

  const [patientId, setPatientId] = useState(initialPatientId ?? "");
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(TODAY);
  const [time, setTime] = useState("");
  const [visitType, setVisitType] = useState<VisitType>("new");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successAppointment, setSuccessAppointment] = useState<Appointment | null>(null);

  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!patientId) e.patientId = "اختر المريض";
    if (!doctorId) e.doctorId = "اختر الطبيب";
    if (!date) e.date = "التاريخ مطلوب";
    if (!time) e.time = "الوقت مطلوب";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    const appointment = bookAppointment({ patientId, doctorId, date, time, visitType, reason, notes });
    setSuccessAppointment(appointment);
    onBooked(appointment);
  }

  if (successAppointment) {
    const patient = patients.find((p) => p.id === successAppointment.patientId);
    return (
      <div className="flex flex-col items-center text-center gap-3 py-6">
        <div className="w-14 h-14 rounded-2xl bg-teal-50 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-teal-700" />
        </div>
        <h4 className="font-semibold text-slate-800">تم حجز الموعد بنجاح</h4>
        <p className="text-sm text-slate-500">
          {patient?.fullName} — {successAppointment.date} الساعة {successAppointment.time}
        </p>
        <button
          onClick={() => {
            setSuccessAppointment(null);
            setPatientId(initialPatientId ?? "");
            setDoctorId(""); setTime(""); setReason(""); setNotes(""); setVisitType("new");
          }}
          className="mt-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          حجز موعد آخر
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className={labelClass}>اختيار المريض *</label>
        <select className={inputClass} value={patientId} onChange={(e) => setPatientId(e.target.value)}>
          <option value="">— اختر المريض —</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>{p.fullName} — ملف {p.fileNumber}</option>
          ))}
        </select>
        {errors.patientId && <p className={errorClass}>{errors.patientId}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>الطبيب *</label>
          <select className={inputClass} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">— اختر الطبيب —</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          {errors.doctorId && <p className={errorClass}>{errors.doctorId}</p>}
        </div>
        <div>
          <label className={labelClass}>التخصص</label>
          <input className={`${inputClass} text-slate-400`} value={selectedDoctor?.specialty ?? "—"} disabled />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>التاريخ *</label>
          <input type="date" className={inputClass} dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
          {errors.date && <p className={errorClass}>{errors.date}</p>}
        </div>
        <div>
          <label className={labelClass}>الوقت *</label>
          <input type="time" className={inputClass} dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} />
          {errors.time && <p className={errorClass}>{errors.time}</p>}
        </div>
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

      <div>
        <label className={labelClass}>ملاحظات</label>
        <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
        <button onClick={handleSubmit} className="bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
          تأكيد الحجز
        </button>
        {onCancel && (
          <button onClick={onCancel} className="text-slate-500 hover:text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors mr-auto">
            إلغاء
          </button>
        )}
      </div>
    </div>
  );
}

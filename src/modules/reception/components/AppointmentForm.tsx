import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { TODAY } from "../data/mockData";
import type { Appointment, VisitType } from "../types";
import { VISIT_TYPE_LABELS } from "../types";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";

interface AppointmentFormProps {
  initialPatientId?: string;
  onBooked?: (appointment: Appointment) => void;
}

const inputClass =
  "w-full bg-slate-50 border border-slate-200 h-9 rounded-lg px-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";
const NEW_PATIENT = "__new__";

export default function AppointmentForm({ initialPatientId, onBooked }: AppointmentFormProps) {
  const { patients, doctors, bookAppointment } = useReceptionData();

  const [patientChoice, setPatientChoice] = useState(initialPatientId ?? NEW_PATIENT);
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(TODAY);
  const [time, setTime] = useState("");
  const [visitType, setVisitType] = useState<VisitType>("new");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<Appointment | null>(null);

  // نظام النوافذ: تنبيه قبل إغلاق الشاشة لو بها بيانات حجز لم تُحفظ (لا أثر له خارج النوافذ).
  useWindowDirty(!success && (patientName.trim() !== "" || phone.trim() !== "" || doctorId !== "" || time !== "" || reason.trim() !== "" || notes.trim() !== ""));

  const isNewPatient = patientChoice === NEW_PATIENT;
  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (isNewPatient) {
      if (!patientName.trim()) e.patientName = "اسم المريض مطلوب";
      if (!phone.trim()) e.phone = "رقم الهاتف مطلوب";
    }
    if (!doctorId) e.doctorId = "اختر الطبيب";
    if (!date) e.date = "التاريخ مطلوب";
    if (!time) e.time = "الوقت مطلوب";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    const patient = !isNewPatient ? patients.find((p) => p.id === patientChoice) : undefined;
    const appointment = bookAppointment({
      patientId: patient?.id,
      patientName: patient?.fullName ?? patientName,
      phone: patient?.phone ?? phone,
      doctorId, date, time, visitType, reason, notes,
    });
    setSuccess(appointment);
    onBooked?.(appointment);
  }

  function reset() {
    setSuccess(null);
    setPatientChoice(NEW_PATIENT); setPatientName(""); setPhone("");
    setDoctorId(""); setTime(""); setReason(""); setNotes(""); setVisitType("new");
  }

  if (success) {
    return (
      <div className="flex flex-col items-center text-center gap-3 py-6">
        <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-primary-700" />
        </div>
        <h4 className="font-semibold text-slate-800">تم حجز الموعد بنجاح</h4>
        <p className="text-sm text-slate-500">{success.patientName} — {success.date} الساعة {success.time}</p>
        <button onClick={reset} className="mt-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium h-9 px-4 rounded-lg transition-colors">
          حجز موعد آخر
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className={labelClass}>اختيار المريض *</label>
        <select className={inputClass} value={patientChoice} onChange={(e) => setPatientChoice(e.target.value)}>
          <option value={NEW_PATIENT}>مريض جديد (بدون ملف)</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>{p.fullName} — ملف {p.fileNumber}</option>
          ))}
        </select>
      </div>

      {isNewPatient && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>اسم المريض *</label>
            <input className={inputClass} value={patientName} onChange={(e) => setPatientName(e.target.value)} />
            {errors.patientName && <p className={errorClass}>{errors.patientName}</p>}
          </div>
          <div>
            <label className={labelClass}>رقم الهاتف *</label>
            <input className={inputClass} dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />
            {errors.phone && <p className={errorClass}>{errors.phone}</p>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>الطبيب *</label>
          <select className={inputClass} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">— اختر الطبيب —</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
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
          {Object.entries(VISIT_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      <div>
        <label className={labelClass}>سبب الزيارة</label>
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="اختياري" />
      </div>

      <div>
        <label className={labelClass}>ملاحظات</label>
        <textarea className={`${inputClass} h-auto! py-2`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
      </div>

      <button onClick={handleSubmit} className="bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium h-9 px-4 rounded-lg transition-colors mt-1">
        تأكيد الحجز
      </button>
    </div>
  );
}

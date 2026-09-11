import { useState } from "react";
import { useLocation } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { TODAY } from "../data/mockData";
import { ClinicReceptionStatusBadge } from "../components/StatusBadge";
import Toast from "../components/Toast";
import { CLINIC_RECEPTION_STATUS_LABELS, VISIT_TYPE_LABELS, type ClinicReceptionStatus, type Patient, type VisitType } from "../types";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";
const NEW_PATIENT = "__new__";
const STATUS_OPTIONS: ClinicReceptionStatus[] = ["new", "received", "waiting", "withDoctor", "completed", "cancelled"];

export default function ClinicReceptionPage() {
  const { patients, doctors, clinicReceptions, addClinicReception, updateClinicReceptionStatus } = useReceptionData();
  const location = useLocation();
  const prefillPatient = (location.state as { patient?: Patient } | null)?.patient ?? null;

  const [patientChoice, setPatientChoice] = useState(prefillPatient?.id ?? NEW_PATIENT);
  const [patientName, setPatientName] = useState(prefillPatient?.fullName ?? "");
  const [phone, setPhone] = useState(prefillPatient?.phone ?? "");
  const [nationalId, setNationalId] = useState(prefillPatient?.nationalId ?? "");
  const [doctorId, setDoctorId] = useState("");
  const [visitType, setVisitType] = useState<VisitType>("new");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  const isNewPatient = patientChoice === NEW_PATIENT;
  const selectedDoctor = doctors.find((d) => d.id === doctorId);
  const todaysReceptions = clinicReceptions.filter((r) => r.receptionDate === TODAY);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (isNewPatient) {
      if (!patientName.trim()) e.patientName = "اسم المريض مطلوب";
      if (!phone.trim()) e.phone = "رقم الهاتف مطلوب";
    }
    if (!doctorId) e.doctorId = "اختر الطبيب";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    const patient = !isNewPatient ? patients.find((p) => p.id === patientChoice) : undefined;
    const now = new Date();
    addClinicReception({
      patientId: patient?.id,
      patientName: patient?.fullName ?? patientName,
      fileNumber: patient?.fileNumber,
      phone: patient?.phone ?? phone,
      nationalId: patient?.nationalId ?? nationalId,
      doctorId, visitType, notes,
      receptionDate: TODAY,
      receptionTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    });
    setToast("تم تسجيل استقبال المريض بنجاح");
    setPatientChoice(NEW_PATIENT); setPatientName(""); setPhone(""); setNationalId("");
    setDoctorId(""); setVisitType("new"); setNotes("");
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-lg font-bold text-slate-800">استقبال العيادات</h1>
        <p className="text-sm text-slate-500 mt-0.5">تسجيل استقبال المريض في العيادة ومتابعة حالته حتى انتهاء الكشف</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <h2 className="font-semibold text-slate-800 mb-4">بيانات الاستقبال</h2>
        <div className="flex flex-col gap-4 max-w-2xl">
          <div>
            <label className={labelClass}>المريض</label>
            <select className={inputClass} value={patientChoice} onChange={(e) => setPatientChoice(e.target.value)}>
              <option value={NEW_PATIENT}>مريض جديد (بدون ملف)</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.fullName} — ملف {p.fileNumber}</option>
              ))}
            </select>
          </div>

          {isNewPatient && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
              <div>
                <label className={labelClass}>الرقم القومي</label>
                <input className={inputClass} dir="ltr" value={nationalId} onChange={(e) => setNationalId(e.target.value)} placeholder="اختياري" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            <div>
              <label className={labelClass}>نوع الزيارة</label>
              <select className={inputClass} value={visitType} onChange={(e) => setVisitType(e.target.value as VisitType)}>
                {Object.entries(VISIT_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>ملاحظات</label>
            <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
          </div>

          <button
            onClick={handleSubmit}
            className="flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors self-start"
          >
            <CheckCircle2 className="w-4 h-4" /> تسجيل الاستقبال
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-4">استقبالات اليوم</h2>
        {todaysReceptions.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">لا توجد استقبالات مسجلة اليوم</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
                    <th className="py-2 font-medium">الوقت</th>
                    <th className="py-2 font-medium">المريض</th>
                    <th className="py-2 font-medium">الطبيب</th>
                    <th className="py-2 font-medium">نوع الزيارة</th>
                    <th className="py-2 font-medium">الحالة</th>
                    <th className="py-2 font-medium">تغيير الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {todaysReceptions.map((r) => (
                    <tr key={r.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 text-slate-500" dir="ltr">{r.receptionTime}</td>
                      <td className="py-3 font-medium text-slate-800">{r.patientName}</td>
                      <td className="py-3 text-slate-500">{doctors.find((d) => d.id === r.doctorId)?.name ?? "—"}</td>
                      <td className="py-3 text-slate-500">{VISIT_TYPE_LABELS[r.visitType]}</td>
                      <td className="py-3"><ClinicReceptionStatusBadge status={r.status} /></td>
                      <td className="py-3">
                        <select
                          value={r.status}
                          onChange={(e) => updateClinicReceptionStatus(r.id, e.target.value as ClinicReceptionStatus)}
                          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white focus:outline-none focus:ring-2 focus:ring-teal-100"
                        >
                          {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{CLINIC_RECEPTION_STATUS_LABELS[s]}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden flex flex-col gap-3">
              {todaysReceptions.map((r) => (
                <div key={r.id} className="border border-slate-100 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-medium text-slate-800 text-sm">{r.patientName}</p>
                    <span className="text-xs text-slate-400" dir="ltr">{r.receptionTime}</span>
                  </div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-slate-500">{doctors.find((d) => d.id === r.doctorId)?.name} — {VISIT_TYPE_LABELS[r.visitType]}</p>
                    <ClinicReceptionStatusBadge status={r.status} />
                  </div>
                  <select
                    value={r.status}
                    onChange={(e) => updateClinicReceptionStatus(r.id, e.target.value as ClinicReceptionStatus)}
                    className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white w-full"
                  >
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{CLINIC_RECEPTION_STATUS_LABELS[s]}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

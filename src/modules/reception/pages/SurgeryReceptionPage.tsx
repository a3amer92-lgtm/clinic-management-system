import { useState } from "react";
import { useLocation } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { OPERATING_DEPARTMENTS, SURGERY_TYPES, TODAY } from "../data/mockData";
import { SurgeryReceptionStatusBadge } from "../components/StatusBadge";
import Toast from "../components/Toast";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { SURGERY_RECEPTION_STATUS_LABELS, type Patient, type SurgeryReceptionStatus } from "../types";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";
const NEW_PATIENT = "__new__";
const STATUS_OPTIONS: SurgeryReceptionStatus[] = [
  "scheduled", "arrived", "preparing", "readyForSurgery", "inOperatingRoom", "completed", "dischargedFromOperations", "cancelled",
];

export default function SurgeryReceptionPage() {
  const { patients, doctors, surgeryReceptions, addSurgeryReception, updateSurgeryReceptionStatus } = useReceptionData();
  const location = useLocation();
  const prefillPatient = (location.state as { patient?: Patient } | null)?.patient ?? null;

  const [patientChoice, setPatientChoice] = useState(prefillPatient?.id ?? NEW_PATIENT);
  const [patientName, setPatientName] = useState(prefillPatient?.fullName ?? "");
  const [phone, setPhone] = useState(prefillPatient?.phone ?? "");
  const [surgeryType, setSurgeryType] = useState(SURGERY_TYPES[0]);
  const [surgeonId, setSurgeonId] = useState("");
  const [department, setDepartment] = useState(OPERATING_DEPARTMENTS[0]);
  const [surgeryDate, setSurgeryDate] = useState(TODAY);
  const [surgeryTime, setSurgeryTime] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  // نظام النوافذ: تنبيه قبل إغلاق الشاشة لو بها بيانات لم تُحفظ.
  useWindowDirty(patientName.trim() !== "" || phone.trim() !== "" || surgeonId !== "" || surgeryTime !== "" || notes.trim() !== "");

  const isNewPatient = patientChoice === NEW_PATIENT;
  const selectedSurgeon = doctors.find((d) => d.id === surgeonId);
  const todaysReceptions = surgeryReceptions.filter((r) => r.surgeryDate === TODAY);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (isNewPatient) {
      if (!patientName.trim()) e.patientName = "اسم المريض مطلوب";
      if (!phone.trim()) e.phone = "رقم الهاتف مطلوب";
    }
    if (!surgeonId) e.surgeonId = "اختر الطبيب الجراح";
    if (!surgeryTime) e.surgeryTime = "وقت العملية مطلوب";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    const patient = !isNewPatient ? patients.find((p) => p.id === patientChoice) : undefined;
    addSurgeryReception({
      patientId: patient?.id,
      patientName: patient?.fullName ?? patientName,
      fileNumber: patient?.fileNumber,
      phone: patient?.phone ?? phone,
      surgeryType, surgeonId, department, surgeryDate, surgeryTime, notes,
    });
    setToast("تم تسجيل استقبال المريض للعملية بنجاح");
    setPatientChoice(NEW_PATIENT); setPatientName(""); setPhone("");
    setSurgeonId(""); setSurgeryTime(""); setNotes("");
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-page-title text-slate-800">استقبال العمليات</h1>
        <p className="text-sm text-slate-500 mt-0.5">تسجيل استقبال المريض المقرر له عملية ومتابعة حالة التجهيز</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <h2 className="font-semibold text-slate-800 mb-4">بيانات الاستقبال</h2>
        <div className="flex flex-col gap-4 w-full">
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
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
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

          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
            <div>
              <label className={labelClass}>نوع العملية</label>
              <select className={inputClass} value={surgeryType} onChange={(e) => setSurgeryType(e.target.value)}>
                {SURGERY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>الطبيب الجراح *</label>
              <select className={inputClass} value={surgeonId} onChange={(e) => setSurgeonId(e.target.value)}>
                <option value="">— اختر الطبيب —</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {errors.surgeonId && <p className={errorClass}>{errors.surgeonId}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>التخصص</label>
              <input className={`${inputClass} text-slate-400`} value={selectedSurgeon?.specialty ?? "—"} disabled />
            </div>
            <div>
              <label className={labelClass}>القسم / غرفة العمليات</label>
              <select className={inputClass} value={department} onChange={(e) => setDepartment(e.target.value)}>
                {OPERATING_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>تاريخ العملية *</label>
              <input type="date" className={inputClass} dir="ltr" value={surgeryDate} onChange={(e) => setSurgeryDate(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
            <div>
              <label className={labelClass}>وقت العملية *</label>
              <input type="time" className={inputClass} dir="ltr" value={surgeryTime} onChange={(e) => setSurgeryTime(e.target.value)} />
              {errors.surgeryTime && <p className={errorClass}>{errors.surgeryTime}</p>}
            </div>
          </div>

          <div>
            <label className={labelClass}>ملاحظات</label>
            <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اختياري" />
          </div>

          <button
            onClick={handleSubmit}
            className="flex items-center justify-center gap-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors self-start"
          >
            <CheckCircle2 className="w-4 h-4" /> تسجيل الاستقبال
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-4">عمليات اليوم</h2>
        {todaysReceptions.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">لا توجد عمليات مسجلة اليوم</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
                    <th className="py-2 font-semibold">الوقت</th>
                    <th className="py-2 font-semibold">المريض</th>
                    <th className="py-2 font-semibold">نوع العملية</th>
                    <th className="py-2 font-semibold">الجراح</th>
                    <th className="py-2 font-semibold">القسم</th>
                    <th className="py-2 font-semibold">الحالة</th>
                    <th className="py-2 font-semibold">تغيير الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {todaysReceptions.map((r) => (
                    <tr key={r.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 text-slate-500" dir="ltr">{r.surgeryTime}</td>
                      <td className="py-3 font-medium text-slate-800">{r.patientName}</td>
                      <td className="py-3 text-slate-500">{r.surgeryType}</td>
                      <td className="py-3 text-slate-500">{doctors.find((d) => d.id === r.surgeonId)?.name ?? "—"}</td>
                      <td className="py-3 text-slate-500">{r.department}</td>
                      <td className="py-3"><SurgeryReceptionStatusBadge status={r.status} /></td>
                      <td className="py-3">
                        <select
                          value={r.status}
                          onChange={(e) => updateSurgeryReceptionStatus(r.id, e.target.value as SurgeryReceptionStatus)}
                          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white focus:outline-none focus:ring-2 focus:ring-primary-100"
                        >
                          {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{SURGERY_RECEPTION_STATUS_LABELS[s]}</option>)}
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
                    <span className="text-xs text-slate-400" dir="ltr">{r.surgeryTime}</span>
                  </div>
                  <p className="text-xs text-slate-500 mb-1">{r.surgeryType} — {r.department}</p>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-slate-500">{doctors.find((d) => d.id === r.surgeonId)?.name}</p>
                    <SurgeryReceptionStatusBadge status={r.status} />
                  </div>
                  <select
                    value={r.status}
                    onChange={(e) => updateSurgeryReceptionStatus(r.id, e.target.value as SurgeryReceptionStatus)}
                    className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white w-full"
                  >
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{SURGERY_RECEPTION_STATUS_LABELS[s]}</option>)}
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

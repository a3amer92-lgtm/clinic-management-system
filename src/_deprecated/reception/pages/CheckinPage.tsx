import { useState } from "react";
import { UserCheck2 } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { AppointmentStatusBadge } from "../components/StatusBadge";
import Toast from "../components/Toast";

export default function CheckinPage() {
  const { todaysAppointmentsList, patients, doctors, checkInAppointment } = useReceptionData();
  const [toast, setToast] = useState<string | null>(null);

  function patientName(id: string) {
    return patients.find((p) => p.id === id)?.fullName ?? "—";
  }
  function doctorName(id: string) {
    return doctors.find((d) => d.id === id)?.name ?? "—";
  }

  function handleCheckIn(id: string) {
    checkInAppointment(id);
    setToast("تم تسجيل الوصول وإضافة المريض إلى قائمة الانتظار");
  }

  const pending = todaysAppointmentsList.filter((a) => a.status === "confirmed");
  const alreadyIn = todaysAppointmentsList.filter((a) => a.status !== "confirmed");

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-page-title text-slate-800">تسجيل الوصول</h1>
        <p className="text-sm text-slate-500 mt-0.5">سجّل وصول المرضى أصحاب المواعيد المؤكدة اليوم</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-4">بانتظار تسجيل الوصول</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">لا يوجد مرضى بانتظار تسجيل الوصول حاليًا</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {pending.map((a) => (
              <li key={a.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 sm:px-4 py-3 flex-wrap gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-800">{patientName(a.patientId)}</p>
                  <p className="text-xs text-slate-400 mt-0.5" dir="ltr">{a.time} — {doctorName(a.doctorId)}</p>
                </div>
                <button
                  onClick={() => handleCheckIn(a.id)}
                  className="flex items-center gap-1.5 text-sm font-medium text-white bg-primary-700 hover:bg-primary-800 rounded-xl px-4 py-2 transition-colors"
                >
                  <UserCheck2 className="w-4 h-4" /> تسجيل الوصول
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-4">تم تسجيل وصولهم اليوم</h2>
        {alreadyIn.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">لا يوجد بعد</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {alreadyIn.map((a) => (
              <li key={a.id} className="flex items-center justify-between px-3 sm:px-4 py-2.5 border-b border-slate-50 last:border-0 flex-wrap gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-700">{patientName(a.patientId)}</p>
                  <p className="text-xs text-slate-400 mt-0.5" dir="ltr">{a.time} — {doctorName(a.doctorId)}</p>
                </div>
                <AppointmentStatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

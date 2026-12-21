import { UserCheck } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { AppointmentStatusBadge } from "./StatusBadge";
import { VISIT_TYPE_LABELS, APPOINTMENT_STATUS_LABELS, type AppointmentStatus } from "../types";

const STATUS_OPTIONS: AppointmentStatus[] = [
  "confirmed", "arrived", "waiting", "withDoctor", "completed", "cancelled", "noShow",
];

export default function AppointmentsTable() {
  const { todaysAppointmentsList, patients, doctors, checkInAppointment, updateAppointmentStatus } = useReceptionData();

  function patientName(id: string) {
    return patients.find((p) => p.id === id)?.fullName ?? "—";
  }
  function doctor(id: string) {
    return doctors.find((d) => d.id === id);
  }

  if (todaysAppointmentsList.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-10">لا توجد مواعيد مسجلة اليوم</p>;
  }

  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
              <th className="py-2 font-semibold">الوقت</th>
              <th className="py-2 font-semibold">المريض</th>
              <th className="py-2 font-semibold">الطبيب</th>
              <th className="py-2 font-semibold">التخصص</th>
              <th className="py-2 font-semibold">نوع الزيارة</th>
              <th className="py-2 font-semibold">الحالة</th>
              <th className="py-2 font-semibold">الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {todaysAppointmentsList.map((a) => {
              const d = doctor(a.doctorId);
              return (
                <tr key={a.id} className="border-b border-slate-50 last:border-0">
                  <td className="py-3 text-slate-500" dir="ltr">{a.time}</td>
                  <td className="py-3 font-medium text-slate-800">{patientName(a.patientId)}</td>
                  <td className="py-3 text-slate-500">{d?.name ?? "—"}</td>
                  <td className="py-3 text-slate-500">{d?.specialty ?? "—"}</td>
                  <td className="py-3 text-slate-500">{VISIT_TYPE_LABELS[a.visitType]}</td>
                  <td className="py-3"><AppointmentStatusBadge status={a.status} /></td>
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      {a.status === "confirmed" && (
                        <button
                          onClick={() => checkInAppointment(a.id)}
                          className="flex items-center gap-1 text-xs font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg px-2.5 py-1.5 transition-colors"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> تسجيل وصول
                        </button>
                      )}
                      <select
                        value={a.status}
                        onChange={(e) => updateAppointmentStatus(a.id, e.target.value as AppointmentStatus)}
                        className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white focus:outline-none focus:ring-2 focus:ring-primary-100"
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>{APPOINTMENT_STATUS_LABELS[s]}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden flex flex-col gap-3">
        {todaysAppointmentsList.map((a) => {
          const d = doctor(a.doctorId);
          return (
            <div key={a.id} className="border border-slate-100 rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <p className="font-medium text-slate-800 text-sm">{patientName(a.patientId)}</p>
                <span className="text-xs text-slate-400" dir="ltr">{a.time}</span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-slate-500">{d?.name} — {d?.specialty}</p>
                <AppointmentStatusBadge status={a.status} />
              </div>
              <p className="text-xs text-slate-400 mb-3">{VISIT_TYPE_LABELS[a.visitType]}{a.reason ? ` · ${a.reason}` : ""}</p>
              <div className="flex flex-wrap items-center gap-2">
                {a.status === "confirmed" && (
                  <button
                    onClick={() => checkInAppointment(a.id)}
                    className="flex items-center gap-1 text-xs font-medium text-primary-700 bg-primary-50 rounded-lg px-2.5 py-1.5"
                  >
                    <UserCheck className="w-3.5 h-3.5" /> تسجيل وصول
                  </button>
                )}
                <select
                  value={a.status}
                  onChange={(e) => updateAppointmentStatus(a.id, e.target.value as AppointmentStatus)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{APPOINTMENT_STATUS_LABELS[s]}</option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

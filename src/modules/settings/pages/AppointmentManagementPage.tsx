import { Trash2 } from "lucide-react";
import { useReceptionData } from "../../reception/context/ReceptionDataContext";
import { VISIT_TYPE_LABELS } from "../../../shared/data/visitTypes";

/**
 * This is "إدارة المواعيد" moved out of Reception per the restructure —
 * Reception only creates bookings ("حجز موعد"); managing the resulting
 * schedule lives here. It reads/writes the same shared appointments state
 * (via ReceptionDataProvider mounted in AppLayout) so nothing is duplicated.
 */
export default function AppointmentManagementPage() {
  const { appointments, doctors, cancelAppointment } = useReceptionData();

  const sorted = [...appointments].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  function doctorName(id: string) {
    return doctors.find((d) => d.id === id)?.name ?? "—";
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">إدارة المواعيد</h1>
        <p className="text-sm text-slate-500 mt-0.5">كل المواعيد المحجوزة من الاستقبال — عرض وإلغاء</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        {sorted.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">لا توجد مواعيد محجوزة حاليًا</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
                    <th className="py-2 font-semibold">التاريخ</th>
                    <th className="py-2 font-semibold">الوقت</th>
                    <th className="py-2 font-semibold">المريض</th>
                    <th className="py-2 font-semibold">الطبيب</th>
                    <th className="py-2 font-semibold">نوع الزيارة</th>
                    <th className="py-2 font-semibold">سبب الزيارة</th>
                    <th className="py-2 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((a) => (
                    <tr key={a.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 text-slate-500" dir="ltr">{a.date}</td>
                      <td className="py-3 text-slate-500" dir="ltr">{a.time}</td>
                      <td className="py-3 font-medium text-slate-800">{a.patientName}</td>
                      <td className="py-3 text-slate-500">{doctorName(a.doctorId)}</td>
                      <td className="py-3 text-slate-500">{VISIT_TYPE_LABELS[a.visitType]}</td>
                      <td className="py-3 text-slate-500">{a.reason || "—"}</td>
                      <td className="py-3">
                        <button
                          title="إلغاء الموعد"
                          onClick={() => cancelAppointment(a.id)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden flex flex-col gap-3">
              {sorted.map((a) => (
                <div key={a.id} className="border border-slate-100 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-medium text-slate-800 text-sm">{a.patientName}</p>
                    <button onClick={() => cancelAppointment(a.id)} className="text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500" dir="ltr">{a.date} — {a.time}</p>
                  <p className="text-xs text-slate-500 mt-1">{doctorName(a.doctorId)} — {VISIT_TYPE_LABELS[a.visitType]}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

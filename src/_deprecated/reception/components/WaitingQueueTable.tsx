import { PhoneCall, Stethoscope, Clock3, XCircle } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { QueueStatusBadge } from "./StatusBadge";
import { elapsedSince } from "../utils";

export default function WaitingQueueTable() {
  const { waitingQueue, patients, doctors, updateQueueStatus, postponeQueueItem } = useReceptionData();

  const items = [...waitingQueue].sort((a, b) => a.order - b.order);

  function patientName(id: string) {
    return patients.find((p) => p.id === id)?.fullName ?? "—";
  }
  function doctorName(id: string) {
    return doctors.find((d) => d.id === id)?.name ?? "—";
  }

  if (items.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-10">قائمة الانتظار فارغة حاليًا</p>;
  }

  const isFinal = (status: string) => status === "cancelled";

  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
              <th className="py-2 font-semibold">الترتيب</th>
              <th className="py-2 font-semibold">اسم المريض</th>
              <th className="py-2 font-semibold">الطبيب</th>
              <th className="py-2 font-semibold">وقت الوصول</th>
              <th className="py-2 font-semibold">مدة الانتظار</th>
              <th className="py-2 font-semibold">الحالة</th>
              <th className="py-2 font-semibold">الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {items.map((q) => (
              <tr key={q.id} className="border-b border-slate-50 last:border-0">
                <td className="py-3 text-slate-500">#{q.order}</td>
                <td className="py-3 font-medium text-slate-800">{patientName(q.patientId)}</td>
                <td className="py-3 text-slate-500">{doctorName(q.doctorId)}</td>
                <td className="py-3 text-slate-500" dir="ltr">
                  {new Date(q.arrivedAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
                </td>
                <td className="py-3 text-slate-500">{elapsedSince(q.arrivedAt)}</td>
                <td className="py-3"><QueueStatusBadge status={q.status} /></td>
                <td className="py-3">
                  <div className="flex items-center gap-1">
                    <QueueActionIcon title="استدعاء المريض" icon={PhoneCall} disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "called")} />
                    <QueueActionIcon title="تحويل للطبيب" icon={Stethoscope} disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "withDoctor")} />
                    <QueueActionIcon title="تأجيل" icon={Clock3} disabled={isFinal(q.status)} onClick={() => postponeQueueItem(q.id)} />
                    <QueueActionIcon title="إلغاء" icon={XCircle} disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "cancelled")} tone="rose" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden flex flex-col gap-3">
        {items.map((q) => (
          <div key={q.id} className="border border-slate-100 rounded-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="font-medium text-slate-800 text-sm">#{q.order} — {patientName(q.patientId)}</p>
              <QueueStatusBadge status={q.status} />
            </div>
            <p className="text-xs text-slate-500 mb-1">{doctorName(q.doctorId)}</p>
            <p className="text-xs text-slate-400 mb-3">وصل {elapsedSince(q.arrivedAt)}</p>
            <div className="flex flex-wrap gap-1.5">
              <MobileBtn label="استدعاء" disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "called")} />
              <MobileBtn label="تحويل للطبيب" disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "withDoctor")} />
              <MobileBtn label="تأجيل" disabled={isFinal(q.status)} onClick={() => postponeQueueItem(q.id)} />
              <MobileBtn label="إلغاء" disabled={isFinal(q.status)} onClick={() => updateQueueStatus(q.id, "cancelled")} tone="rose" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function QueueActionIcon({ title, icon: Icon, onClick, disabled, tone }: {
  title: string; icon: typeof PhoneCall; onClick: () => void; disabled?: boolean; tone?: "rose";
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors disabled:opacity-30
        ${tone === "rose" ? "text-rose-500 hover:bg-rose-50" : "text-slate-500 hover:bg-primary-50 hover:text-primary-700"}`}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

function MobileBtn({ label, onClick, disabled, tone }: { label: string; onClick: () => void; disabled?: boolean; tone?: "rose" }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`text-xs font-medium px-2.5 py-1.5 rounded-lg disabled:opacity-40
        ${tone === "rose" ? "bg-rose-50 text-rose-600" : "bg-slate-50 text-slate-600"}`}
    >
      {label}
    </button>
  );
}

import type { ReactNode } from "react";
import { ListOrdered } from "lucide-react";
import type { Doctor } from "../../../../shared/data/doctors";
import { CLINIC_RECEPTION_STATUS_LABELS, type ClinicReceptionRecord, type ClinicReceptionStatus } from "../../types";

const STATUS_CLASS: Record<ClinicReceptionStatus, string> = {
  new: "s-new",
  received: "s-in",
  waiting: "s-wait",
  withDoctor: "s-exam",
  completed: "s-done",
  cancelled: "s-cancel",
};

interface ReceptionQueueProps {
  records: ClinicReceptionRecord[];
  doctors: Doctor[];
  selectedId: string | null;
  onSelect: (record: ClinicReceptionRecord) => void;
  /** اختياري: عناصر إضافية (مثل البحث) تظهر أسفل رأس القائمة. */
  toolbar?: ReactNode;
  /** اختياري: رقم الحجز المعروض (الافتراضي ترتيب الصف). */
  numberOf?: (record: ClinicReceptionRecord) => number;
  /** اختياري: نص الحالة الفارغة. */
  emptyText?: string;
}

/** "حجوزات اليوم" — today's clinic receptions as a selectable queue. */
export default function ReceptionQueue({ records, doctors, selectedId, onSelect, toolbar, numberOf, emptyText }: ReceptionQueueProps) {
  const dateLabel = new Date().toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="queue-wrap">
      <section className="card" aria-labelledby="h-queue">
        <div className="card-head">
          <span className="ico"><ListOrdered aria-hidden="true" /></span>
          <h2 id="h-queue">زيارات اليوم</h2>
          <span className="meta">{dateLabel} — {records.length} زيارات</span>
        </div>

        {toolbar}

        {records.length === 0 ? (
          <p className="q-empty">{emptyText ?? "لا توجد استقبالات مسجلة اليوم"}</p>
        ) : (
          <ul className="q-list" aria-label="قائمة مرضى اليوم">
            {records.map((r, i) => {
              const paid = !!r.paid;
              const payLabel = paid ? "تم السداد" : "لم يتم السداد";
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`q-row ${r.status === "cancelled" ? "is-cancelled" : ""}`}
                    aria-pressed={r.id === selectedId}
                    onClick={() => onSelect(r)}
                  >
                    <span className={`pay-dot ${paid ? "is-paid" : "is-unpaid"}`} title={payLabel} aria-label={payLabel} />
                    <span className="q-no">{String(numberOf ? numberOf(r) : i + 1).padStart(2, "0")}</span>
                    <span className="q-time">{r.receptionTime}</span>
                    <span className="q-name">{r.patientName}</span>
                    <span className="q-extra">{doctors.find((d) => d.id === r.doctorId)?.name ?? "—"}</span>
                    <span className="q-status-wrap">
                      <span className={`badge ${STATUS_CLASS[r.status]}`}>{CLINIC_RECEPTION_STATUS_LABELS[r.status]}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

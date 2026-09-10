import type { AppointmentStatus, QueueStatus } from "../types";
import { APPOINTMENT_STATUS_LABELS, QUEUE_STATUS_LABELS } from "../types";

const APPOINTMENT_TONES: Record<AppointmentStatus, string> = {
  confirmed: "bg-sky-50 text-sky-700",
  arrived: "bg-teal-50 text-teal-700",
  waiting: "bg-amber-50 text-amber-700",
  withDoctor: "bg-violet-50 text-violet-700",
  completed: "bg-slate-100 text-slate-600",
  cancelled: "bg-rose-50 text-rose-600",
  noShow: "bg-rose-50 text-rose-600",
};

const QUEUE_TONES: Record<QueueStatus, string> = {
  waiting: "bg-amber-50 text-amber-700",
  called: "bg-sky-50 text-sky-700",
  withDoctor: "bg-violet-50 text-violet-700",
  postponed: "bg-slate-100 text-slate-600",
  cancelled: "bg-rose-50 text-rose-600",
};

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className={`inline-flex items-center text-xs font-medium rounded-full px-2.5 py-1 whitespace-nowrap ${APPOINTMENT_TONES[status]}`}>
      {APPOINTMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function QueueStatusBadge({ status }: { status: QueueStatus }) {
  return (
    <span className={`inline-flex items-center text-xs font-medium rounded-full px-2.5 py-1 whitespace-nowrap ${QUEUE_TONES[status]}`}>
      {QUEUE_STATUS_LABELS[status]}
    </span>
  );
}

import type { ClinicReceptionStatus, SurgeryReceptionStatus } from "../types";
import { CLINIC_RECEPTION_STATUS_LABELS, SURGERY_RECEPTION_STATUS_LABELS } from "../types";

const CLINIC_TONES: Record<ClinicReceptionStatus, string> = {
  new: "bg-sky-50 text-sky-700",
  received: "bg-primary-50 text-primary-700",
  waiting: "bg-amber-50 text-amber-700",
  withDoctor: "bg-violet-50 text-violet-700",
  completed: "bg-slate-100 text-slate-600",
  cancelled: "bg-rose-50 text-rose-600",
};

const SURGERY_TONES: Record<SurgeryReceptionStatus, string> = {
  scheduled: "bg-sky-50 text-sky-700",
  arrived: "bg-primary-50 text-primary-700",
  preparing: "bg-amber-50 text-amber-700",
  readyForSurgery: "bg-violet-50 text-violet-700",
  inOperatingRoom: "bg-indigo-50 text-indigo-700",
  completed: "bg-emerald-50 text-emerald-700",
  dischargedFromOperations: "bg-slate-100 text-slate-600",
  cancelled: "bg-rose-50 text-rose-600",
};

export function ClinicReceptionStatusBadge({ status }: { status: ClinicReceptionStatus }) {
  return (
    <span className={`inline-flex items-center text-xs font-medium rounded-full px-2.5 py-1 whitespace-nowrap ${CLINIC_TONES[status]}`}>
      {CLINIC_RECEPTION_STATUS_LABELS[status]}
    </span>
  );
}

export function SurgeryReceptionStatusBadge({ status }: { status: SurgeryReceptionStatus }) {
  return (
    <span className={`inline-flex items-center text-xs font-medium rounded-full px-2.5 py-1 whitespace-nowrap ${SURGERY_TONES[status]}`}>
      {SURGERY_RECEPTION_STATUS_LABELS[status]}
    </span>
  );
}

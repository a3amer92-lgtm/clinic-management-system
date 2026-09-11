import { useLocation } from "react-router-dom";
import AppointmentForm from "../components/AppointmentForm";
import type { Patient } from "../types";

export default function AppointmentBookPage() {
  const location = useLocation();
  const prefillPatient = (location.state as { patient?: Patient } | null)?.patient ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">حجز موعد</h1>
        <p className="text-sm text-slate-500 mt-0.5">اختر المريض والطبيب والموعد المناسب</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-xl">
        <AppointmentForm initialPatientId={prefillPatient?.id} />
      </div>
    </div>
  );
}

import { useNavigate } from "react-router-dom";
import AppointmentForm from "../components/AppointmentForm";

export default function AppointmentBookPage() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">حجز موعد</h1>
        <p className="text-sm text-slate-500 mt-0.5">اختر المريض والطبيب والموعد المناسب</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-xl">
        <AppointmentForm onBooked={() => { /* stays on page, form shows its own success state */ }} onCancel={() => navigate("/reception/appointments/schedule")} />
      </div>
    </div>
  );
}

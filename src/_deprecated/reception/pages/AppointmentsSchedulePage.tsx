import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarPlus } from "lucide-react";
import AppointmentsTable from "../components/AppointmentsTable";
import BookAppointmentModal from "../components/BookAppointmentModal";
import Toast from "../components/Toast";

export default function AppointmentsSchedulePage() {
  const navigate = useNavigate();
  const [booking, setBooking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-page-title text-slate-800">مواعيد اليوم</h1>
          <p className="text-sm text-slate-500 mt-0.5">جدول مواعيد اليوم وإدارة حالاتها</p>
        </div>
        <button
          onClick={() => setBooking(true)}
          className="flex items-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shrink-0"
        >
          <CalendarPlus className="w-4 h-4" /> حجز موعد
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <AppointmentsTable />
      </div>

      <button onClick={() => navigate("/reception/appointments/book")} className="text-xs font-medium text-primary-700 hover:text-primary-800 self-start">
        فتح شاشة حجز موعد كاملة ←
      </button>

      {booking && <BookAppointmentModal onClose={() => setBooking(false)} onBooked={() => { setBooking(false); setToast("تم حجز الموعد بنجاح"); }} />}
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

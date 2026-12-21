import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users, CalendarCheck, Clock3, UserCheck2, CalendarClock, AlertCircle } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import ReceptionStatCard from "../components/ReceptionStatCard";
import QuickActions from "../components/QuickActions";
import AppointmentsTable from "../components/AppointmentsTable";
import WaitingQueueTable from "../components/WaitingQueueTable";
import AddPatientModal from "../components/AddPatientModal";
import BookAppointmentModal from "../components/BookAppointmentModal";
import AddToQueueModal from "../components/AddToQueueModal";
import CheckInModal from "../components/CheckInModal";
import Toast from "../components/Toast";
import type { Patient } from "../types";

type ModalKind = "addPatient" | "bookAppointment" | "addToQueue" | "checkIn" | null;

export default function ReceptionDashboardPage() {
  const { stats, setSelectedPatientId } = useReceptionData();
  const navigate = useNavigate();
  const [modal, setModal] = useState<ModalKind>(null);
  const [toast, setToast] = useState<string | null>(null);

  function handlePatientSaved(patient: Patient, openFile: boolean) {
    setModal(null);
    if (openFile) {
      setSelectedPatientId(patient.id);
      navigate("/reception/patients/file");
    } else {
      setToast(`تم تسجيل المريض ${patient.fullName} بنجاح`);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page-title text-slate-800">الاستقبال</h1>
        <p className="text-sm text-slate-500 mt-1">إدارة المرضى والمواعيد والاستقبال اليومي</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        <ReceptionStatCard label="مرضى اليوم" value={stats.todaysPatients} icon={Users} tone="teal" />
        <ReceptionStatCard label="المواعيد اليوم" value={stats.todaysAppointments} icon={CalendarCheck} tone="sky" />
        <ReceptionStatCard label="المرضى المنتظرون" value={stats.waitingCount} icon={Clock3} tone="amber" />
        <ReceptionStatCard label="تم تسجيل وصولهم" value={stats.arrivedCount} icon={UserCheck2} tone="teal" />
        <ReceptionStatCard label="المواعيد المتبقية" value={stats.remainingCount} icon={CalendarClock} tone="sky" />
        <ReceptionStatCard label="حالات تحتاج إجراء" value={stats.needsActionCount} icon={AlertCircle} tone="rose" />
      </div>

      <QuickActions
        onAddPatient={() => setModal("addPatient")}
        onBookAppointment={() => setModal("bookAppointment")}
        onSearchPatient={() => navigate("/reception/patients/list")}
        onCheckIn={() => setModal("checkIn")}
        onAddToQueue={() => setModal("addToQueue")}
      />

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800">مواعيد اليوم</h2>
          <button onClick={() => navigate("/reception/appointments/schedule")} className="text-xs font-medium text-primary-700 hover:text-primary-800">
            عرض الكل
          </button>
        </div>
        <AppointmentsTable />
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800">قائمة الانتظار</h2>
          <button onClick={() => navigate("/reception/queue")} className="text-xs font-medium text-primary-700 hover:text-primary-800">
            عرض الكل
          </button>
        </div>
        <WaitingQueueTable />
      </div>

      {modal === "addPatient" && <AddPatientModal onClose={() => setModal(null)} onSaved={handlePatientSaved} />}
      {modal === "bookAppointment" && (
        <BookAppointmentModal
          onClose={() => setModal(null)}
          onBooked={() => setToast("تم حجز الموعد بنجاح")}
        />
      )}
      {modal === "addToQueue" && (
        <AddToQueueModal onClose={() => setModal(null)} onAdded={() => { setModal(null); setToast("تمت الإضافة إلى قائمة الانتظار"); }} />
      )}
      {modal === "checkIn" && <CheckInModal onClose={() => setModal(null)} />}

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

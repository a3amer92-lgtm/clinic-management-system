import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import PatientSearch from "../components/PatientSearch";
import PatientProfileModal from "../components/PatientProfileModal";
import BookAppointmentModal from "../components/BookAppointmentModal";
import Toast from "../components/Toast";
import AddPatientModal from "../components/AddPatientModal";
import type { Patient } from "../types";

export default function PatientsPage() {
  const navigate = useNavigate();
  const { setSelectedPatientId } = useReceptionData();
  const [profilePatientId, setProfilePatientId] = useState<string | null>(null);
  const [bookingPatientId, setBookingPatientId] = useState<string | null>(null);
  const [addingPatient, setAddingPatient] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function handleRegisterVisit(patientId: string) {
    setSelectedPatientId(patientId);
    navigate("/reception/visit");
  }

  function handlePatientSaved(patient: Patient, openFile: boolean) {
    setAddingPatient(false);
    if (openFile) {
      setSelectedPatientId(patient.id);
      navigate("/reception/patients/file");
    } else {
      setToast(`تم تسجيل المريض ${patient.fullName} بنجاح`);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-page-title text-slate-800">المرضى</h1>
          <p className="text-sm text-slate-500 mt-0.5">البحث عن مريض أو تسجيل مريض جديد</p>
        </div>
        <button
          onClick={() => setAddingPatient(true)}
          className="flex items-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shrink-0"
        >
          <UserPlus className="w-4 h-4" /> تسجيل مريض جديد
        </button>
      </div>

      <PatientSearch
        onViewFile={(id) => setProfilePatientId(id)}
        onBookAppointment={(id) => setBookingPatientId(id)}
        onRegisterVisit={handleRegisterVisit}
      />

      {profilePatientId && <PatientProfileModal patientId={profilePatientId} onClose={() => setProfilePatientId(null)} />}
      {bookingPatientId && (
        <BookAppointmentModal
          initialPatientId={bookingPatientId}
          onClose={() => setBookingPatientId(null)}
          onBooked={() => setToast("تم حجز الموعد بنجاح")}
        />
      )}
      {addingPatient && <AddPatientModal onClose={() => setAddingPatient(false)} onSaved={handlePatientSaved} />}
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

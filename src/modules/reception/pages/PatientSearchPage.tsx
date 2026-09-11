import { useNavigate } from "react-router-dom";
import PatientSearch from "../components/PatientSearch";
import type { Patient } from "../types";

export default function PatientSearchPage() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">البحث عن مريض</h1>
        <p className="text-sm text-slate-500 mt-0.5">ابحث عن مريض موجود لحجز موعد أو استقباله للعيادة أو العملية</p>
      </div>

      <PatientSearch
        onBookAppointment={(patient: Patient) => navigate("/reception/book-appointment", { state: { patient } })}
        onClinicReception={(patient: Patient) => navigate("/reception/clinic-reception", { state: { patient } })}
        onSurgeryReception={(patient: Patient) => navigate("/reception/surgery-reception", { state: { patient } })}
      />
    </div>
  );
}

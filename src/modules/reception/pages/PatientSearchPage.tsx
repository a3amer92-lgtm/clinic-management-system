import { useNavigate } from "react-router-dom";
import PatientSearch from "../components/PatientSearch";
import type { Patient } from "../types";

export default function PatientSearchPage() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4">
      <PatientSearch
        onBookAppointment={(patient: Patient) => navigate("/reception/book-appointment", { state: { patient } })}
        onClinicReception={(patient: Patient) => navigate("/reception/clinic-reception", { state: { patient } })}
        onSurgeryReception={(patient: Patient) => navigate("/reception/surgery-reception", { state: { patient } })}
      />
    </div>
  );
}

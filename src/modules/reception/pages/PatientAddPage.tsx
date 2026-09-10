import { useNavigate } from "react-router-dom";
import { useReceptionData } from "../context/ReceptionDataContext";
import PatientForm from "../components/PatientForm";
import type { Patient } from "../types";

export default function PatientAddPage() {
  const navigate = useNavigate();
  const { setSelectedPatientId } = useReceptionData();

  function handleSaved(patient: Patient, openFile: boolean) {
    if (openFile) {
      setSelectedPatientId(patient.id);
      navigate("/reception/patients/file");
    } else {
      navigate("/reception/patients/list");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">تسجيل مريض جديد</h1>
        <p className="text-sm text-slate-500 mt-0.5">أدخل بيانات المريض الأساسية وبيانات التواصل</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-2xl">
        <PatientForm onSaved={handleSaved} onCancel={() => navigate("/reception/patients/list")} />
      </div>
    </div>
  );
}

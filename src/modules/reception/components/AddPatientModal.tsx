import Modal from "./Modal";
import PatientForm from "./PatientForm";
import type { Patient } from "../types";

interface AddPatientModalProps {
  onClose: () => void;
  onSaved: (patient: Patient, openFile: boolean) => void;
}

export default function AddPatientModal({ onClose, onSaved }: AddPatientModalProps) {
  return (
    <Modal title="تسجيل مريض جديد" onClose={onClose} widthClass="max-w-2xl">
      <PatientForm onCancel={onClose} onSaved={onSaved} />
    </Modal>
  );
}

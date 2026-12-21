import Modal from "./Modal";
import PatientProfileContent from "./PatientProfileContent";

interface PatientProfileModalProps {
  patientId: string;
  onClose: () => void;
}

export default function PatientProfileModal({ patientId, onClose }: PatientProfileModalProps) {
  return (
    <Modal title="ملف المريض" onClose={onClose} widthClass="max-w-xl">
      <PatientProfileContent patientId={patientId} />
    </Modal>
  );
}

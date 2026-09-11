import Modal from "./Modal";
import AppointmentForm from "./AppointmentForm";
import type { Appointment } from "../types";

interface BookAppointmentModalProps {
  initialPatientId?: string;
  onClose: () => void;
  onBooked: (appointment: Appointment) => void;
}

export default function BookAppointmentModal({ initialPatientId, onClose, onBooked }: BookAppointmentModalProps) {
  return (
    <Modal title="حجز موعد" onClose={onClose} widthClass="max-w-lg">
      <AppointmentForm initialPatientId={initialPatientId} onCancel={onClose} onBooked={onBooked} />
    </Modal>
  );
}

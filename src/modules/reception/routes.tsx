import { Route, Navigate } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import UnderDevelopment from "../../shared/components/UnderDevelopment";
import ReceptionLayout from "./components/ReceptionLayout";
import ReceptionDashboardPage from "./pages/ReceptionDashboardPage";
import PatientsPage from "./pages/PatientsPage";
import PatientAddPage from "./pages/PatientAddPage";
import PatientFilePage from "./pages/PatientFilePage";
import AppointmentsSchedulePage from "./pages/AppointmentsSchedulePage";
import AppointmentBookPage from "./pages/AppointmentBookPage";
import CheckinPage from "./pages/CheckinPage";
import QueuePage from "./pages/QueuePage";
import VisitPage from "./pages/VisitPage";

/**
 * Routes for the "reception" module. Screen ids/labels still come from the
 * shared navigation config (single source of truth for the TopNav dropdown),
 * but each screen now maps to a real page component instead of the generic
 * UnderDevelopment placeholder. Screens outside the current build phase
 * (referrals, insurance, invoices, payments) keep rendering the shared
 * placeholder until they're implemented — the URL structure won't change.
 */
const module = findModule("reception")!;

function screenLabel(id: string) {
  return module.screens.find((s) => s.id === id)?.label ?? id;
}

export const receptionRoutes = (
  <Route path={module.id} element={<ReceptionLayout />}>
    <Route index element={<Navigate to="home" replace />} />

    <Route path="home" element={<ReceptionDashboardPage />} />

    <Route path="patients">
      <Route index element={<Navigate to="list" replace />} />
      <Route path="list" element={<PatientsPage />} />
      <Route path="add" element={<PatientAddPage />} />
      <Route path="file" element={<PatientFilePage />} />
    </Route>

    <Route path="visit" element={<VisitPage />} />

    <Route path="appointments">
      <Route index element={<Navigate to="schedule" replace />} />
      <Route path="book" element={<AppointmentBookPage />} />
      <Route path="schedule" element={<AppointmentsSchedulePage />} />
    </Route>

    <Route path="checkin" element={<CheckinPage />} />
    <Route path="queue" element={<QueuePage />} />

    <Route path="referrals" element={<UnderDevelopment moduleLabel={module.label} screenLabel={screenLabel("referrals")} />} />
    <Route path="insurance" element={<UnderDevelopment moduleLabel={module.label} screenLabel={screenLabel("insurance")} />} />
    <Route path="invoices" element={<UnderDevelopment moduleLabel={module.label} screenLabel={screenLabel("invoices")} />} />
    <Route path="payments" element={<UnderDevelopment moduleLabel={module.label} screenLabel={screenLabel("payments")} />} />
  </Route>
);

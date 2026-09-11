import { Route, Navigate } from "react-router-dom";
import ReceptionLayout from "./components/ReceptionLayout";
import ClinicReceptionPage from "./pages/ClinicReceptionPage";
import SurgeryReceptionPage from "./pages/SurgeryReceptionPage";
import AppointmentBookPage from "./pages/AppointmentBookPage";
import PatientSearchPage from "./pages/PatientSearchPage";

/**
 * Routes for the "reception" module. Reception has no dashboard/overview
 * screen of its own — opening the module from the TopNav lands directly on
 * its primary operational screen ("استقبال العيادات"). Every screen id here
 * matches the "reception" entry in the shared navigation config 1:1.
 */
export const receptionRoutes = (
  <Route path="reception" element={<ReceptionLayout />}>
    <Route index element={<Navigate to="clinic-reception" replace />} />
    <Route path="clinic-reception" element={<ClinicReceptionPage />} />
    <Route path="surgery-reception" element={<SurgeryReceptionPage />} />
    <Route path="book-appointment" element={<AppointmentBookPage />} />
    <Route path="search" element={<PatientSearchPage />} />
  </Route>
);

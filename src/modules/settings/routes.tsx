import { Route, Navigate } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import { buildModuleRoutes } from "../../shared/utils/buildModuleRoutes";
import DoctorsSettingsPage from "./pages/DoctorsSettingsPage";
import AppointmentManagementPage from "./pages/AppointmentManagementPage";
import AppointmentSettingsPage from "./pages/AppointmentSettingsPage";
import VisitTypesSettingsPage from "./pages/VisitTypesSettingsPage";
import WorkingHoursSettingsPage from "./pages/WorkingHoursSettingsPage";

/**
 * Routes for the "settings" module. Screen ids/labels still come from the
 * shared navigation config. Screens with a real implementation are wired
 * explicitly below; every other screen still falls back to the shared
 * UnderDevelopment placeholder via buildModuleRoutes, so adding a new
 * settings screen to navigation.ts keeps working automatically without
 * touching this file.
 */
const module = findModule("settings")!;
const firstScreenId = module.screens[0]?.id;

// Screens fully handled here (skipped when falling back to buildModuleRoutes).
const HANDLED_IDS = new Set(["doctors", "appointments", "visit-types", "working-hours"]);
const remainingScreens = module.screens.filter((s) => !HANDLED_IDS.has(s.id));

export const settingsRoutes = (
  <Route path={module.id}>
    {firstScreenId && (
      <Route index element={<Navigate to={firstScreenId} replace />} />
    )}

    <Route path="doctors" element={<DoctorsSettingsPage />} />

    {/* "إدارة المواعيد" — the booked-appointments list moved out of Reception,
        plus its own booking-rule settings (slot duration, buffer, same-day). */}
    <Route path="appointments">
      <Route index element={<Navigate to="list" replace />} />
      <Route path="list" element={<AppointmentManagementPage />} />
      <Route path="settings" element={<AppointmentSettingsPage />} />
    </Route>

    <Route path="visit-types" element={<VisitTypesSettingsPage />} />
    <Route path="working-hours" element={<WorkingHoursSettingsPage />} />

    {buildModuleRoutes(module.label, remainingScreens)}
  </Route>
);

import { Route, Navigate } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import { buildModuleRoutes } from "../../shared/utils/buildModuleRoutes";
import UnderDevelopment from "../../shared/components/UnderDevelopment";
import DoctorsSettingsPage from "./pages/DoctorsSettingsPage";
import AppointmentManagementPage from "./pages/AppointmentManagementPage";
import AppointmentSettingsPage from "./pages/AppointmentSettingsPage";
import VisitTypesSettingsPage from "./pages/VisitTypesSettingsPage";
import ServicesCatalogPage from "./pages/ServicesCatalogPage";
import ContractsSettingsPage from "./pages/ContractsSettingsPage";
import WorkingHoursSettingsPage from "./pages/WorkingHoursSettingsPage";
import BackupSettingsPage from "./pages/BackupSettingsPage";
// شاشات الموارد البشرية التي تُدار من الإعدادات (الملفات باقية في موديول hr لأنها تعتمد على خدماته).
import EmployeesListPage from "../hr/pages/EmployeesListPage";
import AddEmployeePage from "../hr/pages/AddEmployeePage";
import ShiftsPage from "../hr/pages/ShiftsPage";
import EmployeeCardPage from "../hr/pages/EmployeeCardPage";
import LeaveSystemsPage from "../hr/pages/LeaveSystemsPage";
import LeaveTypesPage from "../hr/pages/LeaveTypesPage";
import LateSystemsPage from "../hr/pages/LateSystemsPage";
import PermissionSystemsPage from "../hr/pages/PermissionSystemsPage";
import ContractPolicyPage from "../hr/pages/ContractPolicyPage";
import DepartmentsPage from "./pages/DepartmentsPage";
import SalarySystemsPage from "./pages/SalarySystemsPage";
import PayrollSettingsPage from "../hr/pages/PayrollSettingsPage";
import MasterDataPage from "./pages/MasterDataPage";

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
const HANDLED_IDS = new Set(["doctors", "appointments", "visit-types", "services", "contracts", "working-hours", "backup", "hr", "org-structure", "master-data"]);
const remainingScreens = module.screens.filter((s) => !HANDLED_IDS.has(s.id));

export const settingsRoutes = (
  <Route path={module.id}>
    {firstScreenId && (
      <Route index element={<Navigate to={firstScreenId} replace />} />
    )}

    <Route path="doctors" element={<DoctorsSettingsPage />} />

    {/* «الهيكل التنظيمي»: الأقسام والمسميات والوحدات والفروع والغرف. */}
    <Route path="org-structure">
      <Route index element={<Navigate to="departments" replace />} />
      <Route path="departments" element={<DepartmentsPage />} />
      <Route path="units" element={<MasterDataPage key="units" kind="units" />} />
      <Route path="job-titles" element={<MasterDataPage key="jobTitles" kind="jobTitles" />} />
      <Route path="branches" element={<MasterDataPage key="branches" kind="branches" />} />
      <Route path="rooms" element={<MasterDataPage key="rooms" kind="rooms" />} />
    </Route>

    <Route path="master-data">
      <Route index element={<Navigate to="governorates" replace />} />
      <Route path="governorates" element={<MasterDataPage key="governorates" kind="governorates" />} />
      <Route path="areas" element={<MasterDataPage key="areas" kind="areas" />} />
      <Route path="nationalities" element={<MasterDataPage key="nationalities" kind="nationalities" />} />
    </Route>

    {/* "إدارة المواعيد" — the booked-appointments list moved out of Reception,
        plus its own booking-rule settings (slot duration, buffer, same-day). */}
    <Route path="appointments">
      <Route index element={<Navigate to="list" replace />} />
      <Route path="list" element={<AppointmentManagementPage />} />
      <Route path="settings" element={<AppointmentSettingsPage />} />
    </Route>

    <Route path="visit-types" element={<VisitTypesSettingsPage />} />
    <Route path="services" element={<ServicesCatalogPage />} />
    <Route path="contracts" element={<ContractsSettingsPage />} />
    <Route path="working-hours" element={<WorkingHoursSettingsPage />} />
    <Route path="backup" element={<BackupSettingsPage />} />

    {/* الإعدادات ← الموارد البشرية: توزيع شيفتات الموظفين وإضافتهم ومواعيد الشيفتات وكارت الموظف */}
    <Route path="hr">
      <Route index element={<Navigate to="employees" replace />} />
      <Route path="employees" element={<EmployeesListPage />} />
      <Route path="add-employee" element={<AddEmployeePage />} />
      <Route path="shifts" element={<ShiftsPage />} />
      <Route path="employee-card" element={<EmployeeCardPage />} />
      <Route path="salary-systems" element={<SalarySystemsPage />} />
      <Route path="payroll-settings" element={<PayrollSettingsPage />} />
      <Route path="leave-systems" element={<LeaveSystemsPage />} />
      <Route path="leave-types" element={<LeaveTypesPage />} />
      <Route path="late-systems" element={<LateSystemsPage />} />
      <Route path="permission-systems" element={<PermissionSystemsPage />} />
      <Route path="salary-items" element={<UnderDevelopment moduleLabel={module.label} screenLabel="بنـــود المرتبــــات" showScreenName />} />
      <Route path="employee-contracts" element={<ContractPolicyPage />} />
      <Route path="hiring-documents" element={<UnderDevelopment moduleLabel={module.label} screenLabel="مسوغات التعـيين" showScreenName />} />
    </Route>

    {buildModuleRoutes(module.label, remainingScreens)}
  </Route>
);

import { Route, Navigate, useLocation } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import { buildModuleRoutes } from "../../shared/utils/buildModuleRoutes";
import EmployeeAttendancePage from "./pages/EmployeeAttendancePage";
import AttendanceDetailsPage from "./pages/AttendanceDetailsPage";
import DeductionsAdditionsPage from "./pages/DeductionsAdditionsPage";
import LeavesPage from "./pages/LeavesPage";

/**
 * Routes for the "hr" module. Screen labels/ids come from the shared
 * navigation config (single source of truth). Screens with a real
 * implementation are wired explicitly below; every other screen still falls
 * back to the shared UnderDevelopment placeholder via buildModuleRoutes.
 */
const module = findModule("hr")!;
const firstScreenId = module.screens[0]?.id;

// Screens fully handled here (skipped when falling back to buildModuleRoutes).
// «تفاصيل الحضور والانصراف» و«طلبات الإجازات» عنصران مباشران في القائمة بمساريهما
// الأصليين (attendance/details, leaves/requests) المعرّفين صراحةً أدناه.
const HANDLED_IDS = new Set([
  "employee-attendance",
  "deductions-additions",
  "attendance-details",
  "leave-requests",
]);
const remainingScreens = module.screens.filter((s) => !HANDLED_IDS.has(s.id));

/** تحويل المسارات القديمة (hr/employees/..., hr/shifts) إلى مكانها الجديد في الإعدادات مع الحفاظ على الـ query. */
function MovedTo({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

export const hrRoutes = (
  <Route path={module.id}>
    {firstScreenId && (
      <Route index element={<Navigate to={firstScreenId} replace />} />
    )}

    <Route path="employee-attendance" element={<EmployeeAttendancePage />} />
    <Route path="employees/add" element={<MovedTo to="/settings/hr/add-employee" />} />
    <Route path="employees/list" element={<MovedTo to="/settings/hr/employees" />} />
    <Route path="shifts" element={<MovedTo to="/settings/hr/shifts" />} />
    <Route path="attendance/details" element={<AttendanceDetailsPage />} />
    <Route path="deductions-additions" element={<DeductionsAdditionsPage />} />
    {/* المسار القديم (الرواتب ← الخصومات) قبل نقل الشاشة إلى القائمة الرئيسية للموارد البشرية. */}
    <Route path="payroll/deductions" element={<MovedTo to="/hr/deductions-additions" />} />
    <Route path="leaves/requests" element={<LeavesPage />} />

    {buildModuleRoutes(module.label, remainingScreens)}
  </Route>
);

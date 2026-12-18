import LeavesPage from "./pages/LeavesPage";
import { Route, Navigate, useLocation } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import UnderDevelopment from "../../shared/components/UnderDevelopment";
import EmployeeAttendancePage from "./pages/EmployeeAttendancePage";
import AttendanceDetailsPage from "./pages/AttendanceDetailsPage";
import DeductionsAdditionsPage from "./pages/DeductionsAdditionsPage";
import WorkerContractsPage from "./pages/WorkerContractsPage";
import PayrollRunPage from "./pages/PayrollRunPage";

/**
 * Routes for the "hr" module. Screen labels/ids come from the shared
 * navigation config (single source of truth). Screens with a real
 * implementation are wired explicitly below; every other screen still falls
 * back to the shared UnderDevelopment placeholder via buildModuleRoutes.
 */
const module = findModule("hr")!;
const firstScreenId = module.screens[0]?.id;

// Screens fully handled here (skipped when falling back to buildModuleRoutes).
// «تفاصيل الحضور والانصراف» عنصر مباشر في القائمة بمساره الأصلي (attendance/details) المعرّف صراحةً أدناه.
const HANDLED_IDS = new Set([
  "employee-attendance",
  "deductions-additions",
  "attendance-details",
  "leaves",
  "worker-contracts",
  "payroll-run",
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
    <Route path="leaves" element={<LeavesPage />} />
    <Route path="worker-contracts" element={<WorkerContractsPage />} />
    <Route path="payroll-run" element={<PayrollRunPage />} />

    {/* الشاشات غير المطورة: تعرض اسمها ورسالة «هذه الشاشة تحت التطوير» فقط. */}
    {remainingScreens.map((s) => (
      <Route
        key={s.id}
        path={s.id}
        element={<UnderDevelopment moduleLabel={module.label} screenLabel={s.label} showScreenName />}
      />
    ))}
  </Route>
);

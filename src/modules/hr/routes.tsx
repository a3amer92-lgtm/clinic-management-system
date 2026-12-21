import LeavesPage from "./pages/LeavesPage";
import { Route, Navigate, useLocation } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import UnderDevelopment from "../../shared/components/UnderDevelopment";
import EmployeeAttendancePage from "./pages/EmployeeAttendancePage";
import AttendanceDetailsPage from "./pages/AttendanceDetailsPage";
import DeductionsAdditionsPage from "./pages/DeductionsAdditionsPage";
import WorkerContractsPage from "./pages/WorkerContractsPage";
import PayrollRunPage from "./pages/PayrollRunPage";
import StaffListPage from "./pages/StaffListPage";
import AdvancesHubPage from "./pages/AdvancesHubPage";
import OfficialHolidaysPage from "./pages/OfficialHolidaysPage";
import PermissionRequestsPage from "./pages/PermissionRequestsPage";

/**
 * Routes for the "hr" module. Screen labels/ids come from the shared
 * navigation config (single source of truth). Screens with a real
 * implementation are wired explicitly below; every other screen still falls
 * back to the shared UnderDevelopment placeholder via buildModuleRoutes.
 */
const module = findModule("hr")!;
// صفحة الدخول الافتراضية للموديول تبقى «حركات البصمة» كما كانت (قائمة الموظفين شاشة إضافية لا تغيّر نقطة الدخول).
const firstScreenId = "employee-attendance";

// Screens fully handled here (skipped when falling back to buildModuleRoutes).
// «تفاصيل الحضور والانصراف» عنصر مباشر في القائمة بمساره الأصلي (attendance/details) المعرّف صراحةً أدناه.
const HANDLED_IDS = new Set([
  "staff-list",
  "advances",
  "employee-attendance",
  "deductions-additions",
  "attendance-details",
  "leaves",
  "permission-requests",
  "official-holidays",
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

    <Route path="staff-list" element={<StaffListPage />} />
    <Route path="advances" element={<AdvancesHubPage />} />
    <Route path="employee-attendance" element={<EmployeeAttendancePage />} />
    <Route path="employees/add" element={<MovedTo to="/settings/hr/add-employee" />} />
    <Route path="employees/list" element={<MovedTo to="/settings/hr/employees" />} />
    <Route path="shifts" element={<MovedTo to="/settings/hr/shifts" />} />
    <Route path="attendance/details" element={<AttendanceDetailsPage />} />
    <Route path="deductions-additions" element={<DeductionsAdditionsPage />} />
    {/* المسار القديم (الرواتب ← الخصومات) قبل نقل الشاشة إلى القائمة الرئيسية للموارد البشرية. */}
    <Route path="payroll/deductions" element={<MovedTo to="/hr/deductions-additions" />} />
    <Route path="leaves" element={<LeavesPage />} />
    <Route path="permission-requests" element={<PermissionRequestsPage />} />
    <Route path="official-holidays" element={<OfficialHolidaysPage />} />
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

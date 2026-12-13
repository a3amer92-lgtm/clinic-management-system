import { Route, Navigate } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import { buildModuleRoutes } from "../../shared/utils/buildModuleRoutes";
import AttendanceMovementsReportPage from "./pages/AttendanceMovementsReportPage";

/**
 * Routes for the "reports" module. Screen labels/ids come from the shared
 * navigation config (single source of truth). Screens with a real
 * implementation are wired explicitly below; every other screen still falls
 * back to the shared UnderDevelopment placeholder via buildModuleRoutes.
 */
const module = findModule("reports")!;
const firstScreenId = module.screens[0]?.id;

// تقارير الموارد البشرية: التقرير الحقيقي يُربط صراحةً، وباقي الشاشات تبقى placeholder.
const HR_REAL_REPORTS = new Set(["attendance-movements"]);
const remainingScreens = module.screens.map((s) =>
  s.id === "hr" ? { ...s, children: s.children?.filter((c) => !HR_REAL_REPORTS.has(c.id)) } : s
);

export const reportsRoutes = (
  <Route path={module.id}>
    {firstScreenId && (
      <Route index element={<Navigate to={firstScreenId} replace />} />
    )}

    <Route path="hr/attendance-movements" element={<AttendanceMovementsReportPage />} />

    {buildModuleRoutes(module.label, remainingScreens)}
  </Route>
);

import { Outlet } from "react-router-dom";
import ReceptionTabs from "./ReceptionTabs";

/**
 * The shared ReceptionDataProvider is mounted higher up, in AppLayout, so
 * that both the Main Dashboard's reception section and Settings' "إدارة
 * المواعيد" can read/update the same live data — not just Reception's own
 * pages. This layout only adds the module's internal tabs.
 */
export default function ReceptionLayout() {
  return (
    <div className="flex flex-col gap-4">
      <ReceptionTabs />
      <Outlet />
    </div>
  );
}

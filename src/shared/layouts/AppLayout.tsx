import { Outlet } from "react-router-dom";
import { ReceptionDataProvider } from "../../modules/reception/context/ReceptionDataContext";
import TopNav from "../components/TopNav";
import Header from "../components/Header";

/**
 * ReceptionDataProvider is mounted here (not inside the reception module's
 * own layout) so the Main Dashboard's per-module sections and Settings'
 * "إدارة المواعيد" page can read and update the same shared mock data
 * (patients, doctors, appointments, clinic/surgery receptions) that
 * Reception's own screens use — a single source of truth instead of a
 * second, out-of-sync copy of the same data.
 */
export default function AppLayout() {
  return (
    <ReceptionDataProvider>
      <div dir="rtl" className="min-h-screen bg-slate-50 flex flex-col text-slate-800">
        <Header />
        <TopNav />

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </ReceptionDataProvider>
  );
}

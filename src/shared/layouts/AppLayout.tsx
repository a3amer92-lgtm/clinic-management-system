import { Outlet } from "react-router-dom";
import TopNav from "../components/TopNav";
import Header from "../components/Header";

export default function AppLayout() {
  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 flex flex-col text-slate-800">
      <Header />
      <TopNav />

      <main className="flex-1 overflow-y-auto p-4 lg:p-6">
        <Outlet />
      </main>
    </div>
  );
}

import { useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Bell, ChevronDown, LogOut, Search, CircleUserRound, Stethoscope,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { findModule } from "../data/navigation";
import InstallAppButton from "./InstallAppButton";

export default function Header() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const segments = location.pathname.split("/").filter(Boolean);
  const mod = findModule(segments[0]);
  const screen = mod?.screens.find((s) => s.id === segments[1]);
  const child = screen?.children?.find((c) => c.id === segments[2]);

  const moduleLabel = mod?.label ?? "لوحة التحكم";
  const screenLabel = screen?.label;
  const childLabel = child?.label;

  if (!user) return null;

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center gap-3 px-4 lg:px-6 shrink-0">
      <div className="hidden lg:flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-xl bg-teal-700 flex items-center justify-center shrink-0">
          <Stethoscope className="w-5 h-5 text-white" strokeWidth={1.75} />
        </div>
        <div className="leading-tight overflow-hidden">
          <p className="font-bold text-slate-800 text-sm whitespace-nowrap">Clinic Management</p>
          <p className="text-xs text-slate-400 whitespace-nowrap">نظام إدارة العيادات</p>
        </div>
      </div>

      <div className="w-px h-8 bg-slate-200 hidden lg:block" />

      <div className="leading-tight">
        <p className="text-sm font-semibold text-slate-800">{moduleLabel}</p>
        {(screenLabel || childLabel) && (
          <p className="text-xs text-slate-400">{screenLabel}{childLabel ? ` / ${childLabel}` : ""}</p>
        )}
      </div>

      <div className="flex-1 hidden md:flex justify-center max-w-md mx-auto">
        <div className="relative w-full max-w-xs">
          <Search className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="بحث سريع..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-sm text-slate-600 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-300"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 mr-auto lg:mr-0">
        <InstallAppButton />

        <button className="relative w-9 h-9 rounded-xl hover:bg-slate-50 flex items-center justify-center text-slate-500">
          <Bell className="w-[18px] h-[18px]" />
          <span className="absolute top-1.5 left-2 w-1.5 h-1.5 bg-rose-500 rounded-full" />
        </button>

        <div className="relative">
          <button onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-slate-50">
            <div className="w-8 h-8 rounded-full bg-sky-100 flex items-center justify-center">
              <CircleUserRound className="w-5 h-5 text-sky-700" />
            </div>
            <span className="hidden sm:block text-sm text-slate-600 font-medium">{user.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          </button>
          {menuOpen && (
            <div className="absolute left-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-slate-100">
                <p className="text-sm font-medium text-slate-700">{user.name}</p>
                <p className="text-xs text-slate-400 mt-0.5">{user.role}</p>
              </div>
              <button
                onClick={logout}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                تسجيل الخروج
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

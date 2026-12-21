import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  ChevronDown, LogOut, CircleUserRound, Stethoscope,
  CalendarDays, Clock,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { ThemeToggle } from "../ui";
import MobileNavDrawer from "./MobileNavDrawer";
import { useWindowManager } from "../windows/WindowManagerContext";
import { screenTitle } from "../windows/resolveScreen";
import ScreenTitle from "./ScreenTitle";

export default function Header() {
  const { user, logout } = useAuth();
  const { guardDiscard } = useWindowManager();
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(new Date());
  const { pathname } = useLocation();
  const title = screenTitle(pathname);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!user) return null;

  const dateStr = now.toLocaleDateString("ar-EG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const timeStr = now.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  return (
    <header className="relative max-lg:sticky max-lg:top-0 max-lg:z-30 bg-[#EAF1FD] dark:bg-slate-900 border-b border-primary-100/70 dark:border-slate-800 shrink-0 transition-colors">
      <div className="relative h-12 flex items-center px-4 lg:px-6">

      {/* حقل المستخدم على أقصى الشمال */}
      <div className="absolute left-4 lg:left-6 flex items-center gap-3">
        {/* فاصل رأسي بين اسم الشاشة وحقل المستخدم */}
        <div className="hidden lg:block w-px h-6 bg-primary-200/80 dark:bg-slate-700" aria-hidden="true" />
        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex items-center gap-2.5 pl-1 pr-1.5 py-1 rounded-full hover:bg-white/70 dark:hover:bg-slate-800 transition-colors"
          >
            <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-sky-900 flex items-center justify-center">
              <CircleUserRound className="w-4 h-4 text-primary-700 dark:text-sky-300" />
            </div>
            <span className="hidden sm:block text-sm text-slate-700 dark:text-slate-300 font-medium">
              {user.name}
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 mt-2 w-52 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden z-50">

              {/* معلومات المستخدم */}
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {user.name}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">{user.role}</p>
              </div>

              {/* زر تبديل الوضع */}
              <ThemeToggle showLabel />

              {/* تسجيل الخروج */}
              <button
                onClick={() => guardDiscard(logout, "تسجيل الخروج بدون حفظ")}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                تسجيل الخروج
              </button>
            </div>
          )}
        </div>
      </div>

      {/* التاريخ والوقت في المنتصف */}
      <div className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center gap-3 bg-white/80 dark:bg-slate-800 border border-white dark:border-slate-700 rounded-full px-4 h-8 shadow-[0_1px_4px_rgba(37,84,199,0.08)] pointer-events-none transition-colors">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-primary-700 dark:text-primary-400" strokeWidth={2} />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
            {dateStr}
          </span>
        </div>
        <div className="w-px h-5 bg-slate-300/80 dark:bg-slate-600" />
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary-700 dark:text-primary-400" strokeWidth={2} />
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
            {timeStr}
          </span>
        </div>
      </div>

      {/* المجموعة على أقصى اليمين */}
      <div className="absolute right-4 lg:right-6 flex items-center gap-3 pointer-events-none">
        <MobileNavDrawer />
        <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center shrink-0 shadow-sm">
          <Stethoscope className="w-[15px] h-[15px] text-white" strokeWidth={1.75} />
        </div>
        <div className="leading-tight">
          <p className="font-bold text-slate-900 dark:text-slate-100 text-[13px] leading-tight whitespace-nowrap">
            Clinic Management
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            نظام إدارة العيادات
          </p>
        </div>
      </div>

      </div>

      {/* اسم الشاشة المفتوحة: بين المستخدم والتاريخ، وفي العروض الأصغر من 1024px في سطر مستقل */}
      {title && (
        <div className="flex justify-center px-4 pb-2 lg:absolute lg:top-0 lg:h-12 lg:items-center lg:pb-0 lg:left-60 lg:right-[calc(50%+10rem)] lg:px-0 pointer-events-none">
          <ScreenTitle title={title} pathname={pathname} />
        </div>
      )}
    </header>
  );
}
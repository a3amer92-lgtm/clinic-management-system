import { Fragment, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AppWindow, CalendarDays, ChevronDown, Plus, Search, Copy, ClipboardPaste, Printer, Save, Trash2, X } from "lucide-react";
import { useAllowedModules } from "../hooks/useAllowedModules";
import type { NavModule } from "../types/navigation";
import Toolbar, { type ToolbarAction } from "../ui/Toolbar";
import { useTodayBookingsControl } from "../context/TodayBookingsContext";
import { useToolbar } from "../context/ToolbarContext";
import { useWindowManager } from "../windows/WindowManagerContext";
import CascadingMenu from "./CascadingMenu";
import WindowsMenuList from "./WindowsMenu";

const MENU_MARGIN = 12;
const MAX_MENU_WIDTH = 264;
const WINDOWS_MENU_WIDTH = 320;
/** معرّف قائمة «النوافذ» ضمن نفس آلية فتح/إغلاق القوائم المنسدلة. */
const WINDOWS_MENU_ID = "__windows__";
/** dashboard آخراً في الترتيب. */
const orderModules = (modules: ReturnType<typeof useAllowedModules>) => [...modules.filter((m) => m.id !== "dashboard"), ...modules.filter((m) => m.id === "dashboard")];
const NAV_BTN =
  "group inline-flex items-center gap-1.5 max-[1679px]:gap-1 h-8 px-2.5 max-[1679px]:px-2 rounded-lg text-sm max-[1679px]:text-[13px] whitespace-nowrap shrink-0 transition-colors duration-150";
/**
 * أسماء الأقسام ظاهرة دائمًا. بين 1100 و1439px (مثلًا مع تكبير المتصفح) تُخفى الأيقونات والأسهم
 * لتوفير المساحة، وتحت 1100px فقط تعود الأيقونات مع إخفاء الأسماء (تظهر كتلميح).
 */
const NAV_LABEL = "max-[1099px]:sr-only";
const NAV_ICON = "min-[1100px]:hidden";
const NAV_ACTIVE = "bg-primary-700 text-white font-semibold shadow-[0_2px_6px_rgba(37,84,199,0.3)] dark:bg-primary-600";
const NAV_IDLE =
  "text-slate-700 dark:text-slate-300 font-medium hover:bg-primary-50 hover:text-primary-700 dark:hover:bg-primary-950/50 dark:hover:text-primary-300";
/** فاصل رأسي خفيف بين أقسام التنقل (يُخفى بجوار القسم النشط). */
function NavSeparator({ hidden }: { hidden: boolean }) {
  return <span aria-hidden="true" className={`w-px h-3.5 shrink-0 bg-slate-200 dark:bg-slate-700 ${hidden ? "opacity-0" : ""}`} />;
}
const CLINIC_RECEPTION_PATH = "/reception/clinic-reception";

/** في شاشة استقبال العيادات فقط: تفعيل «إضافة» و«حفظ» و«بحث» بإجراءات الشاشة. */
function withReceptionActions(
  base: ToolbarAction[],
  control: NonNullable<ReturnType<typeof useTodayBookingsControl>>,
): ToolbarAction[] {
  const a = control.actions;
  if (!a) return base;
  return base.map((x) => {
    if (x.id === "add" && a.add) return { ...x, onClick: a.add, shortcut: "Alt+N" };
    if (x.id === "save" && a.save) return { ...x, onClick: a.save, shortcut: "Ctrl+S", disabled: control.saveDisabled };
    if (x.id === "search" && a.search) return { ...x, onClick: a.search, shortcut: "Alt+F" };
    return x;
  });
}

const TOOLBAR_ACTIONS: ToolbarAction[] = [
  { id: "add", label: "إضافة", icon: Plus, variant: "primary", onClick: () => {} },
  { id: "search", label: "بحث", icon: Search, onClick: () => {} },
  { id: "copy", label: "نسخ", icon: Copy, onClick: () => {} },
  { id: "paste", label: "لصق", icon: ClipboardPaste, onClick: () => {} },
  { id: "print", label: "طباعة", icon: Printer, onClick: () => {} },
  { id: "save", label: "حفظ", icon: Save, variant: "success", onClick: () => {} },
  { id: "delete", label: "حذف", icon: Trash2, variant: "danger", onClick: () => {} },
  { id: "exit", label: "خروج", icon: X, variant: "danger", onClick: () => {} },
];

export default function TopNav() {
  const location = useLocation();
  const { windows, activeKey, closeActive, openScreen } = useWindowManager();
  const allowedModules = useAllowedModules();
  const NAV_ORDER = orderModules(allowedModules);

  const segments = location.pathname.split("/").filter(Boolean);
  const activeModuleId = segments[0];

  // زر «حجوزات اليوم»: يظهر فقط في شاشة استقبال العيادات (وهي المسجِّلة لحالته).
  const todayBookings = useTodayBookingsControl();
  const bookings =
    location.pathname.replace(/\/+$/, "") === CLINIC_RECEPTION_PATH ? todayBookings : null;
  const toolbarActions: ToolbarAction[] = bookings
    ? [
        {
          id: "today-bookings",
          label: "حجوزات اليوم",
          icon: CalendarDays,
          showLabel: true,
          active: bookings.visible,
          badge: bookings.count,
          shortcut: "Alt+B",
          onClick: bookings.toggle,
        },
        ...withReceptionActions(TOOLBAR_ACTIONS, bookings),
      ]
    : TOOLBAR_ACTIONS;
  // أزرار تسجّلها الشاشة المفتوحة عبر useToolbarActions (مثل «إضافة» في الإجازات والخصومات):
  // تستبدل وظيفة الزر فقط (onClick/disabled/shortcut) دون أي تغيير في شكله أو ترتيبه.
  const { actions: screenActions } = useToolbar();
  const withScreenActions = toolbarActions.map((a) => {
    const r = screenActions.find((x) => x.id === a.id);
    return r ? { ...a, onClick: r.onClick, disabled: r.disabled, shortcut: r.shortcut ?? a.shortcut, ...(r.menu ? { menu: r.menu } : null) } : a;
  });
  // «خروج» يغلق الشاشة الحالية (مع تنبيه لو بها تغييرات غير محفوظة).
  const toolbarActionsWithExit = withScreenActions.map((a) =>
    a.id === "exit" ? { ...a, onClick: closeActive, disabled: !activeKey } : a,
  );

  const [openModuleId, setOpenModuleId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const barRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  function openModule(mod: NavModule) {
    if (!mod.screens.length) {
      go(`/${mod.id}`);
      return;
    }
    toggleMenu(mod.id, MAX_MENU_WIDTH);
  }

  /** يفتح/يغلق قائمة منسدلة (موديول أو «النوافذ») تحت زرّها. */
  function toggleMenu(id: string, maxWidth: number) {
    if (openModuleId === id) {
      setOpenModuleId(null);
      return;
    }
    const btn = buttonRefs.current[id];
    if (btn) {
      const width = Math.min(maxWidth, window.innerWidth - MENU_MARGIN * 2);
      const rect = btn.getBoundingClientRect();
      let left = rect.left + rect.width / 2;
      const half = width / 2;
      left = Math.min(Math.max(left, half + MENU_MARGIN), window.innerWidth - half - MENU_MARGIN);
      setMenuPos({ top: rect.bottom + 8, left, width });
    }
    setOpenModuleId(id);
  }

  function go(path: string) {
    // لو الشاشة مفتوحة بالفعل ننتقل لنسختها الحالية بدل فتح نسخة جديدة.
    openScreen(path);
    setOpenModuleId(null);
  }

  // Close dropdown on outside click / Escape / horizontal scroll of the bar.
  useEffect(() => {
    if (!openModuleId) return;

    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (dropdownRef.current?.contains(target)) return;
      if (buttonRefs.current[openModuleId!]?.contains(target)) return;
      setOpenModuleId(null);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenModuleId(null);
    }
    function handleClose() {
      setOpenModuleId(null);
    }

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleClose);
    barRef.current?.addEventListener("scroll", handleClose);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleClose);
      barRef.current?.removeEventListener("scroll", handleClose);
    };
  }, [openModuleId]);

  // Close dropdown whenever the route changes.
  useEffect(() => {
    setOpenModuleId(null);
  }, [location.pathname]);

  const openModuleData = allowedModules.find((m) => m.id === openModuleId);

  return (
    <>
      {/* Desktop / tablet: شريط مضغوط (48px) = مجموعة التنقل + مجموعة أدوات النظام */}
      <div className="hidden lg:flex items-center h-11 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-[0_2px_6px_-2px_rgba(15,23,42,0.06)] relative z-30 transition-colors">

        {/* مجموعة التنقل بين الأقسام (يمين): كل الموديولات في صف واحد دون «المزيد» */}
        <div className="flex-1 min-w-0 h-full">
          <div ref={barRef} className="flex flex-nowrap items-center h-full gap-1 px-3 max-[1679px]:px-2">
            {/* Dashboard آخر الموديولات، قبل «النوافذ» */}
            {NAV_ORDER.map((mod, i) => {
              const Icon = mod.icon;
              const isActive = activeModuleId === mod.id;
              const isOpen = openModuleId === mod.id;
              const prev = NAV_ORDER[i - 1];
              const prevOn = !!prev && (activeModuleId === prev.id || openModuleId === prev.id);
              return (
                <Fragment key={mod.id}>
                {i > 0 && <NavSeparator hidden={prevOn || isActive || isOpen} />}
                <button
                  ref={(el) => { buttonRefs.current[mod.id] = el; }}
                  onClick={() => openModule(mod)}
                  title={mod.label}
                  aria-haspopup={mod.screens.length ? "menu" : undefined}
                  aria-expanded={mod.screens.length ? isOpen : undefined}
                  className={`${NAV_BTN} ${isActive || isOpen ? NAV_ACTIVE : NAV_IDLE}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${NAV_ICON}`} strokeWidth={1.75} />
                  <span className={isActive || isOpen ? "" : NAV_LABEL}>{mod.label}</span>
                  {mod.screens.length > 0 && (
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform duration-150 ${NAV_ICON} ${isOpen ? "rotate-180" : ""}`}
                    />
                  )}
                </button>
                </Fragment>
              );
            })}

            {/* «النوافذ»: الشاشات المفتوحة حاليًا */}
            <NavSeparator hidden={openModuleId === WINDOWS_MENU_ID || (!!NAV_ORDER.length && (activeModuleId === NAV_ORDER[NAV_ORDER.length - 1].id || openModuleId === NAV_ORDER[NAV_ORDER.length - 1].id))} />
            <button
              ref={(el) => { buttonRefs.current[WINDOWS_MENU_ID] = el; }}
              onClick={() => toggleMenu(WINDOWS_MENU_ID, WINDOWS_MENU_WIDTH)}
              title="النوافذ"
              aria-haspopup="menu"
              aria-expanded={openModuleId === WINDOWS_MENU_ID}
              className={`${NAV_BTN} ${openModuleId === WINDOWS_MENU_ID ? NAV_ACTIVE : NAV_IDLE}`}
            >
              <AppWindow className={`w-4 h-4 shrink-0 ${NAV_ICON}`} strokeWidth={1.75} />
              <span className={openModuleId === WINDOWS_MENU_ID ? "" : NAV_LABEL}>النوافذ</span>
              {windows.length > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-primary-700 text-white text-[11px] leading-[18px] font-semibold text-center">
                  {windows.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* فاصل رأسي خفيف بين المجموعتين */}
        <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 shrink-0" />

        {/* مجموعة أدوات النظام (يسار) */}
        <div className="flex items-center px-3 shrink-0">
          <Toolbar actions={toolbarActionsWithExit} className="!border-0 !bg-transparent !h-auto !px-0" />
        </div>
      </div>

      {/* Floating vertical panel for the selected module's screens (desktop only) */}
      {(openModuleData || openModuleId === WINDOWS_MENU_ID) && menuPos && (
        <div
          ref={dropdownRef}
          style={{ top: menuPos.top, left: menuPos.left - menuPos.width / 2, width: menuPos.width }}
          className="hidden lg:flex fixed z-40 flex-col bg-white dark:bg-slate-800 border border-primary-100 dark:border-slate-700 rounded-xl shadow-[0_10px_30px_-8px_rgba(37,84,199,0.22),0_2px_8px_rgba(15,23,42,0.06)] dark:shadow-black/50 transition-colors"
        >
          <div className="max-h-[70vh] overflow-y-auto p-1.5 flex flex-col gap-0.5">
            {openModuleData ? (
              <CascadingMenu
                key={openModuleData.id}
                moduleId={openModuleData.id}
                screens={openModuleData.screens}
                currentPath={location.pathname}
                onNavigate={go}
              />
            ) : (
              <WindowsMenuList onDone={() => setOpenModuleId(null)} />
            )}
          </div>
        </div>
      )}

      {/* الموبايل: الموديولات في القائمة الجانبية (MobileNavDrawer)؛ يبقى هنا زر «حجوزات اليوم» فقط. */}
      {bookings && (
        <div className="lg:hidden p-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={bookings.toggle}
            aria-pressed={bookings.visible}
            data-toggle-id="today-bookings"
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium transition-colors
              ${bookings.visible
                ? "bg-primary-50 dark:bg-primary-950/40 border-primary-100 dark:border-primary-800 text-primary-700 dark:text-primary-300 font-semibold"
                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"}`}
          >
            <CalendarDays className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="flex-1 text-right">حجوزات اليوم</span>
            {!!bookings.count && (
              <span className="min-w-5 h-5 px-1.5 rounded-full bg-primary-700 text-white text-[11px] leading-5 font-semibold text-center">
                {bookings.count}
              </span>
            )}
          </button>
        </div>
      )}
    </>
  );
}

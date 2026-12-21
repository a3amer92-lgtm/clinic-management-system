import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { AppWindow, ChevronDown, Menu, X } from "lucide-react";
import { useAllowedModules } from "../hooks/useAllowedModules";
import type { NavModule, NavScreen } from "../types/navigation";
import { useWindowManager } from "../windows/WindowManagerContext";
import WindowsMenuList from "./WindowsMenu";

const WINDOWS_ID = "__windows__";
const ROW = "w-full min-h-12 flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-right transition-colors";
const ROW_ACTIVE = "bg-[#EAF3FF] dark:bg-primary-950/50 font-semibold";
const ICON = "w-5 h-5 shrink-0 text-[#1976C8] dark:text-primary-300";
const SUB = "mt-1 mr-4 pr-3 border-r border-slate-200 dark:border-slate-700";

/** قائمة الموديولات للموبايل: زر ☰ في الهيدر + قائمة جانبية عائمة من اليمين. مخفية في الديسكتوب. */
export default function MobileNavDrawer() {
  const location = useLocation();
  const { windows, openScreen } = useWindowManager();
  const allowedModules = useAllowedModules();
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(56);
  const [expanded, setExpanded] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const pending = useRef<(() => void) | null>(null);

  const activeModuleId = location.pathname.split("/").filter(Boolean)[0];

  function openDrawer() {
    setTop(buttonRef.current?.closest("header")?.getBoundingClientRect().bottom ?? 56);
    setExpanded(null);
    // خطوة في سجل المتصفح حتى يغلق زر الرجوع القائمة بدل مغادرة الشاشة.
    window.history.pushState({ ...window.history.state, cmsDrawer: true }, "");
    setOpen(true);
  }

  /** يغلق القائمة (ويزيل خطوة السجل) ثم ينفّذ الإجراء، فلا يلغي الرجوعُ التنقلَ. */
  function close(then?: () => void) {
    if (pending.current) return;
    pending.current = then ?? (() => {});
    window.history.back();
  }

  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const desktop = window.matchMedia("(min-width: 1024px)");

    function onPop() {
      setOpen(false);
      const action = pending.current;
      pending.current = null;
      if (action) window.setTimeout(action);
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onDesktop = () => { if (desktop.matches) close(); };

    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onDesktop);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onDesktop);
    };
  }, [open]);

  const go = (path: string) => close(() => openScreen(path));

  function selectModule(mod: NavModule) {
    if (!mod.screens.length) go(`/${mod.id}`);
    else setExpanded((prev) => (prev === mod.id ? null : mod.id));
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={openDrawer}
        aria-label="القائمة"
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        className="lg:hidden pointer-events-auto w-10 h-10 -mr-2 shrink-0 rounded-xl flex items-center justify-center text-[#164477] dark:text-slate-200 hover:bg-[#EAF3FF] dark:hover:bg-slate-800"
      >
        <Menu className="w-6 h-6" />
      </button>

      {createPortal(
        <div dir="rtl" className="lg:hidden">
          <div
            data-testid="drawer-overlay"
            aria-hidden="true"
            onClick={() => close()}
            style={{ top }}
            className={`fixed inset-x-0 bottom-0 z-40 bg-slate-900/40 transition-all duration-300 ${open ? "opacity-100 visible" : "opacity-0 invisible"}`}
          />
          <nav
            id="mobile-nav-drawer"
            ref={panelRef}
            tabIndex={-1}
            aria-label="الموديولات"
            style={{ top }}
            className={`fixed right-0 bottom-0 z-40 w-[80%] max-w-[320px] flex flex-col rounded-l-2xl bg-[#FFFFFF] dark:bg-slate-900 text-[#164477] dark:text-slate-100 shadow-[-8px_0_24px_rgba(15,23,42,0.12)] outline-none transition-all duration-300 ease-out ${open ? "translate-x-0 visible" : "translate-x-full invisible"}`}
          >
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold">القائمة</span>
              <button type="button" onClick={() => close()} aria-label="إغلاق القائمة" className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#EAF3FF] dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-1">
              {allowedModules.map((mod) => {
                const Icon = mod.icon;
                const isExpanded = expanded === mod.id;
                const hasScreens = mod.screens.length > 0;
                return (
                  <div key={mod.id}>
                    <button
                      type="button"
                      onClick={() => selectModule(mod)}
                      aria-current={activeModuleId === mod.id ? "page" : undefined}
                      aria-expanded={hasScreens ? isExpanded : undefined}
                      className={`${ROW} ${activeModuleId === mod.id ? ROW_ACTIVE : "font-medium"}`}
                    >
                      <Icon className={ICON} strokeWidth={1.75} />
                      <span className="flex-1">{mod.label}</span>
                      {hasScreens && <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`} />}
                    </button>
                    {hasScreens && isExpanded && (
                      <div className={SUB}>
                        <ScreenList moduleId={mod.id} screens={mod.screens} currentPath={location.pathname} onNavigate={go} />
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-slate-200 dark:border-slate-800 pt-1">
                <button type="button" onClick={() => setExpanded((p) => (p === WINDOWS_ID ? null : WINDOWS_ID))} aria-expanded={expanded === WINDOWS_ID} className={`${ROW} font-medium`}>
                  <AppWindow className={ICON} strokeWidth={1.75} />
                  <span className="flex-1">النوافذ</span>
                  {windows.length > 0 && (
                    <span className="min-w-5 h-5 px-1.5 rounded-full bg-primary-700 text-white text-[11px] leading-5 font-semibold text-center">{windows.length}</span>
                  )}
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${expanded === WINDOWS_ID ? "rotate-180" : ""}`} />
                </button>
                {expanded === WINDOWS_ID && (
                  <div className={SUB}>
                    <WindowsMenuList run={close} />
                  </div>
                )}
              </div>
            </div>
          </nav>
        </div>,
        document.body,
      )}
    </>
  );
}

interface ScreenListProps {
  moduleId: string;
  screens: NavScreen[];
  currentPath: string;
  onNavigate: (path: string) => void;
  parentPath?: string;
}

/** شاشات الموديول (وأبناؤها) كقائمة رأسية مسطحة. */
function ScreenList({ moduleId, screens, currentPath, onNavigate, parentPath }: ScreenListProps) {
  return (
    <div className="flex flex-col gap-0.5">
      {screens.filter((s) => !s.hidden).map((screen) => {
        const path = parentPath ? `${parentPath}/${screen.id}` : `/${moduleId}/${screen.path ?? screen.id}`;
        if (screen.children?.length) {
          return (
            <div key={screen.id}>
              <p className="px-3 pt-2 pb-1 text-xs font-semibold opacity-70">{screen.label}</p>
              <ScreenList moduleId={moduleId} screens={screen.children} currentPath={currentPath} onNavigate={onNavigate} parentPath={path} />
            </div>
          );
        }
        return (
          <button
            key={screen.id}
            type="button"
            onClick={() => onNavigate(path)}
            className={`w-full min-h-11 text-right px-3 py-2 text-sm rounded-lg ${currentPath === path ? ROW_ACTIVE : ""}`}
          >
            {screen.label}
          </button>
        );
      })}
    </div>
  );
}

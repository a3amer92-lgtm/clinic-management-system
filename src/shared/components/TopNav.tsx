import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { MODULES } from "../data/navigation";
import type { NavModule, NavScreen } from "../types/navigation";

const MENU_MARGIN = 12;
const MAX_MENU_WIDTH = 264;

/**
 * Horizontal main-module navigation bar. Every module button shows its own
 * icon (from the shared MODULES config) next to its label — no
 * dropdown/chevron indicator. Selecting a module keeps the bar horizontal
 * and opens a floating vertical panel directly beneath it, listing that
 * module's screens. Only one panel is open at a time. The bar stays
 * horizontal at every breakpoint; on narrow screens it scrolls horizontally
 * instead of collapsing into a menu.
 */
export default function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();

  const segments = location.pathname.split("/").filter(Boolean);
  const activeModuleId = segments[0];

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
    if (openModuleId === mod.id) {
      setOpenModuleId(null);
      return;
    }
    const btn = buttonRefs.current[mod.id];
    if (btn) {
      const width = Math.min(MAX_MENU_WIDTH, window.innerWidth - MENU_MARGIN * 2);
      const rect = btn.getBoundingClientRect();
      let left = rect.left + rect.width / 2;
      const half = width / 2;
      left = Math.min(Math.max(left, half + MENU_MARGIN), window.innerWidth - half - MENU_MARGIN);
      setMenuPos({ top: rect.bottom + 8, left, width });
    }
    setOpenModuleId(mod.id);
  }

  function go(path: string) {
    navigate(path);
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

  const openModuleData = MODULES.find((m) => m.id === openModuleId);

  // --- Mobile-only vertical modules list ---------------------------------
  // Fully isolated from the desktop bar's state/logic above: its own state,
  // its own handlers, only reusing shared read-only data (MODULES) and the
  // shared `go` navigator + `DropdownItems` renderer for screens. Visible
  // below the `lg` breakpoint only; the desktop bar above is unaffected.
  const [mobileOpenId, setMobileOpenId] = useState<string | null>(null);

  useEffect(() => {
    setMobileOpenId(null);
  }, [location.pathname]);

  function toggleMobileModule(mod: NavModule) {
    if (!mod.screens.length) {
      go(`/${mod.id}`);
      return;
    }
    setMobileOpenId((prev) => (prev === mod.id ? null : mod.id));
  }

  return (
    <>
      {/* Desktop / tablet: horizontal module bar (unchanged) */}
      <div className="hidden lg:block bg-white border-b border-slate-200 relative z-30">
        <div
          ref={barRef}
          className="flex items-center gap-1 px-2 sm:px-4 overflow-x-auto"
        >
          {MODULES.map((mod) => {
            const Icon = mod.icon;
            const isActive = activeModuleId === mod.id;
            const isOpen = openModuleId === mod.id;
            return (
              <button
                key={mod.id}
                ref={(el) => { buttonRefs.current[mod.id] = el; }}
                onClick={() => openModule(mod)}
                className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-3.5 text-sm whitespace-nowrap shrink-0 transition-colors border-b-2
                  ${isActive || isOpen
                    ? "text-teal-800 font-semibold border-teal-700"
                    : "text-slate-600 font-medium border-transparent hover:text-teal-700 hover:border-teal-200"}`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
                {mod.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating vertical panel for the selected module's screens (desktop only: only ever opened via openModule() above) */}
      {openModuleData && menuPos && (
        <div
          ref={dropdownRef}
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width, transform: "translateX(-50%)" }}
          className="hidden lg:flex fixed z-40 flex-col bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 overflow-hidden"
        >
          <div className="max-h-[70vh] overflow-y-auto py-2 px-2 flex flex-col gap-0.5">
            <DropdownItems
              moduleId={openModuleData.id}
              screens={openModuleData.screens}
              currentPath={location.pathname}
              onNavigate={go}
            />
          </div>
        </div>
      )}

      {/* Mobile: modules stacked vertically, one per row, page-scrollable */}
      <nav className="lg:hidden flex flex-col gap-2 p-3 bg-white border-b border-slate-200">
        {MODULES.map((mod) => {
          const Icon = mod.icon;
          const isActive = activeModuleId === mod.id;
          const isExpanded = mobileOpenId === mod.id;
          const hasScreens = mod.screens.length > 0;

          return (
            <div key={mod.id} className="w-full">
              <button
                onClick={() => toggleMobileModule(mod)}
                className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl border text-sm transition-colors
                  ${isActive || isExpanded
                    ? "bg-teal-50 border-teal-200 text-teal-800 font-semibold"
                    : "bg-white border-slate-200 text-slate-600 font-medium hover:bg-slate-50"}`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                <span className="flex-1 text-right">{mod.label}</span>
                {hasScreens && (
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                )}
              </button>

              {hasScreens && isExpanded && (
                <div className="mt-1.5 mr-1 pr-3 border-r-2 border-teal-100 flex flex-col gap-0.5">
                  <DropdownItems
                    moduleId={mod.id}
                    screens={mod.screens}
                    currentPath={location.pathname}
                    onNavigate={go}
                  />
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </>
  );
}

interface DropdownItemsProps {
  moduleId: string;
  screens: NavScreen[];
  currentPath: string;
  onNavigate: (path: string) => void;
  parentPath?: string;
  depth?: number;
}

/** Renders a module's screens (and nested children) as a flat vertical list. */
function DropdownItems({ moduleId, screens, currentPath, onNavigate, parentPath, depth = 0 }: DropdownItemsProps) {
  return (
    <>
      {screens.map((screen) => {
        const path = parentPath ? `${parentPath}/${screen.id}` : `/${moduleId}/${screen.id}`;
        const hasChildren = !!screen.children?.length;
        const isActive = currentPath === path;

        if (hasChildren) {
          return (
            <div key={screen.id} className={depth > 0 ? "mt-0.5" : ""}>
              <p className="px-3 py-2 text-[13px] font-semibold text-slate-400 text-right">
                {screen.label}
              </p>
              <div className="flex flex-col gap-0.5">
                <DropdownItems
                  moduleId={moduleId}
                  screens={screen.children!}
                  currentPath={currentPath}
                  onNavigate={onNavigate}
                  parentPath={path}
                  depth={depth + 1}
                />
              </div>
            </div>
          );
        }

        return (
          <button
            key={screen.id}
            onClick={() => onNavigate(path)}
            className={`w-full text-right px-3 py-2 text-sm rounded-lg transition-colors
              ${depth > 0 ? "pr-5" : ""}
              ${isActive ? "bg-teal-700 text-white font-medium" : "text-slate-600 hover:bg-slate-50 hover:text-teal-800"}`}
          >
            {screen.label}
          </button>
        );
      })}
    </>
  );
}

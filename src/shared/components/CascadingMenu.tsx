import { useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import type { NavScreen } from "../types/navigation";

const FLYOUT_WIDTH = 248;
const GAP = 4;
const EDGE = 8;
const HOVER_DELAY = 140;

interface CascadingMenuProps {
  moduleId: string;
  screens: NavScreen[];
  currentPath: string;
  onNavigate: (path: string) => void;
  parentPath?: string;
}

interface FlyoutPos {
  top: number;
  left: number;
  maxHeight: number;
}

/**
 * قائمة متداخلة (Cascading): الشاشات الفرعية لأي قسم تظهر في قائمة منبثقة بجواره
 * (يسارًا بسبب RTL، وتنقلب لليمين تلقائيًا لو لا توجد مساحة). تدعم أي عمق، وتُبنى
 * بالكامل من `children` في navigation.ts — فإضافة قسم/شاشة هناك تكفي.
 */
export default function CascadingMenu({ moduleId, screens, currentPath, onNavigate, parentPath }: CascadingMenuProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [pos, setPos] = useState<FlyoutPos | null>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const timer = useRef<number | undefined>(undefined);

  function openSub(id: string) {
    const el = itemRefs.current[id];
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = r.left - FLYOUT_WIDTH - GAP;
    if (left < EDGE) left = Math.min(r.right + GAP, window.innerWidth - FLYOUT_WIDTH - EDGE);
    const top = Math.max(EDGE, Math.min(r.top - 6, window.innerHeight - 140));
    setPos({ top, left, maxHeight: window.innerHeight - top - EDGE });
    setOpenId(id);
  }

  function schedule(fn: () => void) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(fn, HOVER_DELAY);
  }

  return (
    <div role="menu" className="flex flex-col gap-0.5">
      {screens.filter((s) => !s.hidden).map((screen) => {
        const path = parentPath ? `${parentPath}/${screen.id}` : `/${moduleId}/${screen.path ?? screen.id}`;
        const hasChildren = !!screen.children?.length;
        const isActive = currentPath === path;
        const containsActive = currentPath.startsWith(`${path}/`);
        const isOpen = openId === screen.id;

        if (!hasChildren) {
          return (
            <button
              key={screen.id}
              role="menuitem"
              onClick={() => onNavigate(path)}
              onMouseEnter={() => schedule(() => setOpenId(null))}
              className={`w-full text-right px-3 py-2 text-sm rounded-lg transition-colors
                ${isActive
                  ? "bg-primary-50 text-primary-700 font-semibold dark:bg-primary-950/50 dark:text-primary-300"
                  : "text-slate-700 dark:text-slate-200 hover:bg-primary-50 hover:text-primary-700 dark:hover:bg-slate-700 dark:hover:text-primary-300"}`}
            >
              {screen.label}
            </button>
          );
        }

        return (
          <div
            key={screen.id}
            ref={(el) => { itemRefs.current[screen.id] = el; }}
            className="relative"
            onMouseEnter={() => schedule(() => openSub(screen.id))}
          >
            <button
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => { window.clearTimeout(timer.current); if (isOpen) setOpenId(null); else openSub(screen.id); }}
              className={`w-full flex items-center gap-2 text-right px-3 py-2 text-sm rounded-lg transition-colors
                ${isOpen
                  ? "bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300 font-semibold"
                  : containsActive
                    ? "text-primary-700 dark:text-primary-300 font-semibold hover:bg-primary-50 dark:hover:bg-slate-700"
                    : "text-slate-700 dark:text-slate-200 hover:bg-primary-50 hover:text-primary-700 dark:hover:bg-slate-700 dark:hover:text-primary-300"}`}
            >
              <span className="flex-1 text-right">{screen.label}</span>
              <ChevronLeft className="w-3.5 h-3.5 shrink-0 opacity-60" />
            </button>

            {isOpen && pos && (
              <div
                style={{ position: "fixed", top: pos.top, left: pos.left, width: FLYOUT_WIDTH, maxHeight: pos.maxHeight }}
                className="z-50 overflow-y-auto p-1.5 bg-white dark:bg-slate-800 border border-primary-100 dark:border-slate-700 rounded-xl shadow-[0_10px_30px_-8px_rgba(37,84,199,0.22),0_2px_8px_rgba(15,23,42,0.06)] dark:shadow-black/50"
              >
                <CascadingMenu
                  moduleId={moduleId}
                  screens={screen.children!}
                  currentPath={currentPath}
                  onNavigate={onNavigate}
                  parentPath={path}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

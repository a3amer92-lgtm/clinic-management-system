import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** عنصر في قائمة منسدلة تتبع زراً في الهيدر (اختياري؛ الأزرار بلا menu تعمل كما كانت). */
export interface ToolbarMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  shortcut?: string;
}

export interface ToolbarAction {
  id: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  variant?: "default" | "danger" | "success" | "primary";
  shortcut?: string;
  /** يعرض النص بجانب الأيقونة (للأزرار الخاصة بشاشة بعينها). الأزرار العامة لا تستخدمه. */
  showLabel?: boolean;
  /** حالة "مفعّل/ظاهر" للأزرار التبديلية (toggle). */
  active?: boolean;
  /** رقم صغير على الزر (مثل عدد العناصر). */
  badge?: number;
  /** إن وُجدت: يفتح الزر قائمة منسدلة بهذه الخيارات بدل تنفيذ onClick مباشرة. */
  menu?: ToolbarMenuItem[];
}

interface ToolbarProps {
  actions: ToolbarAction[];
  children?: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<ToolbarAction["variant"]>, string> = {
  default:
    "text-slate-600 hover:bg-slate-100 hover:text-primary-700 " +
    "dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-primary-400",
  primary:
    "text-primary-700 hover:bg-primary-50 hover:text-primary-800 " +
    "dark:text-primary-400 dark:hover:bg-primary-950/40 dark:hover:text-primary-300",
  success:
    "text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 " +
    "dark:text-emerald-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300",
  danger:
    "text-rose-600 hover:bg-rose-50 hover:text-rose-700 " +
    "dark:text-rose-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-300",
};

const ACTIVE_CLASSES =
  "bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-300 hover:bg-primary-100 " +
  "dark:bg-primary-950/50 dark:text-primary-300 dark:ring-primary-700 dark:hover:bg-primary-950/70";

const DIVIDER = <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-2" />;

/** قائمة الزر المنسدلة: تُرسم بموضع ثابت (fixed) فلا يقصّها حاوي الهيدر، وتُغلق بالضغط خارجها أو Escape. */
function MenuPanel({ items, anchor, onClose }: { items: ToolbarMenuItem[]; anchor: DOMRect; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [onClose]);
  const width = 232;
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - width / 2, window.innerWidth - width - 8));
  return (
    <div ref={ref} role="menu" dir="rtl" style={{ top: anchor.bottom + 6, left, width }}
      className="fixed z-50 rounded-xl border border-primary-100 bg-white p-1 shadow-[0_10px_30px_-8px_rgba(37,84,199,0.22),0_2px_8px_rgba(15,23,42,0.06)] dark:border-slate-700 dark:bg-slate-800 dark:shadow-black/50">
      {items.map((it) => {
        const Icon = it.icon;
        return (
          <button key={it.id} role="menuitem" type="button" disabled={it.disabled}
            onClick={() => { onClose(); it.onClick(); }}
            className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-start text-sm text-slate-700 transition-colors hover:bg-primary-50 hover:text-primary-800 disabled:pointer-events-none disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-primary-300">
            {Icon && <Icon className="h-4 w-4 shrink-0 text-primary-700 dark:text-primary-400" strokeWidth={1.75} />}
            <span className="flex-1 whitespace-nowrap">{it.label}</span>
            {it.shortcut && <span dir="ltr" className="text-[11px] text-slate-400">{it.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function Toolbar({ actions, children, className = "" }: ToolbarProps) {
  const [menu, setMenu] = useState<{ id: string; rect: DOMRect } | null>(null);
  const openMenu = actions.find((a) => a.id === menu?.id && a.menu?.length);
  return (
    <div
      className={`flex items-center gap-1.5 px-4 h-12 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors ${className}`}
    >
      {/* مساحة فاضية على اليمين بتزق الأزرار على الشمال */}
      <div className="flex-1" />

      {/* الأزرار بتبدأ من الشمال */}
      {actions.map((action, index) => {
        const Icon = action.icon;
        const variant = action.variant ?? "default";
        const labelled = !!action.showLabel;
        // الفواصل محسوبة على الأزرار العامة فقط حتى لا يتأثر موضعها بإضافة زر بنص.
        const regularIndex = actions.slice(0, index).filter((a) => !a.showLabel).length;

        return (
          <div key={action.id} className="flex items-center">
            {!labelled && regularIndex === 6 && DIVIDER}

            <button
              onClick={action.menu?.length
                ? (e) => { const rect = e.currentTarget.getBoundingClientRect(); setMenu((m) => (m?.id === action.id ? null : { id: action.id, rect })); }
                : action.onClick}
              disabled={action.disabled}
              aria-haspopup={action.menu?.length ? "menu" : undefined}
              aria-expanded={action.menu?.length ? menu?.id === action.id : undefined}
              title={action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
              aria-label={action.label}
              aria-pressed={action.active === undefined ? undefined : action.active}
              data-toggle-id={action.id}
              className={`relative h-8 rounded-lg flex items-center justify-center transition-colors ${
                labelled
                  ? "w-8 min-[1500px]:w-auto min-[1500px]:gap-1.5 min-[1500px]:px-2.5 text-sm font-medium whitespace-nowrap"
                  : "w-8"
              } ${action.active ? ACTIVE_CLASSES : VARIANT_CLASSES[variant]} disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`}
            >
              <Icon className={"w-4 h-4"} strokeWidth={1.75} />
              {action.menu?.length ? <ChevronDown aria-hidden="true" className="absolute bottom-0.5 end-0.5 h-2.5 w-2.5" strokeWidth={2.5} /> : null}
              {labelled && <span className="hidden min-[1500px]:inline">{action.label}</span>}
              {action.badge !== undefined && action.badge > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -end-1 min-w-4 h-4 px-1 rounded-full bg-primary-700 dark:bg-primary-500 text-white text-[10px] leading-4 font-bold text-center ring-2 ring-white dark:ring-slate-900"
                >
                  {action.badge}
                </span>
              )}
            </button>

            {labelled && index < actions.length - 1 && (
              <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-2" />
            )}
          </div>
        );
      })}

      {children && <div className="flex items-center gap-2">{children}</div>}
      {openMenu?.menu && menu && <MenuPanel items={openMenu.menu} anchor={menu.rect} onClose={() => setMenu(null)} />}
    </div>
  );
}
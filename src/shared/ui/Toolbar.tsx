import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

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

export default function Toolbar({ actions, children, className = "" }: ToolbarProps) {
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
              onClick={action.onClick}
              disabled={action.disabled}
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
    </div>
  );
}
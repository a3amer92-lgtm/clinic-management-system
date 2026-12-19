import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { scopeAll, scopeToggleSystem, type PayrollItemScope } from "../../services/payrollItemsStore";

/* مصادر النطاق من بيانات النظام الموجودة (قراءة فقط): لا بيانات تجريبية ولا مخزن مستقل. */
export interface ScopeOption { id: string; name: string; hint?: string }
export interface ScopeLookups { employees: ScopeOption[]; departments: ScopeOption[]; jobTitles: ScopeOption[]; salarySystems: ScopeOption[] }

const checkClass = "h-[16px] w-[16px] shrink-0 cursor-pointer rounded accent-primary-700";
const POPOVER_W = 240;

/**
 * قائمة منسدلة لعمود «موظفي البند» داخل الصف: «جميع الموظفين» + أنظمة المرتبات الفعلية (اختيار أكثر من نظام).
 * تُعرض في Portal بموضع ثابت كي لا يقصّها تمرير الجدول. المعرّفات المحفوظة لأنظمة لم تعد موجودة تبقى كما هي.
 */
export default function PayrollScopeDropdown({ systems, value, label, onChange, invalid, legacyNote }: {
  systems: ScopeOption[]; value: PayrollItemScope; label: string; onChange: (s: PayrollItemScope) => void; invalid?: boolean;
  /** وصف نطاق قديم (موظفون/أقسام/مسميات) محفوظ سابقاً؛ يبقى كما هو ما لم يختر المستخدم غيره. */
  legacyNote?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const h = pop.current?.offsetHeight ?? 220;
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - POPOVER_W - 8));
    const below = r.bottom + 4;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 4) : below;
    setPos({ top, left });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false); };
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", down);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("mousedown", down); window.removeEventListener("resize", place); window.removeEventListener("scroll", scroll, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const known = new Set(systems.map((s) => s.id));
  const picked = new Set(value.mode === "salarySystems" ? value.ids : []);
  const missing = value.mode === "salarySystems" ? value.ids.filter((id) => !known.has(id)).length : 0;
  const isLegacy = value.mode === "employees" || value.mode === "departments" || value.mode === "jobTitles";

  return (
    <>
      <button
        ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open} title={label} onClick={() => setOpen((o) => !o)}
        className={`flex h-8 w-full min-w-[7rem] items-center justify-between gap-1 rounded-(--ui-radius-md) border bg-white px-2 text-(length:--ui-font-size-control) text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:bg-slate-800 dark:text-slate-100 ${
          invalid ? "border-rose-400" : "border-slate-300 focus:border-primary-400 dark:border-slate-600"}`}
      >
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown className="size-4 shrink-0 text-slate-400" aria-hidden />
      </button>
      {open && createPortal(
        <div
          ref={pop} dir="rtl" role="listbox" aria-multiselectable="true" style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: POPOVER_W, zIndex: 60 }}
          className="rounded-(--ui-radius-md) border border-slate-200 bg-white p-1 text-(length:--ui-font-size-control) shadow-lg dark:border-slate-700 dark:bg-slate-900"
          onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } }}
        >
          {isLegacy && legacyNote && (
            <p className="mb-1 rounded-(--ui-radius-md) bg-amber-50 px-2 py-1 text-(length:--ui-font-size-helper) text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              النطاق الحالي: {legacyNote}. اختيار «جميع الموظفين» أو نظام مرتب يستبدله.
            </p>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-(--ui-radius-md) px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800">
            <input type="checkbox" className={checkClass} checked={value.mode === "all"}
              onChange={(e) => onChange(e.target.checked ? scopeAll() : { mode: "salarySystems", ids: [] })} />
            <span className="font-(weight:--ui-font-weight-medium)">جميع الموظفين</span>
          </label>
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          {systems.length === 0 && <p className="px-2 py-1 text-(length:--ui-font-size-helper) text-slate-500">لا توجد أنظمة مرتبات.</p>}
          <ul className="max-h-48 overflow-y-auto">
            {systems.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-(--ui-radius-md) px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <input type="checkbox" className={checkClass} checked={picked.has(s.id)} onChange={(e) => onChange(scopeToggleSystem(value, s.id, e.target.checked))} />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  {s.hint && <span className="shrink-0 text-(length:--ui-font-size-caption) text-slate-400">{s.hint}</span>}
                </label>
              </li>
            ))}
          </ul>
          {missing > 0 && <p className="px-2 pt-1 text-(length:--ui-font-size-helper) text-slate-500">+{missing} نظام محفوظ لم يعد موجوداً (يبقى محفوظاً).</p>}
        </div>,
        document.body,
      )}
    </>
  );
}

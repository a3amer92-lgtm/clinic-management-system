import { useEffect, useRef } from "react";
import { scopeAll, type PayrollItemScope } from "../../services/payrollItemsStore";
import type { ScopeOption } from "./PayrollScopeDropdown";

const ALL = "all";
const CURRENT = "__current";
const SYS = "sys:";

/** مفتاح الخيار المطابق لنطاق معيّن: «جميع الموظفين» أو نظام مرتب واحد معروف، وإلا فهو «القيمة الحالية» (نطاق متعدد/قديم). */
function scopeOptionKey(scope: PayrollItemScope, systems: ScopeOption[]): string {
  if (scope.mode === "all") return ALL;
  if (scope.mode === "salarySystems" && scope.ids.length === 1 && systems.some((s) => s.id === scope.ids[0])) return SYS + scope.ids[0];
  return CURRENT;
}

/**
 * قائمة منسدلة داخل خلية «موظفي البند» (تعديل Inline): تملأ الخلية نفسها دون تغيير ارتفاع الصف أو عرض العمود.
 * الاختيار يُسلَّم فوراً عبر onPick دون زر تأكيد؛ الضغط خارج الخلية أو Esc يغلقها بلا تغيير.
 */
export default function InlineScopeSelect({ systems, value, currentLabel, onPick, onClose }: {
  systems: ScopeOption[]; value: PayrollItemScope; currentLabel: string;
  onPick: (scope: PayrollItemScope) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLSelectElement>(null);
  const key = scopeOptionKey(value, systems);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    // فتح القائمة مباشرة بعد النقر المزدوج (غير متاح في بعض المتصفحات فيكفي التركيز).
    try { el.showPicker?.(); } catch { /* ignore */ }
  }, []);

  function change(next: string) {
    if (next === key || next === CURRENT) { onClose(); return; }
    if (next === ALL) onPick(scopeAll());
    else onPick({ mode: "salarySystems", ids: [next.slice(SYS.length)] });
  }

  return (
    <select
      ref={ref} dir="rtl" aria-label="موظفو البند" value={key}
      className="absolute inset-0 h-full w-full cursor-pointer rounded-(--ui-radius-md) border border-primary-400 bg-white px-1 text-center text-(length:--ui-font-size-control) text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-primary-600 dark:bg-slate-800 dark:text-slate-100"
      onChange={(e) => change(e.target.value)}
      onBlur={onClose}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); onClose(); } }}
    >
      {key === CURRENT && <option value={CURRENT}>{currentLabel}</option>}
      <option value={ALL}>جميع الموظفين</option>
      {systems.map((s) => <option key={s.id} value={SYS + s.id}>{s.hint ? `${s.name} (${s.hint})` : s.name}</option>)}
    </select>
  );
}

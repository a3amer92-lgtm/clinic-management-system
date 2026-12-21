import type { ComponentType } from "react";

export interface SectionTab<T extends string> {
  id: T;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** عدد الأخطاء المعلَّمة داخل التبويب (شارة حمراء اختيارية). */
  badge?: number;
}

/**
 * شريط تبويبات أفقي واحد (سطر واحد، RTL) بنفس تصميم تبويبات «إعدادات الرواتب» الأصلي.
 * المساحة تتوزع بالتساوي، والنص يُقتطع بنقاط عند ضيق العرض دون كسر السطر.
 */
export default function SectionTabs<T extends string>({ tabs, active, onSelect, label }: {
  tabs: SectionTab<T>[]; active: T; onSelect: (id: T) => void; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      className="grid gap-(--ui-space-1) rounded-(--ui-radius-lg) border border-slate-200 bg-white p-(--ui-space-1) dark:border-slate-800 dark:bg-slate-900">
      {tabs.map(({ id, label: text, icon: Icon, badge }) => {
        const isActive = active === id;
        return (
          <button key={id} type="button" role="tab" id={`sectab-${id}`} aria-selected={isActive} onClick={() => onSelect(id)}
            className={`flex h-(--ui-button-height-lg) min-w-0 items-center justify-center gap-(--ui-space-2) rounded-(--ui-radius-md) px-(--ui-space-2) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
              isActive ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200 dark:bg-primary-950/40 dark:text-primary-300 dark:ring-primary-800"
                : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{text}</span>
            {!!badge && badge > 0 && <span className="rounded-(--ui-radius-full) bg-rose-600 px-1.5 text-(length:--ui-font-size-caption) text-white">{badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

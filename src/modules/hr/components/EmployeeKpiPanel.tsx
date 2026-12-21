import type { CSSProperties, ComponentType } from "react";
import { CalendarDays, CalendarX, ChartNoAxesColumn, Clock, IdCard } from "lucide-react";
import type { EmployeeKpis } from "../services/employeeKpis";

/** عدد بمنزلة عشرية واحدة كحد أقصى بلا أصفار زائدة: 12 / 5.5. */
export const kpiNumber = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

interface CardDef {
  key: string;
  label: string;
  unit: string;
  value: number;
  Icon: ComponentType<{ className?: string; style?: CSSProperties; strokeWidth?: number }>;
  /** لون التمييز (يُمزج مع خلفية الكارت فيعمل في الوضعين الفاتح والليلي). */
  accent: string;
  title?: string;
}

/**
 * لوحة «مؤشرات الحضور والإجازات»: شبكة متجاوبة 2×2 بتوكنز التصميم الموحدة بدون إحداثيات مطلقة.
 * RTL: الأولى (رصيد الإجازات) أعلى اليمين، ثم رصيد الأذونات أعلى اليسار، ثم ساعات التأخير أسفل اليمين، وأيام الغياب أسفل اليسار.
 */
export default function EmployeeKpiPanel({ kpis }: { kpis: EmployeeKpis }) {
  const monthNote = `الشهر الحالي (${kpis.month.slice(5)}/${kpis.month.slice(0, 4)})`;
  const cards: CardDef[] = [
    { key: "leave", label: "رصيد الإجازات", unit: "يوم", value: kpis.leaveBalanceDays, Icon: CalendarDays, accent: "var(--color-primary-600)", title: "الرصيد المتبقي من الإجازات" },
    { key: "perm", label: "رصيد الأذونات", unit: "ساعة", value: kpis.permissionBalanceHours, Icon: IdCard, accent: "var(--color-emerald-600)", title: `الرصيد المتبقي من الأذونات المجانية — ${monthNote}` },
    { key: "late", label: "ساعات التأخير", unit: "ساعة", value: kpis.lateHours, Icon: Clock, accent: "var(--color-amber-500)", title: `إجمالي ساعات التأخير — ${monthNote}` },
    { key: "absent", label: "أيام الغياب", unit: "يوم", value: kpis.absentDays, Icon: CalendarX, accent: "var(--color-rose-600)", title: `إجمالي أيام الغياب — ${monthNote}` },
  ];
  return (
    <section className="ec-panel" aria-label="مؤشرات الحضور والإجازات">
      <div className="ec-panel-head justify-center">
        <ChartNoAxesColumn className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>مؤشرات الحضور والإجازات</span>
      </div>

      <div role="group" aria-label="مؤشرات الحضور والإجازات" className="grid grid-cols-2 gap-2 p-2.5">
        {cards.map((c) => {
          const mix = (pct: number) => `color-mix(in srgb, ${c.accent} ${pct}%, var(--ec-card))`;
          return (
            <div
              key={c.key}
              role="group"
              aria-label={`${c.label}: ${kpiNumber(c.value)} ${c.unit}`}
              title={c.title}
              data-kpi={c.key}
              className="flex flex-col items-center gap-1 rounded-(--ui-radius-md) border px-2 py-2.5 shadow-xs"
              style={{ borderColor: mix(38), background: `linear-gradient(135deg, ${mix(7)}, ${mix(15)})` }}
            >
              <div className="flex w-full items-center justify-center gap-1.5">
                <c.Icon className="size-4 shrink-0" style={{ color: c.accent }} strokeWidth={2} aria-hidden="true" />
                <span className="truncate text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-semibold) leading-tight text-slate-800 dark:text-slate-100">
                  {c.label}
                </span>
              </div>
              <span
                dir="ltr"
                className="text-[26px] font-bold leading-none text-slate-900 tabular-nums dark:text-slate-50"
              >
                {kpiNumber(c.value)}
              </span>
              <span
                className="inline-flex h-5 items-center justify-center rounded-(--ui-radius-full) px-2.5 text-(length:--ui-font-size-caption) font-(weight:--ui-font-weight-medium) leading-none text-slate-700 dark:text-slate-200"
                style={{ background: mix(20) }}
              >
                {c.unit}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

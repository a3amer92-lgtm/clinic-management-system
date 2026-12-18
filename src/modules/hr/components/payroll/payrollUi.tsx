import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Badge } from "../../../../shared/ui";
import { CALC_STATUS_LABEL, type CalcStatus, type EmployeePayroll, type LineCategory } from "../../services/payrollCalc";
import { STATUS_TONE, catIssue, catSum } from "./payrollUiHelpers";
import { fmtMoney } from "../../services/salaryCalc";

export function StatusBadge({ status }: { status: CalcStatus }) {
  return <Badge tone={STATUS_TONE[status]} size="sm" dot>{CALC_STATUS_LABEL[status]}</Badge>;
}

/** قيمة مالية؛ null = «غير متاح» (لا تُعرض كصفر). */
export function Money({ value, strong = false }: { value: number | null | undefined; strong?: boolean }) {
  if (value === null || value === undefined) {
    return <span className="text-amber-700 dark:text-amber-400" title="البيانات اللازمة للاحتساب غير متاحة">غير متاح</span>;
  }
  return <span dir="ltr" className={`tabular-nums ${strong ? "font-(weight:--ui-font-weight-semibold)" : ""}`}>{fmtMoney(value)}</span>;
}

/** قيمة بند: «غير محتسب» عند وجود مشكلة تمنع احتسابه، وتحذير بجانب القيمة الجزئية. */
export function CategoryValue({ e, cat }: { e: EmployeePayroll; cat: LineCategory }) {
  if (cat === "basic" && e.baseSalary === null) return <Money value={null} />;
  const issue = catIssue(e, cat);
  const sum = catSum(e, cat);
  if (issue && sum === 0) {
    return <span className="text-amber-700 dark:text-amber-400" title={issue.message}>غير محتسب</span>;
  }
  return (
    <span className="inline-flex items-center gap-(--ui-space-1)">
      {issue && <AlertTriangle className="size-3.5 text-amber-600" aria-label={issue.message}><title>{issue.message}</title></AlertTriangle>}
      <Money value={sum} />
    </span>
  );
}

/** تلميح يظهر عند المرور أو التركيز (لا يعتمد على title وحده). */
export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-(--ui-radius-md) bg-slate-800 px-(--ui-space-2) py-(--ui-space-1) text-(length:--ui-font-size-caption) text-white shadow group-hover:block group-focus-within:block dark:bg-slate-700">
        {label}
      </span>
    </span>
  );
}

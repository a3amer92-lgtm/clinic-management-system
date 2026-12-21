import { useId, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../../shared/ui";
import { newMoneyId, type ContractMoney } from "../../services/workerContractsStore";

/** أنماط ومكوّنات مشتركة بين نوافذ عقود العاملين. تعيد استخدام رموز Design System ولا تضيف أنماطاً عامة. */

export const dateFieldClass =
  "h-(--ui-input-height) w-full rounded-(--ui-radius-md) border bg-white px-(--ui-control-padding-x) text-(length:--ui-font-size-control) text-slate-800 tabular-nums " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 disabled:bg-slate-50 disabled:text-slate-400 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900";
export const labelClass = "mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300";
export const errorClass = "mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-600 dark:text-rose-400";
export const readonlyClass =
  "flex min-h-(--ui-input-height) w-full items-center rounded-(--ui-radius-md) border border-slate-200 bg-slate-50 px-(--ui-control-padding-x) text-(length:--ui-font-size-control) text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";
export const cardClass = "rounded-(--ui-radius-lg) border border-slate-200 bg-white p-(--ui-card-padding) dark:border-slate-800 dark:bg-slate-900";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${cardClass} flex flex-col gap-(--ui-component-gap)`}>
      <h4 className="text-(length:--ui-font-size-subsection-title) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">{title}</h4>
      {children}
    </section>
  );
}

export const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-(--ui-component-gap) sm:grid-cols-2 lg:grid-cols-4">{children}</div>;

export function ReadonlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className={labelClass}>{label}</span>
      <div className={readonlyClass}>{value || "—"}</div>
    </div>
  );
}

export function DateField({ label, value, onChange, error, disabled, min, max, required }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; disabled?: boolean; min?: string; max?: string; required?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}{required && <span className="mr-0.5 text-rose-500">*</span>}</label>
      <input id={id} type="date" dir="ltr" value={value} min={min} max={max} disabled={disabled} aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value)} className={`${dateFieldClass} ${error ? "border-rose-400" : "border-slate-300 dark:border-slate-600"}`} />
      {error && <p className={errorClass}>{error}</p>}
    </div>
  );
}

/** قائمة اسم + مبلغ قابلة للإضافة والحذف (البدلات والمزايا المالية). */
export function MoneyEditor({ title, items, onChange, errors, prefix, addLabel, disabled }: {
  title: string; items: ContractMoney[]; onChange: (next: ContractMoney[]) => void; errors: Record<string, string>; prefix: string; addLabel: string; disabled?: boolean;
}) {
  const set = (i: number, patch: Partial<ContractMoney>) => onChange(items.map((m, k) => (k === i ? { ...m, ...patch } : m)));
  return (
    <div className="flex flex-col gap-(--ui-space-2)">
      <div className="flex items-center justify-between">
        <span className="text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-200">{title}</span>
        <Button type="button" variant="outline" size="sm" disabled={disabled} icon={<Plus aria-hidden="true" className="h-4 w-4" />}
          onClick={() => onChange([...items, { id: newMoneyId(), name: "", amount: 0 }])}>{addLabel}</Button>
      </div>
      {items.length === 0 && <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">لا توجد بنود.</p>}
      {items.map((m, i) => (
        <div key={m.id} className="grid grid-cols-[1fr_9rem_auto] items-start gap-(--ui-space-2)">
          <div>
            <input aria-label={`${title}: الاسم`} value={m.name} disabled={disabled} onChange={(e) => set(i, { name: e.target.value })} placeholder="الاسم"
              className={`${dateFieldClass} ${errors[`${prefix}.${i}.name`] ? "border-rose-400" : "border-slate-300 dark:border-slate-600"}`} />
            {errors[`${prefix}.${i}.name`] && <p className={errorClass}>{errors[`${prefix}.${i}.name`]}</p>}
          </div>
          <div>
            <input aria-label={`${title}: المبلغ`} type="number" min={0} step="0.01" dir="ltr" value={Number.isFinite(m.amount) ? m.amount : ""} disabled={disabled}
              onChange={(e) => set(i, { amount: e.target.value === "" ? NaN : Number(e.target.value) })}
              className={`${dateFieldClass} ${errors[`${prefix}.${i}.amount`] ? "border-rose-400" : "border-slate-300 dark:border-slate-600"}`} />
            {errors[`${prefix}.${i}.amount`] && <p className={errorClass}>{errors[`${prefix}.${i}.amount`]}</p>}
          </div>
          <Button type="button" variant="ghost" size="sm" disabled={disabled} aria-label={`حذف ${m.name || "البند"}`} onClick={() => onChange(items.filter((_, k) => k !== i))}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

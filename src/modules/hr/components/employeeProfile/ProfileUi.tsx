import type { ReactNode } from "react";
import { Pencil } from "lucide-react";

export const TONES = {
  amber: { box: "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900", icon: "text-amber-600 dark:text-amber-400" },
  teal: { box: "bg-primary-50 border-primary-200 dark:bg-primary-950/30 dark:border-primary-900", icon: "text-primary-600 dark:text-primary-400" },
  sky: { box: "bg-sky-50 border-sky-200 dark:bg-sky-950/30 dark:border-sky-900", icon: "text-sky-600 dark:text-sky-400" },
  emerald: { box: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900", icon: "text-emerald-600 dark:text-emerald-400" },
  violet: { box: "bg-violet-50 border-violet-200 dark:bg-violet-950/30 dark:border-violet-900", icon: "text-violet-600 dark:text-violet-400" },
  rose: { box: "bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-900", icon: "text-rose-600 dark:text-rose-400" },
  slate: { box: "bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700", icon: "text-slate-600 dark:text-slate-300" },
} as const;
export type Tone = keyof typeof TONES;

/** بطاقة إحصائية سريعة في لوحة الملخص. */
export function StatCard({ icon, label, value, sub, tone }: { icon: ReactNode; label: string; value: ReactNode; sub?: string; tone: Tone }) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 text-center ${TONES[tone].box}`}>
      <div className={`flex justify-center mb-1 ${TONES[tone].icon}`}>{icon}</div>
      <div className="text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums leading-tight">{value}</div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{label}</div>
      {sub && <div className="text-[10px] text-slate-400 dark:text-slate-500">{sub}</div>}
    </div>
  );
}

/** قسم/بطاقة بعنوان وأيقونة وزر تعديل اختياري. */
export function Section({ title, icon, onEdit, children, className = "" }: {
  title: string; icon?: ReactNode; onEdit?: () => void; children: ReactNode; className?: string;
}) {
  return (
    <section className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden ${className}`}>
      <header className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
        {icon && <span className="text-primary-700 dark:text-primary-400">{icon}</span>}
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex-1">{title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} title="تعديل" aria-label={`تعديل ${title}`}
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-primary-700">
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** صفوف (عنوان / قيمة) للعرض المختصر. */
export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-100 dark:divide-slate-800">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <dt className="text-slate-500 dark:text-slate-400 shrink-0">{k}</dt>
          <dd className="text-slate-800 dark:text-slate-100 font-medium text-left min-w-0 truncate tabular-nums">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** شبكة حقول نماذج متجاوبة. */
export function FormGrid({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const c = cols === 2 ? "sm:grid-cols-2" : cols === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
  return <div className={`grid grid-cols-1 gap-x-4 gap-y-3 ${c}`}>{children}</div>;
}

export const tableCell = "border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-center align-middle";
export const tableHead = `${tableCell} bg-primary-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold`;

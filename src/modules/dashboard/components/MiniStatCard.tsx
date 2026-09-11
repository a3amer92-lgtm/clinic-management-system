import type { ModuleSummaryCard } from "../data/moduleSections";

const TONE_CLASSES: Record<NonNullable<ModuleSummaryCard["tone"]>, string> = {
  teal: "bg-teal-50 text-teal-700",
  amber: "bg-amber-50 text-amber-700",
  sky: "bg-sky-50 text-sky-700",
  rose: "bg-rose-50 text-rose-700",
};

export default function MiniStatCard({ label, value, icon: Icon, tone = "teal" }: ModuleSummaryCard) {
  return (
    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 flex items-center gap-2.5">
      <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${TONE_CLASSES[tone]}`}>
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <p className="text-base font-bold text-slate-800 leading-tight truncate">{value}</p>
        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{label}</p>
      </div>
    </div>
  );
}

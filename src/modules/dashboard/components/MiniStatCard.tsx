import type { ModuleSummaryCard } from "../data/moduleSections";
import { Badge } from "../../../shared/ui";

type Tone = NonNullable<ModuleSummaryCard["tone"]>;

const TONE_BADGE: Record<Tone, "teal" | "amber" | "sky" | "rose"> = {
  teal: "teal",
  amber: "amber",
  sky: "sky",
  rose: "rose",
};

export default function MiniStatCard({
  label,
  value,
  icon: Icon,
  tone = "teal",
}: ModuleSummaryCard) {
  return (
    <div className="bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl p-3 flex items-center gap-2.5 transition-colors">
      <Badge tone={TONE_BADGE[tone]} size="md" className="!p-2 !rounded-lg">
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </Badge>
      <div className="min-w-0">
        <p className="text-base font-bold text-slate-800 dark:text-slate-100 leading-tight truncate">
          {value}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
          {label}
        </p>
      </div>
    </div>
  );
}
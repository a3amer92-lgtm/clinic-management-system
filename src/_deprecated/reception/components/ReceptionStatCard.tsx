import type { LucideIcon } from "lucide-react";

interface ReceptionStatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: "teal" | "amber" | "sky" | "rose";
}

const TONE_CLASSES: Record<NonNullable<ReceptionStatCardProps["tone"]>, string> = {
  teal: "bg-primary-50 text-primary-700",
  amber: "bg-amber-50 text-amber-700",
  sky: "bg-sky-50 text-sky-700",
  rose: "bg-rose-50 text-rose-700",
};

export default function ReceptionStatCard({ label, value, icon: Icon, tone = "teal" }: ReceptionStatCardProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${TONE_CLASSES[tone]}`}>
        <Icon className="w-5 h-5" strokeWidth={1.75} />
      </div>
      <div className="min-w-0">
        <p className="text-xl sm:text-2xl font-bold text-slate-800 leading-tight">{value}</p>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">{label}</p>
      </div>
    </div>
  );
}

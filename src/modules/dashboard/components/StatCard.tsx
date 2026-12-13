import { TrendingUp, TrendingDown } from "lucide-react";
import type { StatCard as StatCardType } from "../data/mockData";

export default function StatCard({ item }: { item: StatCardType }) {
  const Icon = item.icon;
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center">
          <Icon className="w-5 h-5 text-primary-700" strokeWidth={1.75} />
        </div>
        <span className={`text-xs font-medium flex items-center gap-1 ${item.up ? "text-primary-700" : "text-amber-600"}`}>
          {item.up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
          {item.delta}
        </span>
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-800 leading-tight">{item.value}</p>
        <p className="text-sm text-slate-500 mt-1">{item.label}</p>
      </div>
    </div>
  );
}

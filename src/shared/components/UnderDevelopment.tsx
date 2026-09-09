import { ConstructionIcon, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface UnderDevelopmentProps {
  moduleLabel: string;
  screenLabel?: string;
}

/**
 * Placeholder shown for every screen that has UI/navigation wired up but no
 * business logic yet. Every module route renders this until it's replaced
 * with a real page component.
 */
export default function UnderDevelopment({ moduleLabel, screenLabel }: UnderDevelopmentProps) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6 bg-white border border-slate-200 rounded-2xl">
      <div className="w-20 h-20 rounded-2xl bg-teal-50 flex items-center justify-center mb-6">
        <ConstructionIcon className="w-9 h-9 text-teal-700" strokeWidth={1.5} />
      </div>
      <p className="text-xs font-medium text-teal-700 bg-teal-50 rounded-full px-3 py-1 mb-4">
        {moduleLabel}{screenLabel ? ` · ${screenLabel}` : ""}
      </p>
      <h2 className="text-xl font-bold text-slate-800 mb-2">هذه الشاشة تحت التطوير</h2>
      <p className="text-sm text-slate-500 max-w-sm leading-relaxed mb-8">
        نعمل حاليًا على تطوير هذه الوظيفة وستكون متاحة قريبًا.
      </p>
      <button
        onClick={() => navigate("/dashboard")}
        className="inline-flex items-center gap-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-5 py-2.5 rounded-xl transition-colors"
      >
        العودة للرئيسية
        <ArrowRight className="w-4 h-4 rotate-180" />
      </button>
    </div>
  );
}

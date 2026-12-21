import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Card } from "../../../shared/ui";

interface ModuleSectionProps {
  title: string;
  icon: LucideIcon;
  viewAllPath: string;
  children: ReactNode;
  defaultOpen?: boolean;
}

export default function ModuleSection({
  title,
  icon: Icon,
  viewAllPath,
  children,
  defaultOpen = true,
}: ModuleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const navigate = useNavigate();

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2.5 flex-1 min-w-0 text-right"
        >
          <span className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-400 flex items-center justify-center shrink-0">
            <Icon className="w-4.5 h-4.5" strokeWidth={1.75} />
          </span>
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
            {title}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
        <button
          onClick={() => navigate(viewAllPath)}
          className="text-xs font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-300 shrink-0 whitespace-nowrap"
        >
          عرض الكل
        </button>
      </div>

      {open && (
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 flex flex-col gap-4">
          {children}
        </div>
      )}
    </Card>
  );
}
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export default function ThemeToggle({ className = "", showLabel = false }: ThemeToggleProps) {
  const { dark, setDark } = useTheme();

  if (!showLabel) {
    return (
      <button
        onClick={() => setDark(!dark)}
        className={`w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors ${className}`}
        aria-label={dark ? "الوضع النهاري" : "الوضع الليلي"}
      >
        {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
      </button>
    );
  }

  return (
    <button
      onClick={() => setDark(!dark)}
      className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors ${className}`}
    >
      <span className="flex items-center gap-2">
        {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        {dark ? "الوضع النهاري" : "الوضع الليلي"}
      </span>
      <span
        className={`relative w-9 h-5 rounded-full transition-colors ${
          dark ? "bg-primary-600" : "bg-slate-300"
        }`}
      >
        <span
          className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${
            dark ? "left-0.5" : "left-4.5"
          }`}
        />
      </span>
    </button>
  );
}
import { useEffect } from "react";
import { CheckCircle2 } from "lucide-react";

interface ToastProps {
  message: string;
  onDone: () => void;
}

export default function Toast({ message, onDone }: ToastProps) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="fixed bottom-4 inset-x-0 flex justify-center z-[60] px-4">
      <div className="flex items-center gap-2 bg-slate-800 text-white text-sm rounded-xl px-4 py-3 shadow-lg max-w-sm">
        <CheckCircle2 className="w-4 h-4 text-primary-400 shrink-0" />
        <span>{message}</span>
      </div>
    </div>
  );
}

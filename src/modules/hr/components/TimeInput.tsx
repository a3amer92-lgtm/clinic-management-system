import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { formatTime12, parseTimeInput, periodOf, sanitizeTimeTyping } from "../services/timeFormat";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  /** الوقت المخزَّن «HH:mm» (أو فارغ). */
  value: string;
  /** يُستدعى بقيمة «HH:mm» (أو فارغ) فقط بعد التحقق من صحة المدخل. */
  onCommit: (value: string) => void;
  /** حالة خطأ من الخارج (مثل تساوي الحضور والانصراف). */
  invalid?: boolean;
}

const FLASH_MS = 1600;

/**
 * حقل وقت يدوي بصيغة 06:00 PM بلا أيقونة الساعة. يعرض 12 ساعة ويخزّن 24 ساعة (HH:mm) دون تغيير.
 * الكتابة تُنقَّى أثناء الإدخال، والاعتماد عند Enter أو مغادرة الحقل؛ المدخل غير الصالح لا يُحفظ أبداً.
 */
export default function TimeInput({ value, onCommit, invalid, className = "", onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const [text, setText] = useState<string | null>(null); // null = غير قيد التحرير
  const [bad, setBad] = useState(false);
  const timer = useRef(0);
  const cancelled = useRef(false); // Escape: لا نعتمد المسودة عند فقدان التركيز
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flash = () => {
    setBad(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setBad(false), FLASH_MS);
  };

  /** true = اعتُمد المدخل (أو لا تغيير). */
  function commit(raw: string): boolean {
    const parsed = parseTimeInput(raw, periodOf(value));
    if (parsed === null) { flash(); return false; }
    setBad(false);
    if (parsed !== value) onCommit(parsed);
    return true;
  }

  const shown = text ?? formatTime12(value);
  const hasError = bad || invalid;
  return (
    <input
      {...rest}
      type="text"
      dir="ltr"
      inputMode="text"
      autoComplete="off"
      spellCheck={false}
      placeholder="--:-- --"
      value={shown}
      aria-invalid={hasError || undefined}
      title={bad ? "صيغة غير صحيحة — اكتب مثل 06:00 PM" : rest.title}
      className={`h-7 w-[5.25rem] rounded-md border bg-white px-1 text-center text-[13px] tabular-nums text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-2 ${
        hasError
          ? "border-rose-400 focus:ring-rose-100 focus:border-rose-500"
          : "border-slate-200 focus:ring-primary-100 focus:border-primary-400"
      } ${className}`}
      onFocus={(e) => { cancelled.current = false; setText(formatTime12(value)); e.currentTarget.select(); onFocus?.(e); }}
      onChange={(e) => {
        const clean = sanitizeTimeTyping(e.target.value);
        if (clean === "" && e.target.value !== "") return; // حروف غير مسموحة فقط: نتجاهلها ولا نمسح الوقت بالخطأ
        setText(clean);
      }}
      onBlur={(e) => {
        if (text !== null && !cancelled.current) commit(text);
        cancelled.current = false;
        setText(null);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === "Enter") {
          e.preventDefault();
          if (text !== null && commit(text)) { setText(formatTime12(parseTimeInput(text, periodOf(value)) ?? value)); e.currentTarget.select(); }
        } else if (e.key === "Escape" && text !== null) {
          e.preventDefault();
          e.stopPropagation();
          cancelled.current = true;
          setText(null);
          setBad(false);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

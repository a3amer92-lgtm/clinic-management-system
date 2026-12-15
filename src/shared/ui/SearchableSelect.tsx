import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { normalizeArabic } from "../utils/normalizeArabic";

export interface SearchableOption { value: string; label: string }

interface Props {
  label: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  /** نص الخيار الذي يعني «بدون تحديد» (قيمته ""). */
  allLabel: string;
  placeholder?: string;
  className?: string;
}

const fieldClass =
  "h-(--ui-input-height) w-full rounded-(--ui-radius-md) border border-slate-300 bg-white ps-(--ui-control-padding-x) pe-8 text-(length:--ui-font-size-control) text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
  "dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600";

/** قائمة اختيار مع بحث بالكتابة (combobox) تدعم لوحة المفاتيح والعربية. */
export default function SearchableSelect({ label, value, options, onChange, allLabel, placeholder, className = "" }: Props) {
  const uid = useId();
  const listId = `${uid}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const all: SearchableOption[] = useMemo(() => [{ value: "", label: allLabel }, ...options], [allLabel, options]);
  const selectedLabel = all.find((o) => o.value === value)?.label ?? allLabel;

  const shown = useMemo(() => {
    const q = normalizeArabic(query);
    return q ? all.filter((o) => o.value === "" ? false : normalizeArabic(o.label).includes(q)) : all;
  }, [all, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) { setOpen(false); setQuery(""); }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function pick(o: SearchableOption) {
    onChange(o.value);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { if (open && shown[active]) { e.preventDefault(); pick(shown[active]); } }
    else if (e.key === "Escape") { setOpen(false); setQuery(""); }
    else if (e.key === "Tab") { setOpen(false); setQuery(""); }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <label htmlFor={`${uid}-input`} className="block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-500 dark:text-slate-400 mb-(--ui-space-1)">{label}</label>
      <div className="relative">
        <input
          id={`${uid}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${uid}-opt-${active}` : undefined}
          autoComplete="off"
          className={fieldClass}
          placeholder={placeholder}
          value={open ? query : value ? selectedLabel : ""}
          onFocus={() => { setOpen(true); setActive(0); }}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={onKeyDown}
        />
        {!open && !value && (
          <span className="absolute inset-y-0 start-(--ui-control-padding-x) flex items-center text-(length:--ui-font-size-control) text-slate-500 pointer-events-none">{allLabel}</span>
        )}
        <ChevronDown aria-hidden="true" className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-2.5 pointer-events-none" />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label={label}
          className="absolute z-30 mt-(--ui-space-1) w-full min-w-48 max-h-60 overflow-auto rounded-(--ui-radius-md) border border-slate-200 bg-white shadow-lg py-(--ui-space-1) dark:bg-slate-800 dark:border-slate-700">
          {shown.length === 0 && <li className="px-(--ui-control-padding-x) py-(--ui-space-2) text-(length:--ui-font-size-control) leading-5 text-slate-400">لا توجد نتائج</li>}
          {shown.map((o, i) => (
            <li key={o.value || "__all"} id={`${uid}-opt-${i}`} role="option" aria-selected={o.value === value}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              onMouseEnter={() => setActive(i)}
              className={`px-(--ui-control-padding-x) py-(--ui-space-2) text-(length:--ui-font-size-control) leading-5 cursor-pointer ${i === active ? "bg-primary-50 text-primary-800 dark:bg-primary-950/40 dark:text-primary-300" : "text-slate-700 dark:text-slate-200"} ${o.value === value ? "font-semibold" : ""}`}>
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

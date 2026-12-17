import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { cellInput } from "./ledgerStyles";

export interface CellOption { value: string; label: string; className?: string }

interface Props {
  label: string;
  value: string;
  options: CellOption[];
  onChange: (value: string) => void;
  autoFocus?: boolean;
}

/**
 * قائمة منسدلة مع بحث بالكتابة داخل خلية جدول. القائمة تُرسم في body (position: fixed)
 * حتى لا يقصّها تمرير الجدول. الأسهم للتنقل، Enter للاختيار، Esc للإغلاق، Tab للخلية التالية.
 */
export default function CellSelect({ label, value, options, onChange, autoFocus }: Props) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 0, height: 0, up: false });

  const selected = options.find((o) => o.value === value)?.label ?? "";
  const shown = useMemo(() => {
    const q = normalizeArabic(query);
    return q ? options.filter((o) => normalizeArabic(o.label).includes(q)) : options;
  }, [options, query]);

  function show() {
    const r = inputRef.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < 220 && above > below;
    const width = Math.max(r.width, 208);
    setPos({ left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)), top: up ? r.top - 2 : r.bottom + 2, width, height: Math.min(320, up ? above : below), up });
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setQuery("");
    setOpen(true);
  }
  const hide = () => { setOpen(false); setQuery(""); };
  const pick = (o: CellOption) => { onChange(o.value); hide(); };

  useEffect(() => { if (autoFocus) inputRef.current?.focus(); }, [autoFocus]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!listRef.current?.contains(e.target as Node)) hide(); };
    window.addEventListener("resize", away);
    document.addEventListener("scroll", away, true);
    return () => { window.removeEventListener("resize", away); document.removeEventListener("scroll", away, true); };
  }, [open]);
  useLayoutEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      setActive((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (open && e.key === "Enter") {
      e.preventDefault(); e.stopPropagation();
      if (shown[active]) pick(shown[active]);
    } else if (open && e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); hide();
    } else if (e.key === "Tab") hide();
  }

  return (
    <>
      <input ref={inputRef} role="combobox" aria-label={label} aria-expanded={open} aria-controls={id} autoComplete="off" size={4}
        className={`${cellInput} h-7! px-1! text-xs! border-slate-300! bg-white! dark:bg-slate-800! cursor-pointer`}
        placeholder={open && selected ? selected : `— ${label} —`} value={open ? query : selected} title={selected}
        onClick={() => { if (!open) show(); }} onBlur={hide} onKeyDown={onKeyDown}
        onChange={(e) => { if (!open) show(); setQuery(e.target.value); setActive(0); }} />
      {open && createPortal(
        <ul id={id} ref={listRef} role="listbox" aria-label={label} dir="rtl"
          style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.height, transform: pos.up ? "translateY(-100%)" : undefined }}
          className="fixed z-[70] overflow-auto rounded-lg border border-slate-300 bg-white py-1 shadow-lg dark:border-slate-600 dark:bg-slate-800">
          {shown.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-400">لا توجد نتائج</li>}
          {shown.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setActive(i)}
              className={`cursor-pointer border-b border-slate-100 px-2 py-1 text-xs dark:border-slate-700 ${o.className ?? "text-slate-800 dark:text-slate-100"} ${i === active ? "outline-2 -outline-offset-2 outline-primary-500" : ""} ${o.value === value ? "font-bold" : ""}`}>
              {o.label}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}

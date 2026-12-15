import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ContextMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** سبب التعطيل (يظهر كسطر صغير تحت العنوان). */
  hint?: string;
  danger?: boolean;
  separatorBefore?: boolean;
}

export type CloseReason = "escape" | "outside" | "select";

interface Props {
  /** إحداثيات الضغط (clientX/clientY). */
  x: number;
  y: number;
  items: ContextMenuItem[];
  /** اسم الوصول للقارئات الشاشية، مثل «إجراءات الموظف أحمد». */
  label: string;
  onClose: (reason: CloseReason) => void;
}

const MARGIN = 8;
/** تجاهل أي ضغطة خلال هذه المدة بعد الفتح — يمنع تنفيذ بند بالخطأ عند رفع الإصبع/الماوس فوق القائمة. */
const OPEN_GUARD_MS = 250;

/**
 * قائمة سياقية صغيرة تظهر بجوار مكان الضغط (Portal + position: fixed) وتبقى داخل حدود الشاشة.
 * تُغلق بالضغط خارجها، أو Escape، أو التمرير/تغيير حجم النافذة. تدعم الأسهم والـ Home/End.
 */
export default function RowContextMenu({ x, y, items, label, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const openedAt = useRef(performance.now());
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // الموضع: عند نقطة الضغط، مع القلب/الإزاحة إذا تجاوزت حدود الشاشة.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left = x + 2;
    let top = y + 2;
    if (left + width > vw - MARGIN) left = x - width - 2; // يفتح لجهة اليسار إن لم تتسع اليمنى
    if (top + height > vh - MARGIN) top = y - height - 2; // ولأعلى إن لم تتسع الأسفل
    left = Math.max(MARGIN, Math.min(left, vw - width - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - height - MARGIN));
    setPos({ left, top });
  }, [x, y, items.length]);

  // التركيز على أول بند متاح عند الفتح.
  useEffect(() => {
    if (!pos) return;
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus({ preventScroll: true });
  }, [pos]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose("outside");
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose("escape"); }
    };
    const dismiss = () => onClose("outside");
    const scroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose("outside"); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    document.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
      document.removeEventListener("scroll", scroll, true);
    };
  }, [onClose]);

  function onMenuKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    if (nodes.length === 0) return;
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % nodes.length;
    else if (e.key === "ArrowUp") next = (i - 1 + nodes.length) % nodes.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = nodes.length - 1;
    else if (e.key === "Tab") { e.preventDefault(); onClose("escape"); return; }
    if (next >= 0) { e.preventDefault(); nodes[next].focus(); }
  }

  function choose(it: ContextMenuItem) {
    if (it.disabled) return;
    if (performance.now() - openedAt.current < OPEN_GUARD_MS) return;
    onClose("select");
    it.onSelect();
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      dir="rtl"
      onKeyDown={onMenuKey}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.left ?? x, top: pos?.top ?? y, visibility: pos ? "visible" : "hidden" }}
      className="fixed z-[70] min-w-[190px] max-w-[260px] rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:bg-slate-800 dark:border-slate-700"
    >
      {items.map((it) => (
        <div key={it.key}>
          {it.separatorBefore && <div role="separator" className="my-1 h-px bg-slate-100 dark:bg-slate-700" />}
          <button
            type="button"
            role="menuitem"
            aria-disabled={it.disabled || undefined}
            tabIndex={-1}
            title={it.disabled ? it.hint : undefined}
            onClick={() => choose(it)}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[13px] focus:outline-none ${it.disabled
              ? "cursor-not-allowed text-slate-400"
              : it.danger
                ? "text-rose-600 hover:bg-rose-50 focus:bg-rose-50"
                : "text-slate-700 hover:bg-primary-50 hover:text-primary-800 focus:bg-primary-50 focus:text-primary-800"}`}
          >
            {it.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden="true">{it.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className="block whitespace-nowrap">{it.label}</span>
              {it.disabled && it.hint && <span className="block text-[11px] leading-tight text-slate-400">{it.hint}</span>}
            </span>
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

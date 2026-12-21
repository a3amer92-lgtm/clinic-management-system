import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import type { CloseReason } from "./RowContextMenu";

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

/**
 * سلوك القائمة السياقية للصفوف: زر الماوس الأيمن، الضغط المطول على شاشات اللمس، ومفتاح القائمة (Shift+F10).
 * نفس آلية شاشة توزيع الشيفتات، مستخرجة لإعادة استخدامها مع RowContextMenu.
 */
export function useRowContextMenu<T>() {
  const [menu, setMenu] = useState<{ item: T; x: number; y: number } | null>(null);
  const menuRow = useRef<HTMLElement | null>(null);
  /** fired يمنع فتح القائمة مرتين في نفس اللمسة، وsuppressUntil يمنع «نقرة» تحت الإصبع بعد الرفع. */
  const press = useRef({ timer: 0, x: 0, y: 0, touch: false, fired: false, suppressUntil: 0 });

  function open(item: T, x: number, y: number, row: HTMLElement) {
    menuRow.current = row;
    setMenu({ item, x, y });
  }
  function closeMenu(reason: CloseReason) {
    setMenu(null);
    if (reason === "escape") menuRow.current?.focus({ preventScroll: true });
  }
  const cancelPress = () => { if (press.current.timer) { window.clearTimeout(press.current.timer); press.current.timer = 0; } };

  function rowProps(item: T) {
    return {
      onContextMenu: (ev: MouseEvent<HTMLTableRowElement>) => {
        ev.preventDefault();
        if (press.current.touch) {
          press.current.suppressUntil = performance.now() + 700;
          if (press.current.fired) return;
        }
        press.current.fired = true;
        cancelPress();
        open(item, ev.clientX, ev.clientY, ev.currentTarget);
      },
      onPointerDown: (ev: PointerEvent<HTMLTableRowElement>) => {
        press.current.fired = false;
        press.current.touch = ev.pointerType !== "mouse";
        if (ev.pointerType === "mouse") return;
        cancelPress();
        const row = ev.currentTarget;
        press.current.x = ev.clientX;
        press.current.y = ev.clientY;
        press.current.timer = window.setTimeout(() => {
          press.current.timer = 0;
          if (press.current.fired) return;
          press.current.fired = true;
          press.current.suppressUntil = performance.now() + 700;
          open(item, press.current.x, press.current.y, row);
        }, LONG_PRESS_MS);
      },
      onPointerMove: (ev: PointerEvent<HTMLTableRowElement>) => {
        if (press.current.timer && Math.hypot(ev.clientX - press.current.x, ev.clientY - press.current.y) > MOVE_TOLERANCE) cancelPress();
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
      onClickCapture: (ev: MouseEvent<HTMLTableRowElement>) => {
        if (performance.now() < press.current.suppressUntil) { ev.preventDefault(); ev.stopPropagation(); press.current.suppressUntil = 0; }
      },
      onKeyDown: (ev: KeyboardEvent<HTMLTableRowElement>) => {
        if (ev.key === "ContextMenu" || (ev.shiftKey && ev.key === "F10")) {
          ev.preventDefault();
          const r = ev.currentTarget.getBoundingClientRect();
          const dir = getComputedStyle(ev.currentTarget).direction;
          open(item, dir === "rtl" ? r.right - 24 : r.left + 24, r.top + r.height / 2, ev.currentTarget);
        }
      },
    };
  }

  return { menu, rowProps, closeMenu };
}

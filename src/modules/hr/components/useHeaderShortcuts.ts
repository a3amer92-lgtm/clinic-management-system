import { useEffect, useRef } from "react";

interface Handlers {
  /** Alt+N — نفس وظيفة زر «إضافة» في الهيدر. */
  add?: () => void;
  /** Ctrl+S — نفس وظيفة زر «حفظ» في الهيدر. */
  save?: () => void;
}

/**
 * اختصارا لوحة المفاتيح لزرَّي الهيدر «إضافة» (Alt+N) و«حفظ» (Ctrl+S).
 * تعتمد على e.code فتعمل مع التخطيط العربي والإنجليزي (كما في استقبال العيادات).
 * تعمل فقط والشاشة ظاهرة (الشاشات المخفية في النوافذ تُفكّ تأثيراتها)، وتُعطَّل بـ enabled=false (مثلاً أثناء فتح نافذة حوار).
 */
export function useHeaderShortcuts(handlers: Handlers, enabled = true): void {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyN" && ref.current.add) {
        e.preventDefault(); ref.current.add();
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyS" && ref.current.save) {
        e.preventDefault(); ref.current.save();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled]);
}

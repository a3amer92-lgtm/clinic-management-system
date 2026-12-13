import { Activity, useRef, type ReactNode } from "react";
import { useOutlet } from "react-router-dom";
import { WindowKeyContext, useWindowManager } from "./WindowManagerContext";

/**
 * بديل <Outlet /> في AppLayout.
 *
 * كل نافذة مفتوحة تبقى مركّبة (mounted) داخل <Activity>: النافذة النشطة ظاهرة،
 * والباقي مخفي — فتحتفظ كل شاشة بحالتها وبياناتها المدخلة عند التنقل بينها
 * دون إعادة تحميل. وأثناء إخفائها تتوقف تأثيراتها الجانبية (مستمعات لوحة
 * المفاتيح، تسجيل أزرار الـ Toolbar...) وتعود عند ظهورها.
 *
 * المسارات التي ليست شاشات (لوحة التحكم، التحويلات) تُعرض كالمعتاد عبر الـ Outlet.
 */
export default function WindowHost() {
  const outlet = useOutlet();
  const { windows, activeKey, isWindowRoute } = useWindowManager();
  const cache = useRef<Map<string, ReactNode>>(new Map());

  if (activeKey) cache.current.set(activeKey, outlet);
  for (const key of cache.current.keys()) {
    if (!windows.some((w) => w.key === key)) cache.current.delete(key);
  }

  return (
    <>
      {windows.map((w) => {
        const element = cache.current.get(w.key);
        if (element === undefined) return null;
        return (
          <Activity key={`${w.key}#${w.instance}`} mode={w.key === activeKey ? "visible" : "hidden"}>
            <WindowKeyContext.Provider value={w.key}>{element}</WindowKeyContext.Provider>
          </Activity>
        );
      })}
      {!isWindowRoute && outlet}
    </>
  );
}

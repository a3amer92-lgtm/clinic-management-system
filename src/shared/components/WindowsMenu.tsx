import { X } from "lucide-react";
import { useWindowManager } from "../windows/WindowManagerContext";

interface WindowsMenuListProps {
  /** يُستدعى بعد أي إجراء يستدعي إغلاق القائمة (انتقال/إغلاق الكل). */
  onDone?: () => void;
  /** يغلّف التنقل (تستخدمه قائمة الموبايل لتغلق نفسها أولاً). */
  run?: (action: () => void) => void;
}

/**
 * محتوى قائمة «النوافذ»: الشاشات المفتوحة فعليًا (من WindowManager وليس قائمة ثابتة)،
 * والنافذة النشطة مميّزة، وتتحدث تلقائيًا مع الفتح والإغلاق.
 */
export default function WindowsMenuList({ onDone, run = (action) => action() }: WindowsMenuListProps) {
  const { windows, activeKey, dirtyKeys, focusWindow, closeWindow, closeAll } = useWindowManager();

  return (
    <div role="menu" className="flex flex-col gap-0.5">
      {windows.length === 0 && (
        <p className="px-3 py-3 text-xs text-center text-slate-400 dark:text-slate-500">لا توجد نوافذ مفتوحة</p>
      )}

      {windows.map((w) => {
        const isActive = w.key === activeKey;
        const isDirty = dirtyKeys.has(w.key);
        return (
          <div
            key={w.key}
            className={`group flex items-center rounded-lg transition-colors
              ${isActive ? "bg-primary-50 text-primary-700 dark:bg-primary-950/50 dark:text-primary-300" : "hover:bg-primary-50 dark:hover:bg-slate-700"}`}
          >
            <button
              role="menuitemradio"
              aria-checked={isActive}
              onClick={() => run(() => { focusWindow(w.key); onDone?.(); })}
              className="flex-1 min-w-0 flex items-center gap-2 text-right px-3 py-2"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? "bg-primary-700 dark:bg-primary-300" : "bg-transparent"}`}
                aria-hidden
              />
              <span className="flex-1 min-w-0">
                <span className={`block truncate text-sm ${isActive ? "font-semibold" : "font-medium text-slate-700 dark:text-slate-200"}`}>
                  {w.title}
                </span>
                {w.subtitle && (
                  <span className={`block truncate text-xs mt-0.5 ${isActive ? "text-primary-600 dark:text-primary-300/80" : "text-slate-400 dark:text-slate-500"}`}>
                    {w.subtitle}
                  </span>
                )}
              </span>
            </button>

            {isDirty && (
              <span title="تغييرات غير محفوظة" className="w-2 h-2 rounded-full bg-amber-400 shrink-0 mx-1" />
            )}
            <button
              aria-label={`إغلاق ${w.title}`}
              title="إغلاق"
              onClick={() => run(() => closeWindow(w.key))}
              className={`w-7 h-7 mx-1 shrink-0 rounded-md flex items-center justify-center transition-colors
                ${isActive ? "text-primary-600 hover:bg-primary-100 dark:text-primary-300 dark:hover:bg-primary-900" : "text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600 hover:text-slate-600 dark:hover:text-slate-200"}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}

      <div className="my-1 h-px bg-slate-100 dark:bg-slate-700" />
      <button
        role="menuitem"
        disabled={windows.length === 0}
        onClick={() => run(() => { closeAll(); onDone?.(); })}
        className="w-full text-right px-3 py-2 text-sm rounded-lg transition-colors text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 disabled:pointer-events-none"
      >
        إغلاق جميع النوافذ
      </button>
    </div>
  );
}

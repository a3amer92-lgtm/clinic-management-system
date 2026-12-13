import { useEffect } from "react";
import { useAuth } from "../../auth/AuthContext";
import { useWindowManager } from "../../shared/windows/WindowManagerContext";
import { resolveScreen } from "../../shared/windows/resolveScreen";

export interface RecentScreen { path: string; at: number }

const storageKey = (user: string) => `cms.recentScreens.${user}`;

export function readRecent(user: string): RecentScreen[] {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey(user)) ?? "[]") as RecentScreen[];
    // نتجاهل أي مسار لم يعد شاشة معرَّفة في القوائم.
    return list.filter((r) => typeof r?.path === "string" && resolveScreen(r.path));
  } catch {
    return [];
  }
}

/** يسجّل كل شاشة تصبح نشطة (أيًا كانت طريقة فتحها). لا يرسم شيئًا. */
export function RecentScreensTracker() {
  const { activeKey } = useWindowManager();
  const username = useAuth().user?.username;

  useEffect(() => {
    if (!activeKey || !username) return;
    const next = [{ path: activeKey, at: Date.now() }, ...readRecent(username).filter((r) => r.path !== activeKey)];
    try {
      localStorage.setItem(storageKey(username), JSON.stringify(next.slice(0, 6)));
    } catch { /* التخزين ممتلئ أو معطّل: نتجاهل */ }
  }, [activeKey, username]);

  return null;
}

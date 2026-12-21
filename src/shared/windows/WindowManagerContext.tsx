import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Button, Modal } from "../ui";
import { resolveScreen } from "./resolveScreen";

/**
 * نظام النوافذ المتعددة الداخلي (Multi-Window).
 *
 * - كل شاشة تُفتح من القوائم (أو من أي navigate في البرنامج) تُسجَّل هنا كنافذة.
 * - المفتاح = مسار الشاشة، فلا تتكرر الشاشة نفسها: فتحها مرة أخرى يرجع لنسختها المفتوحة.
 * - النوافذ غير النشطة تبقى حيّة (تحتفظ بحالتها) وتُخفى فقط — انظر WindowHost.
 * - الربط بالراوتر الحالي فقط؛ لا يوجد أي نظام تنقل موازٍ.
 */

export interface WindowEntry {
  key: string;
  title: string;
  subtitle: string;
  /** يزيد عند استبدال محتوى النافذة بالكامل (إعادة تهيئتها ببيانات جديدة). */
  instance: number;
}

interface PendingConfirm {
  title: string;
  message: string;
  /** أسماء الشاشات المتأثرة. */
  titles: string[];
  confirmLabel: string;
  /** شاشة يمكن الانتقال إليها لحفظ بياناتها بدل المتابعة. */
  focusKey?: string;
  onConfirm: () => void;
}

interface WindowManagerValue {
  windows: WindowEntry[];
  /** مفتاح النافذة النشطة، أو null في لوحة التحكم/المسارات التي ليست شاشات. */
  activeKey: string | null;
  /** المسار الحالي شاشة تُدار كنافذة؟ */
  isWindowRoute: boolean;
  dirtyKeys: ReadonlySet<string>;
  /** فتح شاشة بمسارها: لو مفتوحة بالفعل ينتقل لنسختها الحالية بدل فتح نسخة جديدة. */
  openScreen: (path: string) => void;
  focusWindow: (key: string) => void;
  closeWindow: (key: string) => void;
  closeActive: () => void;
  closeAll: () => void;
  /** تُستدعى من useWindowDirty. */
  setDirty: (key: string, dirty: boolean) => void;
  /** ينفّذ الإجراء، وإن وُجدت شاشات بها بيانات غير محفوظة يطلب التأكيد أولًا (مثل تسجيل الخروج). */
  guardDiscard: (proceed: () => void, confirmLabel?: string) => void;
}

const WindowManagerContext = createContext<WindowManagerValue | null>(null);
/** مفتاح النافذة التي تحتوي المكوّن الحالي (يضعه WindowHost). */
export const WindowKeyContext = createContext<string | null>(null);

interface LastLocation {
  to: string;
  state: unknown;
}

export function WindowManagerProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const info = resolveScreen(location.pathname);

  const [windows, setWindows] = useState<WindowEntry[]>([]);
  const [dirty, setDirtyMap] = useState<Record<string, true>>({});
  const [mru, setMru] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  /** نوافذ أُغلقت للتو والمسار الحالي لا يزال مسارها (لا تُسجَّل من جديد أثناء الانتقال). */
  const suppressedRef = useRef<Set<string>>(new Set());
  /** location.key الذي أنشأ كل نافذة (الشاشة تقرأ بياناتها الممرَّرة وقت إنشائها). */
  const createdAtRef = useRef<Map<string, string>>(new Map());
  /** آخر موقع كامل (مع query/state) لكل نافذة، لاسترجاعه عند العودة إليها. */
  const lastLocRef = useRef<Map<string, LastLocation>>(new Map());
  const handledNavRef = useRef<Set<string>>(new Set());
  /** انتقال أجراه المدير نفسه (تركيز/إغلاق) وليس طلب فتح من شاشة أخرى. */
  const internalNavRef = useRef(false);

  // تسجيل النافذة أثناء الرسم نفسه حتى لا تظهر الشاشة مرتين أو تُعاد تهيئتها.
  const isRegistered = !!info && windows.some((w) => w.key === info.key);
  if (info && !isRegistered && !suppressedRef.current.has(info.key)) {
    createdAtRef.current.set(info.key, location.key);
    setWindows((prev) =>
      prev.some((w) => w.key === info.key)
        ? prev
        : [...prev, { key: info.key, title: info.title, subtitle: info.subtitle, instance: 0 }],
    );
  }

  const activeKey = info && windows.some((w) => w.key === info.key) ? info.key : null;
  const isWindowRoute = !!info;

  // ترتيب آخر استخدام (للرجوع لآخر نافذة عند إغلاق النشطة) + حفظ آخر موقع كامل.
  useEffect(() => {
    if (!activeKey) return;
    setMru((p) => (p[0] === activeKey ? p : [activeKey, ...p.filter((k) => k !== activeKey)]));
  }, [activeKey]);

  useEffect(() => {
    if (!activeKey) return;
    lastLocRef.current.set(activeKey, {
      to: location.pathname + location.search,
      state: location.state,
    });
  }, [activeKey, location.pathname, location.search, location.state]);

  // رفع الحظر المؤقت بعد مغادرة مسار النافذة المغلقة.
  useEffect(() => {
    suppressedRef.current.forEach((k) => {
      if (k !== info?.key) suppressedRef.current.delete(k);
    });
  }, [info?.key]);

  const setDirty = useCallback((key: string, isDirty: boolean) => {
    setDirtyMap((prev) => {
      if (!!prev[key] === isDirty) return prev;
      const next = { ...prev };
      if (isDirty) next[key] = true;
      else delete next[key];
      return next;
    });
  }, []);

  const replaceWindow = useCallback((key: string) => {
    setWindows((p) => p.map((w) => (w.key === key ? { ...w, instance: w.instance + 1 } : w)));
    setDirty(key, false);
  }, [setDirty]);

  /**
   * شاشة مفتوحة بالفعل وصلها طلب فتح ببيانات جديدة (مثل «استقبال عيادة» لمريض من
   * البحث): الشاشات تقرأ هذه البيانات عند إنشائها فقط، فنعيد تهيئة النافذة.
   * لو بها بيانات غير محفوظة نسأل المستخدم أولًا ولا نفقدها بصمت.
   */
  useEffect(() => {
    if (internalNavRef.current) {
      internalNavRef.current = false;
      return;
    }
    if (!info || !activeKey) return;
    const hasPayload = location.state != null || location.search !== "";
    if (!hasPayload || handledNavRef.current.has(location.key)) return;
    handledNavRef.current.add(location.key);
    if (createdAtRef.current.get(info.key) === location.key) return; // نافذة جديدة: تقرأها عند الإنشاء

    if (dirty[info.key]) {
      setPending({
        title: "استبدال بيانات الشاشة",
        message: "هذه الشاشة مفتوحة وبها بيانات لم تُحفظ. هل تريد استبدالها بالبيانات الجديدة؟ (الإلغاء يُبقي بياناتك الحالية)",
        titles: [info.title],
        confirmLabel: "استبدال",
        onConfirm: () => replaceWindow(info.key),
      });
    } else {
      replaceWindow(info.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // تنبيه المتصفح/نافذة التطبيق قبل الإغلاق لو توجد بيانات غير محفوظة.
  const dirtyCount = Object.keys(dirty).length;
  useEffect(() => {
    if (!dirtyCount) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirtyCount]);

  function goTo(path: string, state?: unknown) {
    internalNavRef.current = true;
    navigate(path, { state });
  }

  function focusWindow(key: string) {
    const target = lastLocRef.current.get(key) ?? { to: key, state: undefined };
    if (target.to === location.pathname + location.search) return;
    goTo(target.to, target.state);
  }

  function openScreen(path: string) {
    const target = resolveScreen(path.split("?")[0]);
    if (target && windows.some((w) => w.key === target.key)) {
      focusWindow(target.key);
      return;
    }
    navigate(path);
  }

  function performClose(keys: string[]) {
    const closing = new Set(keys);
    const remaining = windows.filter((w) => !closing.has(w.key));
    setWindows(remaining);
    setDirtyMap((p) => {
      const next = { ...p };
      keys.forEach((k) => delete next[k]);
      return next;
    });
    setMru((p) => p.filter((k) => !closing.has(k)));

    if (activeKey && closing.has(activeKey)) {
      suppressedRef.current.add(activeKey);
      const nextKey =
        mru.find((k) => !closing.has(k) && remaining.some((w) => w.key === k)) ??
        remaining[remaining.length - 1]?.key;
      if (nextKey) {
        const target = lastLocRef.current.get(nextKey) ?? { to: nextKey, state: undefined };
        goTo(target.to, target.state);
      } else {
        navigate("/workspace", { state: { closedAll: true } });
      }
    } else if (!remaining.length) {
      navigate("/workspace", { state: { closedAll: true } });
    }
    keys.forEach((k) => {
      lastLocRef.current.delete(k);
      createdAtRef.current.delete(k);
    });
  }

  function requestClose(keys: string[]) {
    const unsaved = windows.filter((w) => keys.includes(w.key) && dirty[w.key]);
    if (!unsaved.length) {
      performClose(keys);
      return;
    }
    setPending({
      title: "تغييرات غير محفوظة",
      message:
        unsaved.length === 1
          ? "هذه الشاشة بها بيانات لم تُحفظ بعد. إذا أغلقتها ستفقد هذه البيانات."
          : "الشاشات التالية بها بيانات لم تُحفظ بعد. إذا أغلقتها ستفقد هذه البيانات.",
      titles: unsaved.map((w) => w.title),
      confirmLabel: "إغلاق بدون حفظ",
      focusKey: unsaved[0].key,
      onConfirm: () => performClose(keys),
    });
  }

  function guardDiscard(proceed: () => void, confirmLabel = "متابعة بدون حفظ") {
    const unsaved = windows.filter((w) => dirty[w.key]);
    if (!unsaved.length) {
      proceed();
      return;
    }
    setPending({
      title: "تغييرات غير محفوظة",
      message: "توجد شاشات مفتوحة بها بيانات لم تُحفظ، وستُفقد عند المتابعة.",
      titles: unsaved.map((w) => w.title),
      confirmLabel,
      focusKey: unsaved[0].key,
      onConfirm: proceed,
    });
  }

  const dirtyKeys = useMemo(() => new Set(Object.keys(dirty)), [dirty]);

  const value: WindowManagerValue = {
    windows,
    activeKey,
    isWindowRoute,
    dirtyKeys,
    openScreen,
    focusWindow,
    closeWindow: (key) => requestClose([key]),
    closeActive: () => { if (activeKey) requestClose([activeKey]); },
    closeAll: () => { if (windows.length) requestClose(windows.map((w) => w.key)); },
    setDirty,
    guardDiscard,
  };

  return (
    <WindowManagerContext.Provider value={value}>
      {children}

      <Modal
        open={!!pending}
        onClose={() => setPending(null)}
        title={pending?.title}
        icon={<AlertTriangle className="w-4 h-4" />}
        size="sm"
        footer={
          pending && (
            <>
              <Button variant="outline" size="sm" onClick={() => setPending(null)}>إلغاء</Button>
              {pending.focusKey && pending.focusKey !== activeKey && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { const k = pending.focusKey!; setPending(null); focusWindow(k); }}
                >
                  الانتقال للشاشة
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={() => { const run = pending.onConfirm; setPending(null); run(); }}
              >
                {pending.confirmLabel}
              </Button>
            </>
          )
        }
      >
        {pending && (
          <div className="flex flex-col gap-3 text-sm text-slate-600 dark:text-slate-300">
            <p className="leading-relaxed">{pending.message}</p>
            <ul className="flex flex-col gap-1">
              {pending.titles.map((t) => (
                <li key={t} className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </WindowManagerContext.Provider>
  );
}

export function useWindowManager(): WindowManagerValue {
  const ctx = useContext(WindowManagerContext);
  if (!ctx) throw new Error("useWindowManager must be used within WindowManagerProvider");
  return ctx;
}

/**
 * اختياري: تستدعيه الشاشة (سطر واحد) لتخبر النظام أن بها بيانات غير محفوظة،
 * فيُنبَّه المستخدم قبل إغلاقها. لا يغيّر أي سلوك آخر في الشاشة.
 * لا يؤثر خارج نظام النوافذ (يتجاهل نفسه بأمان).
 */
export function useWindowDirty(isDirty: boolean) {
  const key = useContext(WindowKeyContext);
  const ctx = useContext(WindowManagerContext);
  const setDirty = ctx?.setDirty;

  // ملاحظة: لا نُصفّر عند التنظيف عمدًا — النافذة المخفية تُوقف تأثيراتها لكنها تحتفظ
  // بحالتها، والتصفير الفعلي يتم عند إغلاق النافذة من المدير.
  useEffect(() => {
    if (!key || !setDirty) return;
    setDirty(key, isDirty);
  }, [key, isDirty, setDirty]);
}

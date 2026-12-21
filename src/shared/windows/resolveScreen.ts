import { MODULES } from "../data/navigation";
import type { NavScreen } from "../types/navigation";

/** بيانات شاشة (نافذة) معرَّفة في ملف التنقل المركزي navigation.ts. */
export interface ScreenInfo {
  /** مفتاح النافذة = المسار الكامل بدون الـ query (شاشة واحدة = نافذة واحدة). */
  key: string;
  /** اسم الشاشة كما يظهر في قائمة «النوافذ». */
  title: string;
  /** الموديول والقسم الأب، لتمييز الشاشات المتشابهة في الاسم. */
  subtitle: string;
}

function normalize(pathname: string): string {
  const p = pathname.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

/**
 * يحوّل مسارًا إلى شاشة حقيقية من navigation.ts.
 * يرجع null لما ليس شاشة تُفتح كنافذة: لوحة التحكم (الرئيسية)، المسارات
 * الوسيطة التي تُحوَّل (redirect)، أو أي مسار غير معرَّف في القوائم.
 * لذلك أي شاشة جديدة تُضاف لـ navigation.ts تعمل كنافذة تلقائيًا.
 */
export function resolveScreen(pathname: string): ScreenInfo | null {
  const path = normalize(pathname);
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const mod = MODULES.find((m) => m.id === segments[0]);
  if (!mod) return null;

  // عنصر مباشر في قائمة الموديول له مسار مخصص (مثل hr/attendance/details).
  const rest = segments.slice(1).join("/");
  const direct = mod.screens.find((s) => s.path === rest && !s.children?.length);
  if (direct) {
    return { key: path, title: direct.label, subtitle: mod.label };
  }

  let level: NavScreen[] | undefined = mod.screens;
  const trail: string[] = [];
  let leaf: NavScreen | undefined;

  for (let i = 1; i < segments.length; i++) {
    // العناصر ذات المسار المخصص تُطابَق عبر `path` فقط (لا عبر id).
    const found: NavScreen | undefined = level?.find((s) => s.id === segments[i] && !s.path);
    if (!found) return null;
    trail.push(found.label);
    leaf = found;
    level = found.children;
  }

  if (!leaf || leaf.children?.length) return null;

  return {
    key: path,
    title: leaf.label,
    subtitle: [mod.label, ...trail.slice(0, -1)].join(" / "),
  };
}

/**
 * اسم الشاشة المعروض في الشريط العلوي.
 * يرجع null في المسارات التي ليس لها اسم شاشة (مثل شاشة الترحيب).
 */
export function screenTitle(pathname: string): string | null {
  const [moduleId, ...rest] = normalize(pathname).split("/").filter(Boolean);
  const mod = MODULES.find((m) => m.id === moduleId);
  if (!mod) return null;
  if (!rest.length) return mod.screens.length ? null : mod.label; // Dashboard

  let found: NavScreen | undefined = mod.screens.find((s) => s.path === rest.join("/"));
  if (!found) {
    let level: NavScreen[] | undefined = mod.screens;
    for (const id of rest) {
      found = level?.find((s) => s.id === id && !s.path);
      if (!found) return null;
      level = found.children;
    }
  }
  return found ? (found.pageTitle ?? found.label).trim() : null;
}

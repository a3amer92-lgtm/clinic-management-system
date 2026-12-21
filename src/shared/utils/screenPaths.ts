import type { NavModule, NavScreen } from "../types/navigation";

/**
 * معرّف الشاشة في الصلاحيات = مسارها المبني من معرّفات ملف التنقل (id/path)، وليس اسم العرض العربي،
 * فتغيير الاسم لا يكسر الربط. المصدر الوحيد للشاشات هو navigation.ts.
 */
export interface ScreenOption { path: string; label: string }
export interface ScreenGroup { id: string; label: string; screens: ScreenOption[] }

function leaves(moduleId: string, screens: NavScreen[], prefix: string, parentLabel: string): ScreenOption[] {
  const out: ScreenOption[] = [];
  for (const s of screens) {
    if (s.hidden) continue;
    const label = parentLabel ? `${parentLabel} ← ${s.label}` : s.label;
    if (s.children?.length) out.push(...leaves(moduleId, s.children, `${prefix}${s.id}/`, label));
    else out.push({ path: `/${moduleId}/${s.path ?? `${prefix}${s.id}`}`, label });
  }
  return out;
}

export function screenGroupsOf(modules: NavModule[]): ScreenGroup[] {
  return modules.map((m) => ({
    id: m.id, label: m.label,
    screens: m.screens.length ? leaves(m.id, m.screens, "", "") : [{ path: `/${m.id}`, label: m.label }],
  }));
}

const covers = (screens: ReadonlySet<string>, path: string) => screens.has(path);

/** يُبقي الموديولات والشاشات المسموحة فقط (الموديول بلا شاشات مسموحة يُحذف). */
export function filterModules(modules: NavModule[], allowed: readonly string[]): NavModule[] {
  const set = new Set(allowed);
  const keep = (moduleId: string, screens: NavScreen[], prefix: string): NavScreen[] => {
    const out: NavScreen[] = [];
    for (const s of screens) {
      if (s.children?.length) {
        const kids = keep(moduleId, s.children, `${prefix}${s.id}/`);
        if (kids.length) out.push({ ...s, children: kids });
      } else if (s.hidden || covers(set, `/${moduleId}/${s.path ?? `${prefix}${s.id}`}`)) out.push(s);
    }
    return out;
  };
  const result: NavModule[] = [];
  for (const m of modules) {
    if (!m.screens.length) { if (covers(set, `/${m.id}`)) result.push(m); continue; }
    const screens = keep(m.id, m.screens, "");
    if (screens.some((s) => !s.hidden)) result.push({ ...m, screens });
  }
  return result;
}

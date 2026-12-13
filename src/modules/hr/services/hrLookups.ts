import type { HrEmployee } from "../types";
import { listShifts } from "./shiftsStore";

/** الشيفتات الافتراضية المعروضة عند عدم وجود أنظمة حضور معرّفة. */
const FALLBACK_SHIFTS = ["الصباحية", "المسائية", "السهر"];

/** فهرس يوم الأسبوع بترتيب النظام: 0=السبت … 6=الجمعة. */
function weekdayIndex(iso: string): number | null {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return (new Date(y, m - 1, d).getDay() + 1) % 7; // JS: الأحد=0 … السبت=6
}

/** أسماء الشيفتات المتاحة: من أنظمة الحضور المعرّفة، وإلا القائمة الافتراضية. */
export function shiftOptions(extra?: string): string[] {
  const names = new Set<string>();
  for (const s of listShifts()) for (const d of s.days) if (d.shiftName.trim()) names.add(d.shiftName.trim());
  if (names.size === 0) FALLBACK_SHIFTS.forEach((n) => names.add(n));
  if (extra && extra.trim()) names.add(extra.trim());
  return [...names];
}

/**
 * الشيفت المُسند للموظف في تاريخ معيّن (من إسناد أنظمة الحضور)، أو "" إن لم يُعرف.
 * يُستخدم كقيمة مبدئية فقط ويمكن تغييره في النموذج.
 */
export function shiftNameFor(emp: HrEmployee | undefined, iso: string): string {
  const idx = weekdayIndex(iso);
  if (!emp || idx === null) return "";
  const systems = listShifts();
  for (const a of emp.shiftAssignments ?? []) {
    if (!a.days.includes(idx)) continue;
    const day = systems.find((s) => s.id === a.shiftId)?.days.find((d) => d.day === idx);
    if (day?.shiftName) return day.shiftName;
  }
  return "";
}

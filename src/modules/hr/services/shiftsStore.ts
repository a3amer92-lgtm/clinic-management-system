import type { HrShiftDay, HrShiftSystem } from "../types";

/** أنظمة الحضور (الشيفتات). المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. */
const STORAGE_KEY = "clinic.hr.shifts.v1";

/** أيام الأسبوع بترتيب العرض (السبت أولاً). */
export const DAY_NAMES = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

export function listShifts(): HrShiftSystem[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? (p as HrShiftSystem[]) : [];
  } catch {
    return [];
  }
}

export function saveShifts(list: HrShiftSystem[]): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* التخزين غير متاح */ }
}

export function newShiftSystem(name: string): HrShiftSystem {
  const days: HrShiftDay[] = DAY_NAMES.map((_, day) => ({
    day, shiftName: "الصباحية", checkIn: "09:00", checkOut: "17:00",
    checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1,
  }));
  return { id: `sh_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name, approved: true, autoDirection: false, days };
}

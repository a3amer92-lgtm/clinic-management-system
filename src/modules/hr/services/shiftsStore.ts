import type { HrShiftDay, HrShiftSystem } from "../types";
import { normalizeShiftDay } from "./shiftTime";
import { ensureShiftColors, nextShiftColor } from "./shiftPalette";

/** أنظمة الحضور (الشيفتات). المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. */
const STORAGE_KEY = "clinic.hr.shifts.v1";

/** أيام الأسبوع بترتيب العرض (السبت أولاً). */
export const DAY_NAMES = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

/**
 * checkOutNextDay حقل مشتق من checkIn/checkOut (الانتهاء < البداية ← اليوم التالي). نُبقي الحقل في التخزين
 * بنفس الاسم للتوافق، لكن نزامنه عند القراءة والحفظ، فبيانات قديمة اختيرت يدوياً تُصحَّح تلقائياً.
 */
const normalizeSystem = (s: HrShiftSystem): HrShiftSystem => ({ ...s, days: (s.days ?? []).map(normalizeShiftDay) });

export function listShifts(): HrShiftSystem[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? ensureShiftColors((p as HrShiftSystem[]).map(normalizeSystem)) : [];
  } catch {
    return [];
  }
}

export function saveShifts(list: HrShiftSystem[]): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ensureShiftColors(list.map(normalizeSystem)))); } catch { /* التخزين غير متاح */ }
}

/** نظام جديد؛ يحصل تلقائياً على أول لون غير مستخدم بين الأنظمة الموجودة (existing). */
export function newShiftSystem(name: string, existing: HrShiftSystem[] = []): HrShiftSystem {
  const days: HrShiftDay[] = DAY_NAMES.map((_, day) => ({
    day, shiftName: "الصباحية", checkIn: "09:00", checkOut: "17:00",
    checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1,
  }));
  return { id: `sh_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name, approved: true, autoDirection: false, color: nextShiftColor(existing.map((s) => s.color)), days };
}

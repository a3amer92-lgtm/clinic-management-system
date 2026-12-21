import type { HrShiftDay } from "../types";

/**
 * المصدر الوحيد لتحديد «يوم انتهاء الشيفت» (نفس اليوم / اليوم التالي).
 * دوال نقية: لا تعتمد على الواجهة ولا على قيمة محفوظة مسبقاً، فكل الحسابات (التعارض، الحضور،
 * التأخير، ساعات العمل، اتجاه البصمة) تشتق اليوم من نفس القاعدة.
 *
 * القاعدة:
 *  - الانتهاء بعد البداية  → نفس اليوم.
 *  - الانتهاء قبل البداية  → اليوم التالي (+1)، أي الشيفت يعبر منتصف الليل.
 *  - الانتهاء = البداية    → لا نفترض 24 ساعة: الشيفت غير صالح حتى يُعدَّل أحد الوقتين.
 */

export function toMinutes(hhmm: string | undefined | null): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m) return null;
  const h = +m[1];
  const min = +m[2];
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** هل وقتا الحضور والانصراف متساويان (حالة تحتاج تحديداً واضحاً من المستخدم)؟ */
export function isZeroLengthShift(checkIn: string, checkOut: string): boolean {
  const a = toMinutes(checkIn);
  const b = toMinutes(checkOut);
  return a !== null && b !== null && a === b;
}

/** هل ينتهي الشيفت في اليوم التالي؟ (الانتهاء < البداية). المتساويان = false ولا يُعتبران 24 ساعة. */
export function endsNextDay(checkIn: string, checkOut: string): boolean {
  const a = toMinutes(checkIn);
  const b = toMinutes(checkOut);
  return a !== null && b !== null && b < a;
}

/** إزاحة يوم الانتهاء عن يوم البداية: 0 أو 1. */
export const endDayOffset = (checkIn: string, checkOut: string): 0 | 1 => (endsNextDay(checkIn, checkOut) ? 1 : 0);

/** مدة الشيفت بالدقائق، أو null إن كان أحد الوقتين فارغاً أو كانا متساويين. */
export function shiftDurationMinutes(checkIn: string, checkOut: string): number | null {
  const a = toMinutes(checkIn);
  const b = toMinutes(checkOut);
  if (a === null || b === null || a === b) return null;
  return b > a ? b - a : b + 1440 - a;
}

/** نص الخطأ العربي إن كانت أوقات اليوم غير صالحة، وإلا null. وقت فارغ = لا شيفت (ليس خطأ). */
export function shiftTimeError(checkIn: string, checkOut: string): string | null {
  const a = toMinutes(checkIn);
  const b = toMinutes(checkOut);
  if (a === null || b === null) return null;
  return a === b ? "وقت الانصراف مساوٍ لوقت الحضور — عدّل أحد الوقتين." : null;
}

/** يعيد اليوم بعد مزامنة checkOutNextDay مع الأوقات (يُستعمل عند الحفظ والقراءة). */
export function normalizeShiftDay<T extends Pick<HrShiftDay, "checkIn" | "checkOut" | "checkOutNextDay">>(d: T): T {
  const next = endsNextDay(d.checkIn, d.checkOut);
  return d.checkOutNextDay === next ? d : { ...d, checkOutNextDay: next };
}

import type { HrEmployee, HrShiftSystem, PunchKind, ScheduledDay } from "../types";
import { employeeSchedule } from "./employeeSchedule";
import { endDayOffset, isZeroLengthShift } from "./shiftTime";

/**
 * أقصى مسافة (بالساعات) بين وقت البصمة وأقرب موعد حضور/انصراف في الشيفت.
 * أبعد من ذلك لا نخمّن ونترك الحركة «غير محدد».
 */
export const MAX_DISTANCE_HOURS = 6;

const HOUR_MS = 3_600_000;

/** يحوّل yyyy-mm-ddTHH:mm:ss (توقيت الجهاز المحلي) إلى Date دون تحويل منطقة زمنية. */
export function parseLocal(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) : null;
}

export function atTime(base: Date, hhmm: string, addDays = 0): Date | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return null;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays, +m[1], +m[2], 0);
}

/** 0=السبت … 6=الجمعة (نفس ترتيب أيام الشيفت). */
export function shiftDayIndex(d: Date): number {
  return (d.getDay() + 1) % 7;
}

/** أقرب موعد حضور/انصراف في الشيفت لوقت البصمة (ضمن الحد المسموح) مع يوم الشيفت المطابق. */
export function matchShift(
  recordTime: string, schedule: ScheduledDay[],
): { kind: PunchKind; day: ScheduledDay } | null {
  if (schedule.length === 0) return null;
  const t = parseLocal(recordTime);
  if (!t) return null;

  let best: { kind: PunchKind; day: ScheduledDay; diff: number } | null = null;
  for (let off = -1; off <= 1; off++) {
    const day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + off);
    const idx = shiftDayIndex(day);
    // الموظف قد يملك أكثر من شيفت في اليوم الواحد (غير متداخلين): نفحص كلهم.
    for (const sd of schedule) {
      if (sd.day !== idx) continue;
      const inDt = atTime(day, sd.checkIn);
      if (!inDt) continue;
      if (isZeroLengthShift(sd.checkIn, sd.checkOut)) continue; // حضور = انصراف: شيفت غير صالح، لا نفترض 24 ساعة
      const outDt = atTime(day, sd.checkOut, endDayOffset(sd.checkIn, sd.checkOut)); // اليوم يُشتق من الأوقات
      const cands: { kind: PunchKind; at: Date | null }[] = [
        { kind: "in", at: inDt }, { kind: "out", at: outDt },
      ];
      for (const c of cands) {
        if (!c.at) continue;
        const diff = Math.abs(t.getTime() - c.at.getTime());
        if (!best || diff < best.diff) best = { kind: c.kind, day: sd, diff };
      }
    }
  }
  return best && best.diff <= MAX_DISTANCE_HOURS * HOUR_MS ? { kind: best.kind, day: best.day } : null;
}

/**
 * يحدد اتجاه الحركة (حضور/انصراف) من مواعيد شيفتات الموظف: الحركة تُنسب لأقرب موعد
 * (حضور أو انصراف) من اليوم السابق/الحالي/التالي، لتغطية الشيفتات التي تعبر منتصف الليل.
 * يعيد null عند عدم إمكانية التحديد (لا شيفت مسند للموظف، أو الحركة بعيدة عن أي موعد).
 */
export function inferPunchFromShift(
  recordTime: string, schedule: ScheduledDay[],
): PunchKind | null {
  return matchShift(recordTime, schedule)?.kind ?? null;
}

/** نوع الحركة المعروض: من شيفت الموظف إن أمكن، وإلا ما سجّله الجهاز. */
export function effectivePunch(
  recordTime: string, devicePunch: PunchKind,
  employee: HrEmployee | undefined, shifts: Map<string, HrShiftSystem>,
): { punch: PunchKind; fromShift: boolean } {
  const inferred = inferPunchFromShift(recordTime, employeeSchedule(employee, [...shifts.values()]));
  return inferred ? { punch: inferred, fromShift: true } : { punch: devicePunch, fromShift: false };
}

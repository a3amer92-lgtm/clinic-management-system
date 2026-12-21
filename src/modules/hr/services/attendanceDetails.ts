import type { HrShiftDay, ScheduledDay } from "../types";
import { MAX_DISTANCE_HOURS, atTime, parseLocal, shiftDayIndex } from "./punchDirection";
import { endDayOffset, isZeroLengthShift } from "./shiftTime";

/**
 * حساب تفاصيل الحضور والانصراف الشهرية لموظف واحد من البصمات المخزنة ونظام الشيفت المسند له.
 * دوال نقية (لا تقرأ التخزين) حتى يسهل اختبارها.
 *
 * القواعد المعتمدة:
 *  - البصمة تُنسب لأقرب موعد (حضور/انصراف) في الشيفتات (اليوم السابق/الحالي/التالي) ضمن MAX_DISTANCE_HOURS.
 *  - البصمات المتقاربة (أقل من DUPLICATE_GAP_MIN دقيقة) تُعدّ بصمة واحدة (ضغطة مكررة).
 *  - بصمتان مختلفتان فأكثر: الحضور = أول بصمة، الانصراف = آخر بصمة بعد منتصف الشيفت.
 *  - بصمة واحدة: تُصنَّف حضوراً أو انصرافاً حسب أقرب موعد، والجانب الآخر «غير مسجَّل» ولا يُخترع له وقت.
 *  - الغياب لا يُحتسب إلا لأيام داخل نطاق البيانات المحفوظة وبعد انتهاء موعد الشيفت.
 *  - يوم بلا وقت حضور/انصراف في نظام الشيفت = راحة أسبوعية.
 *  - الموظف قد يملك عدة شيفتات (مثلاً صباحي في أيام ومسائي في أيام أخرى): كل يوم يُقارن بشيفتات ذلك اليوم فقط.
 */
export const DUPLICATE_GAP_MIN = 30;

export type DayStatus =
  | "present" | "late" | "absent" | "leave" | "rest" | "holiday" | "pending" | "nodata" | "noshift";
export type ShiftStatus = "present" | "late" | "absent" | "pending" | "nodata";

export interface ShiftDetail {
  name: string;
  /** اسم نظام الحضور (الشيفت المسند) الذي ينتمي إليه هذا اليوم. */
  systemName: string;
  /** yyyy-mm-ddTHH:mm:ss (توقيت محلي) */
  scheduledIn: string;
  scheduledOut: string;
  actualIn: string | null;
  actualOut: string | null;
  status: ShiftStatus;
  lateMinutes: number;
  earlyMinutes: number;
  /** null = لا يمكن حسابها (بصمة ناقصة أو لا بصمات). */
  workedMinutes: number | null;
  /** دقائق العمل بعد موعد نهاية الشيفت (الانصراف الفعلي − نهاية الشيفت)، 0 إن انصرف في موعده أو قبله، null بلا بصمة انصراف. */
  overtimeMinutes: number | null;
  /** هل «الوقت الإضافي تلقائياً» مفعّل لهذا اليوم في نظام الشيفتات. */
  overtimeEnabled: boolean;
  /** معامل حساب الوقت الإضافي من نظام الشيفتات (للعرض فقط). */
  overtimeFactor: number;
  /** بصمة مفقودة تحتاج انتباه (لا يُخترع وقتها). */
  missing: "in" | "out" | null;
  punchCount: number;
}

export interface DayDetail {
  /** yyyy-mm-dd */
  date: string;
  dayOfMonth: number;
  weekday: string;
  status: DayStatus;
  shifts: ShiftDetail[];
  workedMinutes: number | null;
  lateMinutes: number;
  earlyMinutes: number;
  /** مجموع الوقت الإضافي (null بلا بصمة انصراف). */
  overtimeMinutes: number | null;
  /** أسماء الشيفتات المقررة مفصولة بـ « - ». */
  scheduleLabel: string;
}

export interface MonthStats {
  /** عدد أيام العمل المقررة في الشهر حسب جدول الشيفت. */
  workingDays: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  /** لا توجد بيانات إجازات في النظام حالياً (دائماً 0). */
  leaveDays: number;
  restDays: number;
  /** أيام العطلة الرسمية للموظف (لا تُحتسب غياباً ولا يوم عمل). */
  holidayDays: number;
  pendingDays: number;
  noDataDays: number;
  workedMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
}

export interface MonthDetails { days: DayDetail[]; stats: MonthStats }

export interface Coverage { first: string | null; last: string | null }

export const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
export const ARABIC_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const p2 = (n: number) => String(n).padStart(2, "0");
export function dateKey(d: Date): string { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export function isoLocal(d: Date): string {
  return `${dateKey(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}
export function daysInMonth(year: number, month: number): number { return new Date(year, month, 0).getDate(); }

/** نطاق تواريخ البصمات المحفوظة (كل الموظفين): خارجه لا نستطيع الجزم بالغياب. */
export function computeCoverage(recordTimes: string[]): Coverage {
  let first: string | null = null;
  let last: string | null = null;
  for (const t of recordTimes) {
    const d = t.slice(0, 10);
    if (!first || d < first) first = d;
    if (!last || d > last) last = d;
  }
  return { first, last };
}

function instanceFor(day: Date, sd: HrShiftDay | undefined): { inAt: Date; outAt: Date } | null {
  if (!sd) return null;
  if (isZeroLengthShift(sd.checkIn, sd.checkOut)) return null; // حضور = انصراف: غير صالح، لا نفترض 24 ساعة
  const inAt = atTime(day, sd.checkIn);
  const outAt = atTime(day, sd.checkOut, endDayOffset(sd.checkIn, sd.checkOut)); // اليوم يُشتق من الأوقات
  if (!inAt || !outAt) return null; // وقت فارغ = لا شيفت في هذا اليوم
  return { inAt, outAt };
}

/** شيفتات الموظف المقررة في هذا اليوم (قد تكون أكثر من واحد، مرتبة بالموعد). */
function daySchedule(schedule: ScheduledDay[], d: Date): ScheduledDay[] {
  const idx = shiftDayIndex(d);
  return schedule.filter((x) => x.day === idx);
}

/** مفتاح نسخة شيفت في تاريخ معيّن. */
const instKey = (day: Date, sd: ScheduledDay) => `${dateKey(day)}#${sd.systemId}`;

const mins = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / 60000);

/** ينسب كل بصمة إلى يوم الشيفت الذي تنتمي إليه (أقرب موعد ضمن الحد المسموح). */
function assignPunches(schedule: ScheduledDay[], punchTimes: string[]): Map<string, Date[]> {
  const map = new Map<string, Date[]>();
  const cap = MAX_DISTANCE_HOURS * 3_600_000;
  for (const iso of punchTimes) {
    const t = parseLocal(iso);
    if (!t) continue;
    let best: { key: string; diff: number } | null = null;
    for (let off = -1; off <= 1; off++) {
      const day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + off);
      for (const sd of daySchedule(schedule, day)) {
        const inst = instanceFor(day, sd);
        if (!inst) continue;
        for (const at of [inst.inAt, inst.outAt]) {
          const diff = Math.abs(t.getTime() - at.getTime());
          if (!best || diff < best.diff) best = { key: instKey(day, sd), diff };
        }
      }
    }
    if (best && best.diff <= cap) {
      const arr = map.get(best.key) ?? [];
      arr.push(t);
      map.set(best.key, arr);
    }
  }
  for (const arr of map.values()) arr.sort((a, b) => a.getTime() - b.getTime());
  return map;
}

function buildShiftDetail(
  sd: ScheduledDay, inAt: Date, outAt: Date, punches: Date[], now: Date, coverage: Coverage, key: string,
): ShiftDetail {
  const name = sd.shiftName;
  // دمج البصمات المتقاربة (ضغطات مكررة) في مجموعات.
  const clusters: { first: Date; last: Date }[] = [];
  for (const t of punches) {
    const c = clusters[clusters.length - 1];
    if (c && mins(c.last, t) < DUPLICATE_GAP_MIN) c.last = t;
    else clusters.push({ first: t, last: t });
  }

  let actualIn: Date | null = null;
  let actualOut: Date | null = null;
  if (clusters.length >= 2) {
    actualIn = clusters[0].first;
    const lastC = clusters[clusters.length - 1];
    const mid = new Date((inAt.getTime() + outAt.getTime()) / 2);
    if (lastC.last >= mid) actualOut = lastC.last; // بصمة قبل المنتصف ليست انصرافاً
  } else if (clusters.length === 1) {
    const c = clusters[0];
    const nearIn = Math.abs(c.first.getTime() - inAt.getTime()) <= Math.abs(c.first.getTime() - outAt.getTime());
    if (nearIn) actualIn = c.first; else actualOut = c.last;
  }

  const hasPunches = punches.length > 0;
  const lateMinutes = actualIn ? Math.max(0, mins(inAt, actualIn)) : 0;
  const earlyMinutes = actualOut ? Math.max(0, mins(actualOut, outAt)) : 0;
  const worked = actualIn && actualOut && actualOut > actualIn ? mins(actualIn, actualOut) : null;
  const overtimeMinutes = actualOut ? Math.max(0, mins(outAt, actualOut)) : null;

  let status: ShiftStatus;
  if (hasPunches) status = lateMinutes > 0 ? "late" : "present";
  else if (inAt > now) status = "pending"; // لم يحن موعده
  else if (!coverage.first || !coverage.last || key < coverage.first || key > coverage.last) status = "nodata";
  else if (outAt > now) status = "pending"; // الشيفت جارٍ ولا توجد بصمة بعد
  else status = "absent";

  let missing: "in" | "out" | null = null;
  if (hasPunches) {
    if (!actualIn && actualOut) missing = "in";
    else if (actualIn && !actualOut && outAt <= now) missing = "out";
  }

  return {
    name, systemName: sd.systemName, scheduledIn: isoLocal(inAt), scheduledOut: isoLocal(outAt),
    actualIn: actualIn ? isoLocal(actualIn) : null, actualOut: actualOut ? isoLocal(actualOut) : null,
    status, lateMinutes, earlyMinutes, workedMinutes: worked, overtimeMinutes,
    overtimeEnabled: !!sd.autoOvertime, overtimeFactor: sd.overtimeFactor, missing, punchCount: punches.length,
  };
}

function aggregateStatus(shifts: ShiftStatus[]): DayStatus {
  if (shifts.includes("late")) return "late";
  if (shifts.includes("present")) return "present";
  if (shifts.includes("absent")) return "absent";
  if (shifts.includes("pending")) return "pending";
  return "nodata";
}

export function buildMonthDetails(args: {
  year: number; month: number;
  /** جدول الموظف الفعلي (من employeeSchedule). فارغ = لا شيفت مسند. */
  schedule: ScheduledDay[];
  /** كل بصمات الموظف (yyyy-mm-ddTHH:mm:ss) — يُقتطع منها ما يخص الشهر. */
  punchTimes: string[]; coverage: Coverage; now: string;
  /**
   * تواريخ العطلة الرسمية لهذا الموظف (yyyy-mm-dd ← اسم المناسبة)، من officialHolidayMapFor:
   * تشمل فقط الإجازات المفعّلة التي لم يُكلَّف فيها بالعمل. اليوم المكلَّف بالعمل لا يرد هنا فيخضع للقواعد الطبيعية.
   */
  officialHolidays?: ReadonlyMap<string, string>;
}): MonthDetails {
  const { year, month, schedule, punchTimes, coverage, officialHolidays } = args;
  const now = parseLocal(args.now) ?? new Date();
  const assigned = schedule.length ? assignPunches(schedule, punchTimes) : new Map<string, Date[]>();

  const days: DayDetail[] = [];
  for (let n = 1; n <= daysInMonth(year, month); n++) {
    const d = new Date(year, month - 1, n);
    const key = dateKey(d);
    const base = { date: key, dayOfMonth: n, weekday: ARABIC_WEEKDAYS[d.getDay()] };

    if (schedule.length === 0) {
      days.push({ ...base, status: "noshift", shifts: [], workedMinutes: null, lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: null, scheduleLabel: "—" });
      continue;
    }
    // عطلة رسمية لهذا الموظف: لا غياب ولا تأخير ولا خصم، والبصمات في هذا اليوم لا تُحتسب حضوراً.
    const holidayName = officialHolidays?.get(key);
    if (holidayName !== undefined) {
      days.push({ ...base, status: "holiday", shifts: [], workedMinutes: null, lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: null, scheduleLabel: holidayName || "عطلة رسمية" });
      continue;
    }
    const shifts: ShiftDetail[] = [];
    for (const sd of daySchedule(schedule, d)) {
      const inst = instanceFor(d, sd);
      if (inst) shifts.push(buildShiftDetail(sd, inst.inAt, inst.outAt, assigned.get(instKey(d, sd)) ?? [], now, coverage, key));
    }
    if (shifts.length === 0) {
      days.push({ ...base, status: "rest", shifts: [], workedMinutes: null, lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: null, scheduleLabel: "—" });
      continue;
    }
    shifts.sort((a, b) => a.scheduledIn.localeCompare(b.scheduledIn));
    const worked = shifts.map((s) => s.workedMinutes).filter((v): v is number => v !== null);
    days.push({
      ...base,
      status: aggregateStatus(shifts.map((s) => s.status)),
      shifts,
      workedMinutes: worked.length ? worked.reduce((a, b) => a + b, 0) : null,
      lateMinutes: shifts.reduce((a, s) => a + s.lateMinutes, 0),
      earlyMinutes: shifts.reduce((a, s) => a + s.earlyMinutes, 0),
      overtimeMinutes: shifts.some((s) => s.overtimeMinutes !== null)
        ? shifts.reduce((a, s) => a + (s.overtimeMinutes ?? 0), 0) : null,
      scheduleLabel: shifts.map((s) => s.name).join(" - "),
    });
  }

  const count = (f: (d: DayDetail) => boolean) => days.filter(f).length;
  const stats: MonthStats = {
    workingDays: count((d) => d.shifts.length > 0),
    presentDays: count((d) => d.status === "present" || d.status === "late"),
    lateDays: count((d) => d.status === "late"),
    absentDays: count((d) => d.status === "absent"),
    leaveDays: 0,
    restDays: count((d) => d.status === "rest"),
    holidayDays: count((d) => d.status === "holiday"),
    pendingDays: count((d) => d.status === "pending"),
    noDataDays: count((d) => d.status === "nodata"),
    workedMinutes: days.reduce((a, d) => a + (d.workedMinutes ?? 0), 0),
    lateMinutes: days.reduce((a, d) => a + d.lateMinutes, 0),
    earlyMinutes: days.reduce((a, d) => a + d.earlyMinutes, 0),
  };
  return { days, stats };
}

/** 8:05 */
export function formatHours(totalMinutes: number | null): string {
  if (totalMinutes === null) return "--";
  return `${Math.floor(totalMinutes / 60)}:${p2(totalMinutes % 60)}`;
}

/** مدة موحّدة للعرض: «9 س 10 د» / «45 د» / «2 س». */
export function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h && m) return `${h} س ${m} د`;
  return h ? `${h} س` : `${m} د`;
}

/** 08:45 ص — من yyyy-mm-ddTHH:mm:ss */
export function formatTime12(iso: string | null): string {
  if (!iso) return "—";
  const h = Number(iso.slice(11, 13));
  const m = iso.slice(14, 16);
  return `${p2(h % 12 === 0 ? 12 : h % 12)}:${m} ${h < 12 ? "ص" : "م"}`;
}

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  present: "حاضر", late: "متأخر", absent: "غائب", leave: "إجازة", rest: "إجازة أسبوعية",
  holiday: "إجازة رسمية", pending: "لم يحن", nodata: "لا توجد بيانات", noshift: "بدون شيفت",
};
export const SHIFT_STATUS_LABEL: Record<ShiftStatus, string> = {
  present: "حاضر", late: "متأخر", absent: "غائب", pending: "لم يحن", nodata: "لا توجد بيانات",
};

function csvCell(v: string, guard = false): string {
  let s = v;
  if (guard && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV (UTF-8 مع BOM) يفتح في Excel: صف لكل شيفت في كل يوم (ويوم بلا شيفت صف واحد). */
export function monthToCsv(days: DayDetail[]): string {
  const head = ["التاريخ", "اليوم", "حالة اليوم", "الشيفت", "الحضور المقرر", "الحضور الفعلي",
    "الانصراف المقرر", "الانصراف الفعلي", "حالة الشيفت", "التأخير (دقيقة)", "الخروج المبكر (دقيقة)", "ساعات العمل", "الأوفر تايم (دقيقة)"];
  const lines = [head.join(",")];
  const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : "");
  for (const d of days) {
    if (d.shifts.length === 0) {
      lines.push([d.date, d.weekday, DAY_STATUS_LABEL[d.status], "", "", "", "", "", "", "", "", "", ""].join(","));
      continue;
    }
    for (const s of d.shifts) {
      lines.push([
        d.date, d.weekday, DAY_STATUS_LABEL[d.status], csvCell(s.name, true),
        hhmm(s.scheduledIn), hhmm(s.actualIn), hhmm(s.scheduledOut), hhmm(s.actualOut),
        SHIFT_STATUS_LABEL[s.status], String(s.lateMinutes), String(s.earlyMinutes), formatHours(s.workedMinutes),
        s.overtimeMinutes === null ? "" : String(s.overtimeMinutes),
      ].join(","));
    }
  }
  return "\uFEFF" + lines.join("\r\n");
}

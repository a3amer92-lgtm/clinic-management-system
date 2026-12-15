import type { HrEmployee, HrShiftAssignment, HrShiftDay, HrShiftSystem, ScheduledDay } from "../types";
import { DAY_NAMES } from "./shiftsStore";
import { endsNextDay, shiftTimeError, toMinutes } from "./shiftTime";

/**
 * جدول الموظف الفعلي = الشيفتات المسندة له × أيام عمله في كل شيفت.
 * دوال نقية (لا تقرأ التخزين) حتى يسهل اختبارها، وتُستخدم في الواجهة وفي الـ service قبل الحفظ.
 */
const DAY_MIN = 1440;
const WEEK_MIN = 7 * DAY_MIN;

/**
 * فترة اليوم على محور الأسبوع (دقائق من السبت 00:00). يوم الانتهاء يُشتق تلقائياً من الأوقات
 * (الانتهاء < البداية ← اليوم التالي) ولا يُقرأ من checkOutNextDay المخزَّن.
 * وقت فارغ أو وقتان متساويان = لا فترة صالحة (null): لا نفترض شيفت 24 ساعة.
 */
export function dayInterval(d: HrShiftDay): { start: number; end: number } | null {
  const a = toMinutes(d.checkIn);
  const b = toMinutes(d.checkOut);
  if (a === null || b === null || a === b) return null;
  const start = d.day * DAY_MIN + a;
  const end = d.day * DAY_MIN + b + (endsNextDay(d.checkIn, d.checkOut) ? DAY_MIN : 0);
  return { start, end };
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  // مقارنة دائرية: شيفت الجمعة الليلي قد يتداخل مع شيفت السبت الصباحي.
  for (const shift of [-WEEK_MIN, 0, WEEK_MIN]) {
    if (a.start < b.end + shift && b.start + shift < a.end) return true;
  }
  return false;
}

/** يدمج الإسنادات مع جداول الأنظمة: يوماً بيوم، ويتجاهل أي يوم لم يعد ضمن أيام النظام. */
export function resolveAssignments(assignments: HrShiftAssignment[], systems: HrShiftSystem[]): ScheduledDay[] {
  const out: ScheduledDay[] = [];
  for (const a of assignments) {
    const sys = systems.find((s) => s.id === a.shiftId);
    if (!sys) continue;
    for (const day of new Set(a.days)) {
      const sd = sys.days.find((x) => x.day === day);
      if (sd) out.push({ ...sd, systemId: sys.id, systemName: sys.name });
    }
  }
  return out.sort((x, y) => x.day - y.day || x.checkIn.localeCompare(y.checkIn));
}

/** جدول الموظف. موظف قديم لم يُرحَّل بعد (shiftId فقط) يُعامل كأنه مسند لكل أيام نظامه. */
export function employeeSchedule(emp: HrEmployee | undefined, systems: HrShiftSystem[]): ScheduledDay[] {
  if (!emp) return [];
  if (emp.shiftAssignments) return resolveAssignments(emp.shiftAssignments, systems);
  if (emp.shiftId) {
    const sys = systems.find((s) => s.id === emp.shiftId);
    if (sys) return resolveAssignments([{ shiftId: sys.id, days: sys.days.map((d) => d.day) }], systems);
  }
  return [];
}

/** يرجع نص الخطأ العربي أو null إن كانت الإسنادات صحيحة. */
export function validateAssignments(assignments: HrShiftAssignment[], systems: HrShiftSystem[]): string | null {
  const seen = new Set<string>();
  for (const a of assignments) {
    const sys = systems.find((s) => s.id === a.shiftId);
    if (!sys) return "أحد الشيفتات المسندة غير موجود في النظام.";
    if (seen.has(a.shiftId)) return `الشيفت «${sys.name}» مضاف أكثر من مرة.`;
    seen.add(a.shiftId);
    if (a.days.length === 0) return `حدد يوم عمل واحداً على الأقل للشيفت «${sys.name}».`;
    for (const day of a.days) {
      const sd = sys.days.find((d) => d.day === day);
      if (!sd) return `يوم ${DAY_NAMES[day] ?? day} ليس من أيام عمل الشيفت «${sys.name}».`;
      if (shiftTimeError(sd.checkIn, sd.checkOut)) return `الشيفت «${sys.name}» يوم ${DAY_NAMES[day]}: ${shiftTimeError(sd.checkIn, sd.checkOut)}`;
    }
  }
  const items = resolveAssignments(assignments, systems)
    .map((sd) => ({ sd, iv: dayInterval(sd) }))
    .filter((x): x is { sd: ScheduledDay; iv: { start: number; end: number } } => x.iv !== null);
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (overlaps(items[i].iv, items[j].iv)) {
        const a = items[i].sd;
        const b = items[j].sd;
        return `تعارض بين «${a.systemName}» (${a.checkIn}–${a.checkOut}) و«${b.systemName}» (${b.checkIn}–${b.checkOut}) ${a.day === b.day ? `يوم ${DAY_NAMES[a.day]}` : `بين يومي ${DAY_NAMES[a.day]} و${DAY_NAMES[b.day]}`}: الأوقات متداخلة.`;
      }
    }
  }
  return null;
}

export interface AssignmentLine {
  days: number[];
  checkIn: string;
  checkOut: string;
  nextDay: boolean;
}

/** يجمّع أيام الإسناد التي لها نفس المواعيد في سطر واحد للعرض. */
export function summarizeAssignment(a: HrShiftAssignment, sys: HrShiftSystem | undefined): AssignmentLine[] {
  if (!sys) return [];
  const groups = new Map<string, AssignmentLine>();
  for (const day of [...new Set(a.days)].sort((x, y) => x - y)) {
    const sd = sys.days.find((d) => d.day === day);
    if (!sd) continue;
    const nextDay = endsNextDay(sd.checkIn, sd.checkOut);
    const key = `${sd.checkIn}|${sd.checkOut}|${nextDay}`;
    const g = groups.get(key) ?? { days: [], checkIn: sd.checkIn, checkOut: sd.checkOut, nextDay };
    g.days.push(day);
    groups.set(key, g);
  }
  return [...groups.values()];
}

export const dayNames = (days: number[]): string => days.map((d) => DAY_NAMES[d]).join(" - ");

/** نص مختصر للقوائم: «الصباحية (السبت - الأحد) ، المسائية (الثلاثاء)». */
export function assignmentsLabel(assignments: HrShiftAssignment[] | undefined, systems: HrShiftSystem[]): string {
  const parts = (assignments ?? [])
    .map((a) => {
      const sys = systems.find((s) => s.id === a.shiftId);
      return sys ? `${sys.name} (${dayNames([...a.days].sort((x, y) => x - y))})` : null;
    })
    .filter((x): x is string => x !== null);
  return parts.length ? parts.join("، ") : "—";
}

/** ترحيل موظف قديم (shiftId) إلى الهيكل الجديد: نفس الشيفت بكل أيام نظامه. يعيد الكائن نفسه إن لم يلزم ترحيل. */
export function migrateEmployee(e: HrEmployee, systems: HrShiftSystem[]): HrEmployee {
  if (e.shiftAssignments !== undefined || !e.shiftId) return e;
  const sys = systems.find((s) => s.id === e.shiftId);
  if (!sys) return e; // النظام غير موجود: نترك shiftId كما هو ولا نفقد أي بيانات
  const { shiftId: _legacy, ...rest } = e;
  return { ...rest, shiftAssignments: [{ shiftId: sys.id, days: sys.days.map((d) => d.day) }] };
}

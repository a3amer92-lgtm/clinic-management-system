import type { HrEmployee, HrShiftAssignment, HrShiftSystem } from "../types";
import type { EmployeeProfile } from "../types/employeeProfile";
import { dayInterval, employeeSchedule, validateAssignments } from "./employeeSchedule";
import { DAY_NAMES } from "./shiftsStore";
import { endsNextDay, shiftTimeError } from "./shiftTime";

/**
 * منطق شاشة توزيع الشيفتات على الموظفين (دوال نقية بلا قراءة تخزين، لتسهيل الاختبار).
 * التخزين نفسه لم يتغير: shiftAssignments داخل الموظف + أنظمة الحضور (clinic.hr.shifts.v1).
 */

/** ترتيب عرض أيام الأسبوع: الأحد ← السبت (القيم هي نفس ترميز النظام: 0=السبت … 6=الجمعة). */
export const DISPLAY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const sortDaysForDisplay = <T extends { day: number }>(days: T[]): T[] =>
  [...days].sort((a, b) => DISPLAY_DAY_ORDER.indexOf(a.day) - DISPLAY_DAY_ORDER.indexOf(b.day));

/** إسنادات الموظف؛ موظف قديم (shiftId فقط) يُعامل كأنه مسند لكل أيام نظامه. */
export function assignmentsOf(e: HrEmployee, systems: HrShiftSystem[]): HrShiftAssignment[] {
  return e.shiftAssignments ?? (e.shiftId ? [{ shiftId: e.shiftId, days: employeeSchedule(e, systems).map((d) => d.day) }] : []);
}

// ───────────────────────── حالة الجدول ─────────────────────────

export type ScheduleStatus = "complete" | "none" | "incomplete";
export interface StatusInfo { status: ScheduleStatus; reason: string }

/**
 * تُحسب من البيانات الفعلية لا من وجود سجل فقط:
 * - غير محدد: لا إسناد أصلاً.
 * - غير مكتمل: يوجد إسناد لكنه غير صالح (نظام محذوف، بلا أيام، يوم خارج النظام، مواعيد فارغة، أو تعارض).
 * - مكتمل: كل الإسنادات صالحة وبمواعيد كاملة وبلا تعارض.
 */
export function scheduleStatus(e: HrEmployee, systems: HrShiftSystem[]): StatusInfo {
  const list = assignmentsOf(e, systems);
  if (list.length === 0) {
    if (e.shiftAssignments === undefined && e.shiftId) {
      return { status: "incomplete", reason: "الشيفت المسجَّل للموظف غير موجود في أنظمة الحضور." };
    }
    return { status: "none", reason: "لا يوجد جدول شيفتات مسجل." };
  }
  for (const a of list) {
    const sys = systems.find((s) => s.id === a.shiftId);
    if (!sys) return { status: "incomplete", reason: "أحد الشيفتات المسندة غير موجود في أنظمة الحضور." };
    if (a.days.length === 0) return { status: "incomplete", reason: `لم تُحدَّد أيام عمل للشيفت «${sys.name.trim()}».` };
    for (const day of a.days) {
      const sd = sys.days.find((d) => d.day === day);
      if (!sd) return { status: "incomplete", reason: `يوم ${DAY_NAMES[day] ?? day} لم يعد ضمن أيام الشيفت «${sys.name.trim()}».` };
      const te = shiftTimeError(sd.checkIn, sd.checkOut);
      if (te) return { status: "incomplete", reason: `${te} (يوم ${DAY_NAMES[day]} في «${sys.name.trim()}»)` };
      if (dayInterval(sd) === null) return { status: "incomplete", reason: `مواعيد الحضور/الانصراف ناقصة يوم ${DAY_NAMES[day]} في «${sys.name.trim()}».` };
    }
  }
  const err = validateAssignments(list, systems);
  if (err) return { status: "incomplete", reason: err };
  return { status: "complete", reason: "جدول مكتمل وصالح." };
}

// ───────────────────────── البحث والتصفية ─────────────────────────

export const NO_DEPARTMENT = "__none__";

export type StatusFilter = "all" | "has" | "none" | "incomplete";
export interface DistributionFilters {
  name: string;
  code: string;
  /** اسم القسم، أو NO_DEPARTMENT، أو "" = كل الأقسام. */
  department: string;
  status: StatusFilter;
}
export const EMPTY_FILTERS: DistributionFilters = { name: "", code: "", department: "", status: "all" };

/** توحيد الحروف العربية المتشابهة لبحث أسهل (أ/إ/آ، ى/ي، ة/ه) وإزالة التشكيل. */
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

/** قسم الموظف من كارت الموظف (بدون تعديل أي مخزن). */
export const departmentOf = (e: HrEmployee, profiles: Record<string, Pick<EmployeeProfile, "department">>): string =>
  (profiles[e.id]?.department ?? "").trim();

/** كل الفلاتر تعمل معاً (AND). «لديه جدول» = له إسناد مسجل (مكتمل أو غير مكتمل). */
export function filterEmployees(
  employees: HrEmployee[],
  profiles: Record<string, Pick<EmployeeProfile, "department">>,
  systems: HrShiftSystem[],
  f: DistributionFilters,
): HrEmployee[] {
  const name = normalizeArabic(f.name);
  const code = f.code.trim().toLowerCase();
  return employees.filter((e) => {
    if (name && !normalizeArabic(e.name).includes(name)) return false;
    if (code && !e.zkCode.toLowerCase().includes(code)) return false;
    if (f.department) {
      const d = departmentOf(e, profiles);
      if (f.department === NO_DEPARTMENT ? d !== "" : d !== f.department) return false;
    }
    if (f.status !== "all") {
      const st = scheduleStatus(e, systems).status;
      if (f.status === "has" && st === "none") return false;
      if (f.status === "none" && st !== "none") return false;
      if (f.status === "incomplete" && st !== "incomplete") return false;
    }
    return true;
  });
}

// ───────────────────────── التطبيق الجماعي ─────────────────────────

export interface ApplySpec {
  shiftId: string;
  days: number[];
  /** replace: أيام هذا الشيفت تصبح بالضبط الأيام المختارة. merge: تُضاف إلى أيامه الحالية. */
  mode: "replace" | "merge";
}

export interface PlanItem {
  employee: HrEmployee;
  ok: boolean;
  /** الإسنادات الجديدة (عند ok). */
  next?: HrShiftAssignment[];
  error?: string;
  /** النتيجة مطابقة للحالي (لا حاجة للكتابة). */
  unchanged?: boolean;
}

const sortedUnique = (days: number[]): number[] => [...new Set(days)].sort((a, b) => a - b);
const sameAssignments = (a: HrShiftAssignment[], b: HrShiftAssignment[]): boolean => {
  const key = (l: HrShiftAssignment[]) =>
    JSON.stringify([...l].map((x) => [x.shiftId, sortedUnique(x.days)]).sort((p, q) => String(p[0]).localeCompare(String(q[0]))));
  return key(a) === key(b);
};

export function validateApplySpec(systems: HrShiftSystem[], spec: ApplySpec): string | null {
  const sys = systems.find((s) => s.id === spec.shiftId);
  if (!sys) return "اختر الشيفت المطلوب.";
  if (spec.days.length === 0) return "حدد يوم عمل واحداً على الأقل.";
  for (const d of spec.days) if (!sys.days.some((x) => x.day === d)) return `يوم ${DAY_NAMES[d] ?? d} ليس من أيام الشيفت «${sys.name.trim()}».`;
  return null;
}

export function planBulkApply(employees: HrEmployee[], systems: HrShiftSystem[], spec: ApplySpec): PlanItem[] {
  const specError = validateApplySpec(systems, spec);
  return employees.map((employee) => {
    if (specError) return { employee, ok: false, error: specError };
    const cur = assignmentsOf(employee, systems);
    const existing = cur.find((a) => a.shiftId === spec.shiftId);
    const days = sortedUnique(spec.mode === "merge" && existing ? [...existing.days, ...spec.days] : spec.days);
    const next: HrShiftAssignment[] = existing
      ? cur.map((a) => (a.shiftId === spec.shiftId ? { shiftId: a.shiftId, days } : { shiftId: a.shiftId, days: [...a.days] }))
      : [...cur.map((a) => ({ shiftId: a.shiftId, days: [...a.days] })), { shiftId: spec.shiftId, days }];
    const error = validateAssignments(next, systems);
    if (error) return { employee, ok: false, error };
    return { employee, ok: true, next, unchanged: sameAssignments(cur, next) };
  });
}

// ───────────────────────── نسخ الجدول ─────────────────────────

/**
 * ينسخ إسنادات (شيفتات + أيام) موظف إلى آخرين فقط — لا يُنسخ أي بيان شخصي.
 * جدول الهدف يُستبدل بجدول المصدر. المصدر يجب أن يكون جدوله «مكتملاً».
 */
export function planCopy(
  source: HrEmployee, targets: HrEmployee[], systems: HrShiftSystem[],
): { sourceError?: string; items: PlanItem[] } {
  const src = scheduleStatus(source, systems);
  if (src.status === "none") return { sourceError: "الموظف المصدر ليس لديه جدول شيفتات لنسخه.", items: [] };
  if (src.status === "incomplete") return { sourceError: `جدول الموظف المصدر غير مكتمل: ${src.reason}`, items: [] };
  const copy = assignmentsOf(source, systems).map((a) => ({ shiftId: a.shiftId, days: sortedUnique(a.days) }));
  const items = targets
    .filter((t) => t.id !== source.id)
    .map((employee): PlanItem => {
      const next = copy.map((a) => ({ shiftId: a.shiftId, days: [...a.days] }));
      const error = validateAssignments(next, systems);
      if (error) return { employee, ok: false, error };
      return { employee, ok: true, next, unchanged: sameAssignments(assignmentsOf(employee, systems), next) };
    });
  return { items };
}

// ───────────────────────── رأس عمود الشيفت ─────────────────────────

/** ساعات العمل لرأس العمود: مدى واحد، أو مدىان، أو «مواعيد متعددة» (لا تتكرر داخل الصفوف). */
export function shiftHoursLabel(sys: Pick<HrShiftSystem, "days">): string {
  const set = new Set<string>();
  for (const d of sys.days) {
    if (!d.checkIn || !d.checkOut) continue;
    set.add(`${d.checkIn} → ${d.checkOut}${endsNextDay(d.checkIn, d.checkOut) ? " (+1)" : ""}`);
  }
  const list = [...set];
  if (list.length === 0) return "";
  return list.length <= 2 ? list.join(" / ") : "مواعيد متعددة";
}

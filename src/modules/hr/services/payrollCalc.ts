/**
 * محرك احتساب مسير الرواتب — دوال نقية: لا تقرأ localStorage ولا تكتب فيه.
 * كل المدخلات تُمرَّر صراحةً (انظر payrollData.ts الذي يجمعها من المخازن الحالية)، فيسهل اختباره.
 *
 * القاعدة الحاكمة: لا قواعد مالية مخترعة. أي سياسة غير مُعدّة أو بيانة ناقصة لا تتحول إلى صفر صامت؛
 * تظهر كـ «مشكلة» (PayrollIssue) تحدد حالة الموظف: مؤهل / يحتاج مراجعة / غير مؤهل.
 *
 * المعادلات (كلها مأخوذة من إعدادات الرواتب وكارت الموظف):
 *   الراتب الأساسي        = كارت الموظف.salaryAmount (المصدر الوحيد؛ لا تُحتسب أي حركة «مرتب أساسي» ثانية)
 *   قيمة اليوم (شهري)     = الراتب ÷ أيام الشهر التقويمية   أو   الراتب ÷ أيام العمل الشهرية بالكارت (حسب السياسة)
 *   خصم الغياب/الإجازة    = شهري: الأيام × قيمة اليوم | بالساعة: الساعات × قيمة الساعة | بالشيفت: الشيفتات × قيمة الشيفت
 *   خصم التأخير/الانصراف  = calcLate (نظام التأخير الحالي) ثم: شيفت = الوحدات × قيمة الشيفت، دقائق = (الوحدات × سعر الساعة) ÷ 60
 *   الإضافي (حضور)        = (دقائق الإضافي ÷ 60) × سعر الساعة × المعامل
 *   الإضافي (حركات)       = مجموع الحركة المعتمدة × المعامل
 *   الصافي                = الراتب الأساسي + المستحقات − الاستقطاعات
 */
import type { EmployeeCardData } from "../types/employeeCard";
import type { HrEmployee } from "../types";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { parseAmount } from "./salaryCalc";
import { calcLate, type LateSystem } from "./lateSystemsStore";
import { CARD_LINE_OPTIONS } from "./employeeCardStore";
import { activeItemsFor, itemAppliesTo, type PayrollItemDef } from "./payrollItemsStore";
import { isPolicyActive, parseFactor, type PayBasis, type PayrollSettings } from "./payrollSettingsStore";
import { LEAVE_TYPE_CATALOG, type LeaveTypesConfig } from "./leaveTypesStore";
import { isApproved, type HrLeave } from "./leavesStore";
import type { HrMovement } from "./movementsStore";
import type { MovementType } from "./movementTypesStore";
import type { PermissionRequest } from "./permissionRequestsStore";
import { isPayrollPermission, storedExcessHours } from "./permissionCalc";
import { DAY_STATUS_LABEL, daysInMonth, type DayStatus, type MonthDetails, type ShiftDetail } from "./attendanceDetails";

/* ====================== الأنواع ====================== */

export type CalcStatus = "eligible" | "review" | "ineligible";
export const CALC_STATUS_LABEL: Record<CalcStatus, string> = {
  eligible: "مؤهل للاحتساب",
  review: "يحتاج مراجعة",
  ineligible: "غير مؤهل للاحتساب",
};

export type LineGroup = "earning" | "deduction";
export type LineCategory =
  | "basic" | "allowance" | "incentive" | "overtime"
  | "absence" | "unpaidLeave" | "late" | "earlyLeave" | "movementDeduction"
  /** خصم الأذونات الإضافية (الساعات الخارجة عن الرصيد المجاني الشهري) من شاشة الأذونات والمأموريات. */
  | "permissionDeduction"
  /** بند معرَّف في شاشة «بنود المرتبات»؛ المجموعة (استحقاق/استقطاع) تحددها خاصية النوع في التعريف لا اسمه. */
  | "payItem";

export interface PayrollLine {
  category: LineCategory;
  group: LineGroup;
  label: string;
  amount: number;
  /** شرح مختصر لطريقة الاحتساب (يظهر في القسيمة). */
  detail: string;
  /** معرّفات الحركات التي دخلت هذا البند (لمنع التكرار وللتتبع). */
  refs: string[];
  /** لقطة تعريف البند وقت الاحتساب (للبنود المعرَّفة فقط): تحفظ مع المسير المعتمد فلا يتأثر بتعديل التعريف لاحقاً. */
  item?: PayrollLineItemSnapshot;
}

export interface PayrollLineItemSnapshot {
  id: string;
  code: number;
  name: string;
  kind: "earning" | "deduction";
  calcMethod: "fixed" | "percentOfSalary" | "fromEmployeeCard";
  /** المبلغ/النسبة المعرَّفة وقت الاحتساب (null = من الكارت). */
  value: string | null;
  scope: { mode: string; ids: string[] };
  /** المبلغ الذي دخل الحساب فعلاً. */
  amount: number;
}

/** بند معرَّف ينطبق على الموظف ولم يدخل الحساب، مع السبب (يظهر في القسيمة، ولا يتحول إلى صفر). */
export interface UnavailableItem {
  id: string;
  code: number;
  name: string;
  kind: "earning" | "deduction";
  reason: string;
}

export interface PayrollIssue {
  /** blocking = غير مؤهل، review = يحتاج مراجعة. */
  level: "blocking" | "review";
  message: string;
  /** البند المتأثر في القسيمة (إن وُجد) فيظهر «غير محتسب» بدل صفر. */
  category?: LineCategory;
}

export interface PayrollDayRow {
  date: string;
  day: number;
  weekday: string;
  status: DayStatus | "leave" | "unpaidLeave";
  statusLabel: string;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  workedMinutes: number | null;
  overtimeMinutes: number | null;
  absent: boolean;
  leaveType: string;
}

export interface AttendanceSummary {
  workDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  lateMinutes: number;
  earlyMinutes: number;
  workedMinutes: number;
  overtimeMinutes: number;
  leaveDays: number;
  unpaidLeaveDays: number;
  noDataDays: number;
  pendingDays: number;
}

export interface EmployeePayroll {
  employeeId: string;
  zkCode: string;
  name: string;
  department: string;
  jobTitle: string;
  nationalId: string;
  basis: PayBasis | null;
  basisLabel: string;
  /** null = غير متاح (لا يُعامل كصفر). */
  baseSalary: number | null;
  lines: PayrollLine[];
  totalEarnings: number | null;
  totalDeductions: number | null;
  net: number | null;
  status: CalcStatus;
  issues: PayrollIssue[];
  /** بنود غير مُعدّة في النظام (التأمينات/الضرائب/السلف) — تُعرض كما هي ولا تدخل الحساب. */
  notConfigured: string[];
  /** ملاحظات معلوماتية (ليست مشاكل): بنود استُبعدت عمداً لمنع الازدواج. */
  notes: string[];
  /** بنود معرَّفة تنطبق على الموظف لكن تعذّر احتسابها (سياسة/بيانات ناقصة). غائب في المسيرات القديمة. */
  unavailableItems?: UnavailableItem[];
  attendance: AttendanceSummary;
  days: PayrollDayRow[];
  /**
   * مبلغ صافٍ مُدخَل يدوياً عند الاعتماد الاستثنائي لموظف تعذّر احتسابه (لا يُكتب إلا في لقطة الاعتماد).
   * محرك الحساب لا يملأ هذا الحقل أبداً.
   */
  manual?: ManualSalary;
}

/** راتب صافٍ صريح أدخله المسؤول بدل قيمة غير قابلة للاحتساب، مع مصدره وسببه. */
export interface ManualSalary {
  amount: number;
  source: string;
  reason: string;
  enteredBy: string;
  enteredAt: string;
}

export interface PayrollInput {
  employee: Pick<HrEmployee, "id" | "name" | "zkCode">;
  card: EmployeeCardData;
  /** اسم نظام المرتب المربوط بالكارت؛ null إن لم يوجد نظام أو لم يعد موجوداً. */
  salarySystemName: string | null;
  month: MonthDetails;
  /** هل للموظف شيفتات مسندة. */
  hasSchedule: boolean;
  movements: HrMovement[];
  leaves: HrLeave[];
  /** سجلات الأذونات (شاشة الأذونات والمأموريات). غيابها = لا خصم أذونات (توافق مع المصادر القديمة). */
  permissions?: PermissionRequest[];
}

export interface PayrollContext {
  year: number;
  month: number;
  settings: PayrollSettings;
  leaveTypes: LeaveTypesConfig;
  lateSystems: LateSystem[];
  movementTypes: MovementType[];
  /** تعريفات «بنود المرتبات». غيابها = لا بنود معرَّفة (سلوك المحرك السابق كما هو). */
  payItems?: PayrollItemDef[];
}

/* ====================== أدوات ====================== */

const p2 = (n: number) => String(n).padStart(2, "0");
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const positive = (s: string | undefined): number | null => {
  const n = parseAmount(s ?? "");
  return Number.isFinite(n) && n > 0 ? n : null;
};
const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : null);

/** نظام المرتب → أساس الراتب (نفس أسلوب basisFromName: الاسم هو المرجع). null = لا نظام. */
export function payBasisOf(systemName: string | null | undefined): PayBasis | null {
  if (!systemName || !systemName.trim()) return null;
  if (/ساع/.test(systemName)) return "hourly";
  if (/شيفت|وردي/.test(systemName)) return "shift";
  return "monthly";
}

export const NOT_CONFIGURED_LABELS = { insurance: "التأمينات الاجتماعية", tax: "الضرائب", advances: "السلف" } as const;

const norm = normalizeArabic;
const isBasicSalaryType = (name: string) => /مرتب\s*اساس/.test(norm(name));
const isLateType = (name: string) => /تاخير/.test(norm(name));
const isEarlyType = (name: string) => /انصراف\s*مبكر/.test(norm(name));
const isUnpaidLeaveType = (name: string) => /اجازه\s*(بالخصم|بدون)/.test(norm(name));
const isOvertimeType = (name: string) => /^(اضافي|اوفرتايم|اوفر\s*تايم)$/.test(norm(name));
const isIncentiveType = (name: string) => /حواف|حافز|مكاف/.test(norm(name));

function shiftCode(card: EmployeeCardData, systemName: string): "A" | "B" | "C" | null {
  const n = systemName.trim();
  if (!n) return null;
  for (const c of ["A", "B", "C"] as const) if (card[`shift${c}`].trim() === n) return c;
  return null;
}
const shiftValueOf = (card: EmployeeCardData, systemName: string): number | null => {
  const c = shiftCode(card, systemName);
  return c ? positive(card[`shiftValue${c}`]) : null;
};
const hourRateOf = (card: EmployeeCardData, systemName: string): number | null => {
  const c = shiftCode(card, systemName);
  return (c ? positive(card[`shiftRate${c}`]) : null) ?? positive(card.hourlyRate);
};
const shiftHoursOf = (s: Pick<ShiftDetail, "scheduledIn" | "scheduledOut">): number => {
  const a = new Date(s.scheduledIn).getTime();
  const b = new Date(s.scheduledOut).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? (b - a) / 3_600_000 : 0;
};

/** نوع الإجازة → مدفوعة؟ null = نوع غير معروف. الاسم القديم «أجازة من الرصيد» مدفوع (يُخصم من الرصيد). */
export function leavePaid(type: string, cfg: LeaveTypesConfig): boolean | null {
  const n = norm(type);
  const def = LEAVE_TYPE_CATALOG.find((t) => norm(t.name) === n);
  if (def) return cfg.types[def.id].paid;
  if (n === norm("أجازة من الرصيد") || n === norm("إجازة من الرصيد")) return true;
  return null;
}

interface LeaveDay { type: string; paid: boolean | null }

/** أيام الشهر المغطاة بإجازات معتمدة (إجازة واحدة لكل يوم). */
function leaveDayMap(leaves: HrLeave[], year: number, month: number, cfg: LeaveTypesConfig): Map<string, LeaveDay> {
  const map = new Map<string, LeaveDay>();
  const n = daysInMonth(year, month);
  for (const l of leaves) {
    if (!isApproved(l.status)) continue;
    for (let d = 1; d <= n; d++) {
      const key = `${year}-${p2(month)}-${p2(d)}`;
      if (key >= l.from.slice(0, 10) && key <= l.to.slice(0, 10) && !map.has(key)) map.set(key, { type: l.leaveType, paid: leavePaid(l.leaveType, cfg) });
    }
  }
  return map;
}

interface Unit { date: string; shifts: { systemName: string; hours: number }[] }

/** قيمة اليوم للراتب الشهري حسب الطريقة المعتمدة (مصدر واحد للحساب وللمعاينة). null = غير متاحة. */
export function monthlyDayValue(salary: number, method: string, card: Pick<EmployeeCardData, "monthlyWorkDays">, year: number, month: number): number | null {
  if (method === "calendarDays") return salary / daysInMonth(year, month);
  if (method === "workingDays") { const d = positive(card.monthlyWorkDays); return d ? salary / d : null; }
  return null;
}

/** مبلغ خصم لوحدات (أيام/شيفتات) وفق أساس الراتب. نص = رسالة خطأ. */
function amountForUnits(basis: PayBasis, method: string, units: Unit[], salary: number, card: EmployeeCardData, year: number, month: number): number | string {
  if (basis === "monthly") {
    const dayValue = monthlyDayValue(salary, method, card, year, month);
    if (dayValue === null) return "أيام العمل الشهرية غير صالحة في كارت الموظف.";
    return units.length * dayValue;
  }
  if (basis === "hourly") {
    const rate = positive(card.hourlyRate);
    if (rate === null) return "قيمة الساعة غير مسجّلة في كارت الموظف.";
    return units.reduce((a, u) => a + u.shifts.reduce((h, s) => h + s.hours, 0), 0) * rate;
  }
  let total = 0;
  for (const u of units) for (const s of u.shifts) {
    const v = shiftValueOf(card, s.systemName);
    if (v === null) return `قيمة الشيفت «${s.systemName.trim()}» غير مسجّلة في كارت الموظف.`;
    total += v;
  }
  return total;
}

/* ====================== الاحتساب ====================== */

/**
 * بنود كارت الموظف التي هي استحقاق ثابت بذاته (لا مصدر آخر لها) فتدخل الراتب افتراضياً متى كانت مفعّلة ومبلغها موجب،
 * ما لم تُستبعد صراحةً في الإعدادات. باقي البنود لها مصدر مخصص (الورديات = قيم الساعة، الحوافز/المكافآت = الحركات، الاوفرتايم = الحضور/الحركات)
 * فلا تدخل تلقائياً كي لا يحدث احتساب مزدوج.
 */
const STANDING_CARD_LINES = new Set<string>(["line.officialLeaveAllowance"]);
/** بنود كارت لها مصدر احتساب آخر: عدم دخولها من الكارت متوقع ولا يستدعي تنبيهاً. */
const DEDICATED_SOURCE_LINES = new Set<string>(["line.basicSalary", "line.shift1", "line.shift2", "line.shift3", "line.incentives", "line.bonuses", "line.overtime"]);

export function computeEmployeePayroll(input: PayrollInput, ctx: PayrollContext): EmployeePayroll {
  const { employee, card, month: md } = input;
  const { year, month, settings } = ctx;
  const issues: PayrollIssue[] = [];
  const notes: string[] = [];
  const lines: PayrollLine[] = [];
  const block = (message: string, category?: LineCategory) => issues.push({ level: "blocking", message, category });
  const review = (message: string, category?: LineCategory) => issues.push({ level: "review", message, category });

  const basis = payBasisOf(input.salarySystemName);
  const basisLabel = basis === "monthly" ? "شهري" : basis === "hourly" ? "بالساعة" : basis === "shift" ? "بالشيفت" : "—";
  const needsAttendance = card.attendAndLeave !== false;
  const monthKey = `${year}-${p2(month)}`;

  /* ---------- الراتب الأساسي ---------- */
  let base: number | null = null;
  if (basis === null) block("لا يوجد نظام مرتب مربوط بكارت الموظف.", "basic");
  const salary = positive(card.salaryAmount);
  if (salary === null) block("الراتب الأساسي غير مسجّل في كارت الموظف.", "basic");
  else base = salary;
  if (base !== null && basis !== null) {
    lines.push({ category: "basic", group: "earning", label: "الراتب الأساسي", amount: round2(base), detail: `نظام المرتب: ${basisLabel}`, refs: [] });
  }

  /* ---------- الإجازات والحضور ---------- */
  const leaveMap = leaveDayMap(input.leaves, year, month, ctx.leaveTypes);
  for (const [, v] of leaveMap) if (v.paid === null) { review(`نوع الإجازة «${v.type}» غير معروف: تعذّر تحديد كونها مدفوعة.`); break; }

  const days: PayrollDayRow[] = md.days.map((d) => {
    const lv = leaveMap.get(d.date);
    const ins = d.shifts.map((s) => s.actualIn).filter((x): x is string => !!x).sort();
    const outs = d.shifts.map((s) => s.actualOut).filter((x): x is string => !!x).sort();
    const scheduled = d.shifts.length > 0;
    const onLeave = !!lv && scheduled;
    let status: PayrollDayRow["status"] = d.status;
    let statusLabel = DAY_STATUS_LABEL[d.status];
    if (lv) {
      status = lv.paid === false ? "unpaidLeave" : "leave";
      statusLabel = lv.paid === false ? "إجازة بدون راتب" : "إجازة";
    }
    return {
      date: d.date, day: d.dayOfMonth, weekday: d.weekday, status, statusLabel,
      checkIn: hhmm(ins[0] ?? null), checkOut: hhmm(outs[outs.length - 1] ?? null),
      lateMinutes: d.lateMinutes, earlyMinutes: d.earlyMinutes, workedMinutes: d.workedMinutes, overtimeMinutes: d.overtimeMinutes,
      absent: d.status === "absent" && !onLeave && !lv, leaveType: lv?.type ?? "",
    };
  });

  const scheduledDays = md.days.filter((d) => d.shifts.length > 0);
  const leaveScheduled = scheduledDays.filter((d) => leaveMap.has(d.date));
  const unpaidScheduled = leaveScheduled.filter((d) => leaveMap.get(d.date)?.paid === false);
  const effective = scheduledDays.filter((d) => !leaveMap.has(d.date));
  const absentDays = effective.filter((d) => d.status === "absent");

  const attendance: AttendanceSummary = {
    workDays: md.stats.workingDays,
    presentDays: effective.filter((d) => d.status === "present" || d.status === "late").length,
    absentDays: absentDays.length,
    lateDays: effective.filter((d) => d.lateMinutes > 0).length,
    lateMinutes: effective.reduce((a, d) => a + d.lateMinutes, 0),
    earlyMinutes: effective.reduce((a, d) => a + d.earlyMinutes, 0),
    workedMinutes: effective.reduce((a, d) => a + (d.workedMinutes ?? 0), 0),
    overtimeMinutes: effective.reduce((a, d) => a + (d.overtimeMinutes ?? 0), 0),
    leaveDays: leaveScheduled.length,
    unpaidLeaveDays: unpaidScheduled.length,
    noDataDays: effective.filter((d) => d.status === "nodata").length,
    pendingDays: effective.filter((d) => d.status === "pending").length,
  };

  if (needsAttendance) {
    if (!input.hasSchedule) review("لا يوجد شيفت مسند للموظف: تعذّر تقييم الحضور.");
    else {
      if (attendance.noDataDays > 0) review(`لا توجد بيانات بصمة لـ ${attendance.noDataDays} يوم من الشهر (لا يُعتبر ذلك غياباً).`);
      if (attendance.pendingDays > 0) review(`${attendance.pendingDays} يوم لم يحن بعد: الشهر لم ينتهِ.`);
      const missing = effective.reduce((a, d) => a + d.shifts.filter((s) => s.missing).length, 0);
      if (missing > 0) review(`${missing} شيفت ببصمة حضور أو انصراف ناقصة.`);
    }
  }

  const deductions = {
    absence: { amount: 0, count: 0 }, unpaid: { amount: 0, count: 0 }, late: { amount: 0, count: 0 }, early: { amount: 0, count: 0 },
  };

  /* ---------- الغياب ---------- */
  if (needsAttendance && absentDays.length > 0 && basis) {
    const policy = settings.absenceLate.absence[basis];
    if (!isPolicyActive(policy)) {
      review(`يوجد غياب (${absentDays.length} يوم) ولم تُعتمد سياسة خصم الغياب لنظام الراتب ${basisLabel}.`, "absence");
    } else if (base !== null) {
      const units: Unit[] = basis === "monthly"
        ? absentDays.map((d) => ({ date: d.date, shifts: [] }))
        : absentDays.flatMap((d) => d.shifts.filter((s) => s.status === "absent").map((s) => ({ date: d.date, shifts: [{ systemName: s.systemName, hours: shiftHoursOf(s) }] })));
      const r = amountForUnits(basis, policy.method, units, base, card, year, month);
      if (typeof r === "string") review(`خصم الغياب: ${r}`, "absence");
      else {
        deductions.absence = { amount: r, count: basis === "monthly" ? absentDays.length : units.length };
      }
    }
  }

  /* ---------- الإجازة بدون راتب ---------- */
  if (unpaidScheduled.length > 0 && basis) {
    const policy = settings.absenceLate.unpaidLeave[basis];
    if (!isPolicyActive(policy)) {
      review(`توجد إجازة بدون راتب (${unpaidScheduled.length} يوم) ولم تُعتمد سياسة خصمها لنظام الراتب ${basisLabel}.`, "unpaidLeave");
    } else if (base !== null) {
      const units: Unit[] = unpaidScheduled.map((d) => ({
        date: d.date, shifts: basis === "monthly" ? [] : d.shifts.map((s) => ({ systemName: s.systemName, hours: shiftHoursOf(s) })),
      }));
      const r = amountForUnits(basis, policy.method, units, base, card, year, month);
      if (typeof r === "string") review(`خصم الإجازة بدون راتب: ${r}`, "unpaidLeave");
      else deductions.unpaid = { amount: r, count: unpaidScheduled.length };
    }
  } else if (leaveMap.size > 0 && needsAttendance && !input.hasSchedule) {
    const unpaid = [...leaveMap.values()].some((v) => v.paid === false);
    if (unpaid) review("توجد إجازة بدون راتب وتعذّر تحديد أيامها لعدم وجود شيفت مسند.", "unpaidLeave");
  }

  /* ---------- التأخير والانصراف المبكر ---------- */
  const lateDeduct = (kind: "late" | "earlyLeave") => {
    const item = settings.absenceLate[kind];
    const label = kind === "late" ? "التأخير" : "الانصراف المبكر";
    const cat: LineCategory = kind;
    const inst = effective.flatMap((d) => d.shifts.map((s) => ({ date: d.date, s, minutes: kind === "late" ? s.lateMinutes : s.earlyMinutes })))
      .filter((x) => x.minutes > 0).sort((a, b) => a.s.scheduledIn.localeCompare(b.s.scheduledIn));
    if (!needsAttendance || inst.length === 0) return;
    if (!item.enabled) { review(`يوجد ${label} (${inst.length} مرة) ولم تُفعَّل سياسة خصم ${label}.`, cat); return; }
    const system = item.source === "fixedSystem"
      ? ctx.lateSystems.find((s) => s.id === item.systemId)
      : ctx.lateSystems.find((s) => (card.lateSystemId ? s.id === card.lateSystemId : card.lateSystem !== "" && s.name === card.lateSystem));
    if (!system) { review(`خصم ${label}: لا يوجد نظام تأخير مربوط.`, cat); return; }
    let total = 0;
    let occurrence = 0;
    let applied = 0;
    for (const { s, minutes } of inst) {
      if (minutes - system.graceMinutes <= 0) continue; // ضمن السماح
      occurrence++;
      const calc = calcLate(system, minutes, occurrence);
      if (!calc) { review(`خصم ${label}: لا يوجد صف معاملات لمرة رقم ${occurrence} في نظام «${system.name}».`, cat); continue; }
      if (calc.units === 0) continue;
      if (calc.method === "shift") {
        const v = shiftValueOf(card, s.systemName);
        if (v === null) { review(`خصم ${label}: قيمة الشيفت «${s.systemName.trim()}» غير مسجّلة في الكارت.`, cat); continue; }
        total += calc.units * v;
      } else {
        const rate = hourRateOf(card, s.systemName);
        if (rate === null) { review(`خصم ${label}: قيمة الساعة غير مسجّلة في الكارت.`, cat); continue; }
        total += (calc.units * rate) / 60;
      }
      applied++;
    }
    deductions[kind === "late" ? "late" : "early"] = { amount: total, count: applied };
  };
  lateDeduct("late");
  lateDeduct("earlyLeave");

  /* ---------- الحركات المعتمدة ---------- */
  const counted = new Set(settings.allowances.countedStatuses);
  const seen = new Set<string>();
  // تصنيف الحركة المسجَّل وقت التسجيل هو المعتمد (تغيير نوع البند لاحقاً لا يُعيد تصنيف حركات سابقة).
  // الحركات القديمة بلا kind: من تعريف البند عبر itemId إن وُجد، ثم من قائمة الأنواع التاريخية بالاسم (قراءة فقط).
  const kindOf = (m: HrMovement): "addition" | "deduction" | undefined => m.kind
    ?? (m.itemId ? ((k) => (k === "deduction" ? "deduction" : k === "earning" ? "addition" : undefined))((ctx.payItems ?? []).find((d) => d.id === m.itemId)?.kind) : undefined)
    ?? ctx.movementTypes.find((t) => t.name === m.type)?.kind;
  // الحركة المرتبطة ببند معرَّف (itemId) تعريفُ البند نفسه هو سياستها؛ القديمة تبقى على بوابة «إدراج النوع» في إعدادات الرواتب كما كانت.
  const typeIncluded = (m: HrMovement, group: "allowances" | "deductions") => !!m.itemId || !!settings[group].types[m.type]?.include;
  /** عدد الحركات المعتمدة المحتسبة لكل بند، لتنبيه المراجع إن كان البند محسوباً أيضاً من تعريفه الثابت. */
  const itemMovementCount = new Map<string, number>();
  const bucket = new Map<string, { cat: LineCategory; group: LineGroup; label: string; amount: number; refs: string[] }>();
  const addTo = (cat: LineCategory, group: LineGroup, label: string, m: HrMovement, amount: number) => {
    const key = `${cat}|${label}`;
    const b = bucket.get(key) ?? { cat, group, label, amount: 0, refs: [] };
    b.amount += amount; b.refs.push(m.id);
    bucket.set(key, b);
    if (m.itemId) itemMovementCount.set(m.itemId, (itemMovementCount.get(m.itemId) ?? 0) + 1);
  };
  let overtimeFromMovements = 0;
  const overtimeRefs: string[] = [];
  const ot = settings.overtime;
  const otMovementsActive = ot.enabled && ot.source === "movements";

  const otFactor = (m: HrMovement): number | null => {
    const day = md.days.find((d) => d.date === m.eventDate.slice(0, 10));
    const scheduled = !!day && day.shifts.length > 0;
    if (input.hasSchedule && day && !scheduled && ot.restDay.enabled) { const f = parseFactor(ot.restDay.factor); return f > 0 ? f : null; }
    if (ot.normal.factorSource === "fixed") { const f = parseFactor(ot.normal.fixedFactor); return f > 0 ? f : null; }
    const exact = day?.shifts.find((s) => s.name.trim() === m.shift.trim());
    if (exact) return exact.overtimeFactor;
    const all = [...new Set((day?.shifts ?? []).map((s) => s.overtimeFactor))];
    return all.length === 1 ? all[0] : null;
  };

  for (const m of input.movements) {
    if (m.employeeId !== employee.id || m.eventDate.slice(0, 7) !== monthKey) continue;
    if (!counted.has(m.status)) continue;                     // الطلبات/المرفوضة/الملغاة لا تُحتسب
    const key = m.id || `${m.employeeId}|${m.type}|${m.eventDate}|${m.total}|${m.enteredAt}`;
    if (seen.has(key)) continue;                              // منع تكرار الحركة
    seen.add(key);
    const kind = kindOf(m);
    if (!kind) { review(`الحركة «${m.type}» بتاريخ ${m.eventDate}: تعذّر تحديد كونها خصماً أو إضافة.`); continue; }
    if (!Number.isFinite(m.total) || m.total <= 0) { if (m.total !== 0) review(`الحركة «${m.type}» بتاريخ ${m.eventDate}: مبلغ غير صالح.`); continue; }

    if (kind === "addition") {
      if (isBasicSalaryType(m.type)) { notes.push(`استُبعدت حركة «${m.type}» (${m.eventDate}) لأن الراتب الأساسي يُؤخذ من كارت الموظف فقط.`); continue; }
      if (isOvertimeType(m.type)) {
        if (!otMovementsActive) {
          if (!ot.enabled) review(`توجد حركة إضافي معتمدة («${m.type}» ${m.eventDate}) والإضافي غير مفعّل في إعدادات الرواتب.`, "overtime");
          else notes.push(`استُبعدت حركة «${m.type}» (${m.eventDate}) لأن مصدر الإضافي المعتمد هو الحضور والانصراف.`);
          continue;
        }
        const f = otFactor(m);
        if (f === null) { review(`إضافي «${m.eventDate}»: تعذّر تحديد معامل الإضافي.`, "overtime"); continue; }
        overtimeFromMovements += m.total * f; overtimeRefs.push(m.id);
        continue;
      }
      if (isIncentiveType(m.type)) {
        if (!typeIncluded(m, "allowances")) { review(`النوع «${m.type}» غير مُدرج في إعدادات الرواتب فلم تُحتسب حركته (${m.eventDate}).`, "incentive"); continue; }
        addTo("incentive", "earning", m.type, m, m.total);
        continue;
      }
      if (!typeIncluded(m, "allowances")) { review(`النوع «${m.type}» غير مُدرج في إعدادات الرواتب فلم تُحتسب حركته (${m.eventDate}).`, "allowance"); continue; }
      addTo("allowance", "earning", m.type, m, m.total);
      continue;
    }

    // خصم
    if (isLateType(m.type) || isEarlyType(m.type)) { notes.push(`استُبعدت حركة «${m.type}» (${m.eventDate}) لأن خصم التأخير يُحسب من سياسة التأخير.`); continue; }
    if (isUnpaidLeaveType(m.type)) { notes.push(`استُبعدت حركة «${m.type}» (${m.eventDate}) لأن خصم الإجازة بدون راتب يُحسب من سياسته.`); continue; }
    if (!typeIncluded(m, "deductions")) { review(`النوع «${m.type}» غير مُدرج في إعدادات الرواتب فلم تُحتسب حركته (${m.eventDate}).`, "movementDeduction"); continue; }
    addTo("movementDeduction", "deduction", m.type, m, m.total);
  }

  /* ---------- الإضافي من الحضور ---------- */
  let overtimeFromAttendance = 0;
  let overtimeUnits = 0;
  if (ot.enabled && ot.source === "attendance" && needsAttendance) {
    for (const d of effective) for (const s of d.shifts) {
      if (!s.overtimeEnabled || !s.overtimeMinutes) continue;
      const factor = ot.normal.factorSource === "fixed" ? parseFactor(ot.normal.fixedFactor) : s.overtimeFactor;
      const rate = hourRateOf(card, s.systemName);
      if (!(factor > 0)) { review("معامل الإضافي غير صالح.", "overtime"); continue; }
      if (rate === null) { review("الإضافي: قيمة الساعة غير مسجّلة في كارت الموظف.", "overtime"); continue; }
      overtimeFromAttendance += (s.overtimeMinutes / 60) * rate * factor;
      overtimeUnits += s.overtimeMinutes;
    }
    if (ot.restDay.enabled || ot.holiday.enabled) notes.push("إضافي أيام الراحة/العطلات غير مطبّق من الحضور: لا تتوفر بيانات بصمات تفصيلية لهذه الأيام.");
  }

  /* ---------- تجميع البنود ---------- */
  const push = (category: LineCategory, group: LineGroup, label: string, amount: number, detail: string, refs: string[] = []) =>
    lines.push({ category, group, label, amount: round2(amount), detail, refs });
  for (const b of bucket.values()) push(b.cat, b.group, b.label, b.amount, `${b.refs.length} حركة`, b.refs);
  // بنود كارت الموظف الأساسية: تبقى بسلوكها السابق (تدخل فقط إن اختارتها إعدادات الرواتب، ومفعّلة في الكارت ومبلغها موجب)،
  // ويُضاف إليها تعريف البند: بند أساسي عُطّل أو خرج الموظف من نطاقه لا يُحتسب. غياب التعريفات = لا قيد إضافي.
  const defs = ctx.payItems ?? [];
  /** الحركات تُحتسب مرة واحدة (منع تكرار المعرّف أعلاه)؛ وإن كان للبند نفسه سطر من تعريفه (ثابت/كارت) فيُنبَّه المراجع دون تغيير أي مبلغ. */
  const noteStanding = (id: string, name: string) => {
    const n = itemMovementCount.get(id) ?? 0;
    if (n > 0) notes.push(`البند «${name}» محتسب من تعريفه (ثابت/كارت الموظف) ومن ${n} حركة معتمدة؛ كل منهما يُحتسب مرة واحدة، راجع أنهما غير مقصود تكرارهما.`);
  };
  const who = { employeeId: employee.id, sectionId: card.sectionId, jobTitleId: card.jobTitleId, salarySystemId: card.salarySystemId };
  for (const o of CARD_LINE_OPTIONS) {
    // الاختيار الصريح في الإعدادات (true/false) هو الأعلى؛ وبغيابه يُطبَّق الافتراض الموثّق لكل بند (STANDING_CARD_LINES).
    const include = settings.allowances.cardLines[o.id]?.include ?? STANDING_CARD_LINES.has(o.id);
    if (!include) {
      const lx = card.lines.find((x) => x.id === o.id);
      const ax = lx && lx.checked ? parseAmount(lx.amount) : NaN;
      if (Number.isFinite(ax) && ax > 0 && !DEDICATED_SOURCE_LINES.has(o.id)) notes.push(`بند الكارت «${o.label}» (${round2(ax)}) لم يدخل الحساب لأنه غير مُدرج في إعدادات الرواتب.`);
      continue;
    }
    const def = defs.find((d) => d.id === o.id);
    if (def && !(def.active && itemAppliesTo(def, who))) continue;
    const l = card.lines.find((x) => x.id === o.id);
    const amount = l && l.checked ? parseAmount(l.amount) : NaN;
    if (Number.isFinite(amount) && amount > 0) {
      // نوع البند من تعريفه: الاستقطاع يذهب لإجمالي الاستقطاعات (لا افتراض أنه استحقاق).
      if (def?.kind === "deduction") {
        lines.push({
          category: "payItem", group: "deduction", label: o.label, amount: round2(amount), detail: "استقطاع — من بنود إضافية للراتب في كارت الموظف", refs: [],
          item: { id: def.id, code: def.code, name: def.name, kind: "deduction", calcMethod: def.calcMethod, value: def.value, scope: { mode: def.scope.mode, ids: [...def.scope.ids] }, amount: round2(amount) },
        });
      } else push("allowance", "earning", o.label, amount, "من بنود إضافية للراتب في كارت الموظف");
      noteStanding(o.id, o.label);
    }
  }

  /* ---------- البنود المعرَّفة (شاشة «بنود المرتبات»، غير الأساسية) ---------- */
  // النوع (استحقاق/استقطاع) من التعريف وحده. الضريبة والتأمينات خصائص محفوظة فقط ولا تدخل أي حساب هنا.
  const unavailableItems: UnavailableItem[] = [];
  const itemSeen = new Set<string>();
  for (const def of activeItemsFor(defs.filter((d) => !d.legacy), who)) {
    if (itemSeen.has(def.id)) continue; // منع تكرار البند نفسه
    itemSeen.add(def.id);
    const kind = def.kind;
    const group: LineGroup = kind === "deduction" ? "deduction" : "earning";
    const skip = (reason: string, asIssue: boolean) => {
      unavailableItems.push({ id: def.id, code: def.code, name: def.name, kind, reason });
      if (asIssue) review(`البند «${def.name}»: ${reason}`, "payItem");
    };
    const cardVal = card.itemValues?.[def.id];
    if (cardVal && cardVal.checked === false) continue; // استبعاد صريح لهذا الموظف من كارته
    let amount: number | null = null;
    let detail = "";
    if (def.calcMethod === "fixed") {
      const v = positive(def.value ?? "");
      if (v === null) { skip("المبلغ الثابت غير محدد في تعريف البند.", true); continue; }
      amount = v; detail = "مبلغ ثابت من تعريف البند";
    } else if (def.calcMethod === "fromEmployeeCard") {
      const raw = (cardVal?.amount ?? "").trim();
      if (raw === "") { skip("لم يُدخل مبلغ هذا البند في كارت الموظف.", false); continue; }
      const n = parseAmount(raw);
      if (!Number.isFinite(n) || n < 0) { skip("المبلغ المدخل في كارت الموظف غير صالح.", true); continue; }
      if (n === 0) continue; // صفر مُدخل صراحةً = لا مبلغ
      amount = n; detail = "مبلغ من كارت الموظف";
    } else {
      // نسبة من الراتب: التعريف لا يحمل «أساس حساب» معتمداً، فلا يُفترض أساس ولا يُحسب مبلغ.
      skip("نسبة من الراتب: أساس الحساب غير مُعدّ (تحتاج إعداداً).", true);
      continue;
    }
    lines.push({
      category: "payItem", group, label: def.name, amount: round2(amount),
      detail: `${kind === "deduction" ? "استقطاع" : "استحقاق"} — ${detail}`, refs: [],
      item: { id: def.id, code: def.code, name: def.name, kind, calcMethod: def.calcMethod, value: def.value, scope: { mode: def.scope.mode, ids: [...def.scope.ids] }, amount: round2(amount) },
    });
    noteStanding(def.id, def.name);
  }
  if (overtimeFromMovements > 0) push("overtime", "earning", "الإضافي", overtimeFromMovements, `${overtimeRefs.length} حركة معتمدة × معامل الإضافي`, overtimeRefs);
  if (overtimeFromAttendance > 0) push("overtime", "earning", "الإضافي", overtimeFromAttendance, `${Math.round(overtimeUnits)} دقيقة من الحضور × سعر الساعة × المعامل`);
  if (deductions.absence.amount > 0) push("absence", "deduction", "خصم الغياب", deductions.absence.amount,
    `${deductions.absence.count} ${basis === "monthly" ? "يوم" : "شيفت"}`);
  if (deductions.unpaid.amount > 0) push("unpaidLeave", "deduction", "خصم الإجازة بدون راتب", deductions.unpaid.amount, `${deductions.unpaid.count} يوم`);
  if (deductions.late.amount > 0) push("late", "deduction", "خصم التأخير", deductions.late.amount, `${deductions.late.count} مرة`);
  if (deductions.early.amount > 0) push("earlyLeave", "deduction", "خصم الانصراف المبكر", deductions.early.amount, `${deductions.early.count} مرة`);

  /* ---------- خصم الأذونات الإضافية ---------- */
  // القيمة المحفوظة في كل إذن (محسوبة وقت الإدخال وتُعاد عند أي تعديل/حذف). الجزء المجاني لا يُخصم، والمأمورية/الملغي خارج الحساب،
  // وكل إذن يُحتسب مرة واحدة (معرّفه). refs = معرّفات الأذونات الأصلية للتتبع.
  const permSeen = new Set<string>();
  let permAmount = 0, permHours = 0;
  const permRefs: string[] = [];
  for (const r of input.permissions ?? []) {
    if (r.employeeId !== employee.id || r.permissionDate.slice(0, 7) !== monthKey || !isPayrollPermission(r)) continue;
    if (permSeen.has(r.id)) continue;
    permSeen.add(r.id);
    if (!Number.isFinite(r.deduction) || r.deduction <= 0) continue;
    permAmount += r.deduction; permHours += storedExcessHours(r); permRefs.push(r.id);
  }
  if (permAmount > 0) push("permissionDeduction", "deduction", "خصم أذونات إضافية", permAmount, `${round2(permHours)} ساعة خارج الرصيد المجاني في ${permRefs.length} إذن`, permRefs);

  /* ---------- الإجماليات والحالة ---------- */
  const calculable = base !== null && basis !== null;
  const sum = (g: LineGroup) => round2(lines.filter((l) => l.group === g).reduce((a, l) => a + l.amount, 0));
  const totalEarnings = calculable ? sum("earning") : null;
  const totalDeductions = calculable ? sum("deduction") : null;
  const net = totalEarnings !== null && totalDeductions !== null ? round2(totalEarnings - totalDeductions) : null;
  if (net !== null && net < 0) block("صافي الراتب سالب: الاستقطاعات أكبر من المستحقات.");

  const status: CalcStatus = issues.some((i) => i.level === "blocking") ? "ineligible" : issues.length > 0 ? "review" : "eligible";
  const notConfigured = (Object.keys(NOT_CONFIGURED_LABELS) as (keyof typeof NOT_CONFIGURED_LABELS)[])
    .filter((k) => !settings.deductions[k].configured).map((k) => NOT_CONFIGURED_LABELS[k]);

  return {
    employeeId: employee.id, zkCode: employee.zkCode, name: employee.name,
    department: card.section || card.parentDept || "", jobTitle: card.jobTitle, nationalId: card.nationalId,
    basis, basisLabel, baseSalary: base !== null ? round2(base) : null,
    lines, totalEarnings, totalDeductions, net, status, issues, notConfigured, notes, attendance, days, unavailableItems,
  };
}

/* ====================== ملخص المسير ====================== */

export interface PayrollTotals {
  employees: number;
  /** عدد من أمكن حساب صافيهم (الإجماليات تخصهم فقط). */
  calculated: number;
  eligible: number;
  review: number;
  ineligible: number;
  earnings: number;
  deductions: number;
  net: number;
  base: number;
}

export function summarizePayroll(list: EmployeePayroll[]): PayrollTotals {
  const t: PayrollTotals = { employees: list.length, calculated: 0, eligible: 0, review: 0, ineligible: 0, earnings: 0, deductions: 0, net: 0, base: 0 };
  for (const e of list) {
    t[e.status]++;
    if (e.net === null || e.totalEarnings === null || e.totalDeductions === null) continue;
    t.calculated++;
    t.earnings += e.totalEarnings; t.deductions += e.totalDeductions; t.net += e.net; t.base += e.baseSalary ?? 0;
  }
  t.earnings = round2(t.earnings); t.deductions = round2(t.deductions); t.net = round2(t.net); t.base = round2(t.base);
  return t;
}

/** هل يمكن اعتماد المسير؟ (كل الموظفين مؤهلون وصافيهم محسوب). يعيد أسباب المنع. */
export function approvalBlockers(list: EmployeePayroll[]): string[] {
  const out: string[] = [];
  if (list.length === 0) return ["لا يوجد موظفون في الرواتب."];
  const bad = list.filter((e) => e.status !== "eligible");
  if (bad.length) out.push(`${bad.length} موظف غير مؤهل أو يحتاج مراجعة من أصل ${list.length}.`);
  return out;
}

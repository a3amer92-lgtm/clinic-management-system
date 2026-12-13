import type { EmployeeCardData } from "../types/employeeCard";
import type { HrShiftSystem } from "../types";
import { dayInterval } from "./employeeSchedule";

/**
 * حسابات المرتب في كارت الموظف (مصدر واحد للمعادلات، دوال نقية لا تقرأ التخزين).
 *
 *   إجمالي ساعات الشهر = أيام العمل شهرياً × ساعات العمل اليومية
 *   مبلغ الساعة        = المرتب الأساسي ÷ إجمالي ساعات الشهر
 *   مبلغ الشيفت        = مبلغ الساعة × عدد ساعات الشيفت
 *
 * عدد ساعات الشيفت يُؤخذ من نظام الحضور المسجَّل بنفس اسم الشيفت؛
 * وإن لم يوجد نظام بهذا الاسم أو كانت مواعيده فارغة يُستخدم عدد ساعات العمل اليومية للموظف.
 * لا توجد أي قيم ثابتة هنا: كل المدخلات من كارت الموظف وأنظمة الحضور.
 */

/** تحويل نص حقل (أرقام عربية/لاتينية، فواصل آلاف) إلى رقم؛ NaN إن لم يكن رقماً. */
export const parseAmount = (s: string): number => {
  const t = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/[,٬\s]/g, "");
  const n = Number(t || NaN);
  return Number.isFinite(n) ? n : NaN;
};

export const fmtMoney = (n: number): string =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** إجمالي ساعات العمل الشهرية؛ null إن كانت الأيام أو الساعات غير صالحة. */
export function monthlyHours(days: number, dailyHours: number): number | null {
  return days > 0 && dailyHours > 0 ? days * dailyHours : null;
}

/** مبلغ الساعة من المرتب؛ null إن تعذّر الحساب. */
export function hourlyFromSalary(salary: number, days: number, dailyHours: number): number | null {
  const total = monthlyHours(days, dailyHours);
  return Number.isFinite(salary) && salary >= 0 && total !== null ? salary / total : null;
}

/** عدد ساعات الشيفت من نظام الحضور (الأكثر تكراراً بين أيامه؛ عند التساوي أقدم يوم). null إن لم تتوفر مواعيد. */
export function shiftHours(sys: HrShiftSystem | undefined): number | null {
  if (!sys) return null;
  const counts = new Map<number, number>();
  for (const d of [...sys.days].sort((a, b) => a.day - b.day)) {
    const iv = dayInterval(d);
    if (!iv) continue;
    const h = (iv.end - iv.start) / 60;
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [h, n] of counts) if (n > bestCount) { best = h; bestCount = n; }
  return best;
}

type CalcInput = Pick<EmployeeCardData,
  "salaryAmount" | "monthlyWorkDays" | "dailyWorkHours" | "shiftA" | "shiftB" | "shiftC" |
  "hourlyRate" | "shiftValueA" | "shiftValueB" | "shiftValueC" | "shiftRateA" | "shiftRateB" | "shiftRateC">;

/** الحقول التي يغيّرها الحساب التلقائي. */
export type CalcPatch = Partial<Pick<EmployeeCardData,
  "hourlyRate" | "shiftValueA" | "shiftValueB" | "shiftValueC" | "shiftRateA" | "shiftRateB" | "shiftRateC">>;

/** الحقول التي يؤدي تغييرها إلى إعادة الحساب. */
export const SALARY_CALC_TRIGGERS = ["salaryAmount", "monthlyWorkDays", "dailyWorkHours", "shiftA", "shiftB", "shiftC", "salarySystemId"] as const;

/**
 * يحسب مبلغ الساعة ومبلغ كل شيفت (وسعر ساعته) من المرتب الأساسي.
 * يُرجع null إذا كانت المدخلات غير صالحة (مرتب فارغ/غير رقمي أو أيام/ساعات غير صالحة) فلا تُلمس القيم الحالية.
 * شيفت بلا اسم لا تُحسب قيمته.
 */
export function computeSalaryFields(d: CalcInput, shiftSystems: HrShiftSystem[]): CalcPatch | null {
  const salary = parseAmount(d.salaryAmount);
  const days = parseAmount(d.monthlyWorkDays);
  const daily = parseAmount(d.dailyWorkHours);
  const rate = hourlyFromSalary(salary, days, daily);
  if (rate === null) return null;

  const patch: CalcPatch = { hourlyRate: fmtMoney(rate) };
  for (const code of ["A", "B", "C"] as const) {
    const name = d[`shift${code}`].trim();
    if (!name) continue;
    const hours = shiftHours(shiftSystems.find((s) => s.name === name)) ?? daily;
    patch[`shiftRate${code}`] = fmtMoney(rate);
    patch[`shiftValue${code}`] = fmtMoney(rate * hours);
  }
  return patch;
}

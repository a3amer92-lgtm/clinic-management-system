/**
 * ملخص الموظف المالي لمراجعة طلب السلفة (قراءة فقط — لا يكتب في أي مخزن).
 * الراتب والمستحقات والاستقطاعات تأتي من نفس محرك مسير الشهر الحالي (buildPayroll)،
 * والسلف السابقة والأقساط المتبقية من مخزن السلف. القيمة غير المتاحة تبقى null ولا تُعامل كصفر.
 */
import { buildPayroll, loadPayrollSources } from "./payrollData";
import { listAdvances, remainingOfAdvance, remainingOfInstallment, round2, type Advance } from "./advancesStore";

export interface EmployeeFinancialSummary {
  baseSalary: number | null;
  totalEarnings: number | null;
  currentDeductions: number | null;
  previousAdvancesCount: number;
  previousAdvancesTotal: number;
  /** مجموع ما تبقّى من السلف السابقة. */
  remainingBalance: number;
  /** عدد الأقساط غير المسددة بالكامل. */
  remainingInstallments: number;
  /** سبب عدم توفر بيانات الراتب إن وُجد. */
  payrollNote: string;
}

/** حساب السلف (دالة نقية). تُستثنى سلفة الطلب نفسه إن وُجدت. */
export function advancesSummary(list: Advance[], employeeId: string, exceptRequestId?: string) {
  const mine = list.filter((a) => a.employeeId === employeeId && (!exceptRequestId || a.requestId !== exceptRequestId));
  return {
    count: mine.length,
    total: round2(mine.reduce((s, a) => s + a.amount, 0)),
    remaining: round2(mine.reduce((s, a) => s + Math.max(0, remainingOfAdvance(a)), 0)),
    installments: mine.reduce((s, a) => s + a.installments.filter((i) => remainingOfInstallment(a, i) > 0).length, 0),
  };
}

export function employeeFinancialSummary(employeeId: string, now: Date = new Date(), exceptRequestId?: string): EmployeeFinancialSummary {
  const adv = advancesSummary(listAdvances(), employeeId, exceptRequestId);
  const base: EmployeeFinancialSummary = {
    baseSalary: null, totalEarnings: null, currentDeductions: null, previousAdvancesCount: adv.count,
    previousAdvancesTotal: adv.total, remainingBalance: adv.remaining, remainingInstallments: adv.installments, payrollNote: "",
  };
  try {
    const res = buildPayroll(loadPayrollSources(), now.getFullYear(), now.getMonth() + 1, now);
    const row = res.employees.find((e) => e.employeeId === employeeId);
    if (!row) return { ...base, payrollNote: "الموظف غير مدرج في مسير الشهر الحالي (غير نشط أو بلا بطاقة)." };
    return { ...base, baseSalary: row.baseSalary, totalEarnings: row.totalEarnings, currentDeductions: row.totalDeductions };
  } catch {
    return { ...base, payrollNote: "تعذّر قراءة بيانات الراتب." };
  }
}

/**
 * مؤشرات «الحضور والإجازات» في كارت الموظف. كل رقم يأتي من نفس مصدر الشاشة الأصلية له (لا مخزن جديد ولا أرقام ثابتة):
 *  - رصيد الإجازات (يوم)  = آخر «رصيد بعد» في سجل إجازات الموظف (leavesStore)، وإن لم توجد سجلات فالرصيد الافتتاحي
 *                           لنظام الإجازات المربوط بكارته (leaveOpeningBalance)، وإلا 0.
 *  - رصيد الأذونات (ساعة) = المتبقي من رصيد الشهر الحالي (نظام الاستئذان بالكارت − ما استُهلك مجاناً)، من القيم المحفوظة في الأذونات.
 *  - ساعات التأخير        = دقائق التأخير في الشهر الحالي من سجلات الحضور والانصراف (نفس محرك المرتبات) ÷ 60.
 *  - أيام الغياب          = أيام الغياب في الشهر الحالي (من الحضور، دون الأيام المغطاة بإجازة أو بلا بصمات) كما يحتسبها محرك المرتبات.
 * الغائب/غير المتاح = 0. لا كتابة في أي مخزن.
 */
import { previousBalanceAfter } from "./leavesStore";
import { openingBalanceFor } from "./leaveOpeningBalance";
import { listPermissionRequests, type PermissionRequest } from "./permissionRequestsStore";
import { summarizeStoredMonth } from "./permissionCalc";
import { employeePermissionContext } from "./permissionLedger";
import { buildPayroll, loadPayrollSources, type PayrollSources } from "./payrollData";

export interface EmployeeKpis {
  leaveBalanceDays: number;
  permissionBalanceHours: number;
  lateHours: number;
  absentDays: number;
  /** الشهر الذي تخصه مؤشرات الأذونات والتأخير والغياب (YYYY-MM). */
  month: string;
}

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
export const EMPTY_KPIS = (now = new Date()): EmployeeKpis => ({ leaveBalanceDays: 0, permissionBalanceHours: 0, lateHours: 0, absentDays: 0, month: monthKey(now) });

/** الجزء الخالص: يُمرَّر له كل مدخل صراحةً (للاختبار). */
export function computeEmployeeKpis(i: {
  leaveBalance: number | null;
  permissionAllowance: number | null;
  permissions: readonly PermissionRequest[];
  employeeId: string;
  lateMinutes: number;
  absentDays: number;
  now?: Date;
}): EmployeeKpis {
  const now = i.now ?? new Date();
  const month = monthKey(now);
  const perm = summarizeStoredMonth(i.permissions, i.employeeId, month, i.permissionAllowance);
  return {
    leaveBalanceDays: r2(i.leaveBalance ?? 0),
    permissionBalanceHours: r2(perm.remaining),
    lateHours: r2(i.lateMinutes / 60),
    absentDays: Math.max(0, Math.round(i.absentDays)),
    month,
  };
}

/** قراءة مؤشرات موظف من المخازن الحالية. أي فشل في قراءة مصدر = صفر لذلك المؤشر لا كسر الكارت. */
export function loadEmployeeKpis(employeeId: string, now: Date = new Date()): EmployeeKpis {
  if (!employeeId) return EMPTY_KPIS(now);
  const safe = <T,>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };

  const leaveBalance = safe(() => previousBalanceAfter(employeeId) ?? openingBalanceFor(employeeId), null);
  const ctx = safe(() => employeePermissionContext(employeeId), { system: undefined, allowance: null, hourlyRate: null });
  const permissions = safe(() => listPermissionRequests(), [] as PermissionRequest[]);

  // الحضور: نفس محرك المرتبات لموظف واحد فقط (يستبعد غير النشط فيُعرض صفر).
  const att = safe(() => {
    const all: PayrollSources = loadPayrollSources();
    const src: PayrollSources = { ...all, employees: all.employees.filter((e) => e.id === employeeId) };
    const emp = buildPayroll(src, now.getFullYear(), now.getMonth() + 1, now).employees[0];
    return { lateMinutes: emp?.attendance.lateMinutes ?? 0, absentDays: emp?.attendance.absentDays ?? 0 };
  }, { lateMinutes: 0, absentDays: 0 });

  return computeEmployeeKpis({ leaveBalance, permissionAllowance: ctx.allowance, permissions, employeeId, ...att, now });
}

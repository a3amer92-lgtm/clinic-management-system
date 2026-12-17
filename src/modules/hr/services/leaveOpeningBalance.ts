import { loadCardData } from "./employeeCardStore";
import { listLeaveSystems } from "./leaveSystemsStore";

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * الرصيد الافتتاحي لموظف: «رصيد النظام» في نظام الإجازات المسجَّل له في كارت الموظف (حقل «نظام الإجازات»)،
 * بمطابقة الاسم مع الأنظمة المعرّفة في الإعدادات. يعيد null إن لم يوجد نظام مطابق أو لم يُحدَّد له رصيد،
 * وحينها يُدخل المستخدم الرصيد يدوياً في أول طلب للموظف.
 */
export function openingBalanceFor(employeeId: string): number | null {
  const name = norm(loadCardData(employeeId).leaveSystem);
  if (!name) return null;
  const sys = listLeaveSystems().find((s) => norm(s.name) === name);
  if (!sys) return null;
  const n = parseFloat(sys.annualDays);
  return Number.isFinite(n) ? n : null;
}

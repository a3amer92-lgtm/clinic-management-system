/**
 * المسيرات المعتمدة (Snapshots ثابتة) — مفتاح مستقل عن بيانات الموظفين: clinic.hr.payrollRuns.v1.
 *
 * مهم: التخزين محلي في هذا المتصفح فقط (لا Backend ولا مزامنة بين الأجهزة)، فالاعتماد هنا ليس اعتماداً مركزياً آمناً.
 * القواعد:
 *  - لا توجد دالة تعديل ولا حذف: المسير المعتمد يُضاف فقط.
 *  - لا يُعتمد شهران لنفس (سنة، شهر).
 *  - الاعتماد يتطلب أن يكون كل الموظفين مؤهلين (approvalBlockers).
 *  - اللقطة نسخة عميقة (JSON) من النتائج والإعدادات وقت الاعتماد، فلا تتأثر بتعديل كارت أو حركة لاحقاً.
 */
import { approvalBlockers, summarizePayroll, type EmployeePayroll, type PayrollTotals } from "./payrollCalc";
import type { PayrollSettings } from "./payrollSettingsStore";

export const PAYROLL_RUNS_KEY = "clinic.hr.payrollRuns.v1";
export const PAYROLL_RUN_VERSION = 1;

export interface PayrollRunSnapshot {
  version: number;
  id: string;
  year: number;
  month: number;
  status: "approved";
  approvedAt: string;
  /** null إن عُطّل تسجيل المعتمِد في الإعدادات. */
  approvedBy: string | null;
  currency: string;
  /** الإعدادات التي حُسب بها المسير وقت الاعتماد. */
  settings: PayrollSettings;
  totals: PayrollTotals;
  employees: EmployeePayroll[];
  /** تذكير ثابت داخل اللقطة بطبيعة الاعتماد المحلي. */
  note: string;
}

const LOCAL_NOTE = "اعتماد محلي في هذا المتصفح فقط؛ ليس اعتماداً مركزياً ولا يتزامن بين الأجهزة.";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** قراءة آمنة: تتجاهل العناصر التالفة بدل أن تكسر الشاشة. */
export function listPayrollRuns(): PayrollRunSnapshot[] {
  try {
    const p = JSON.parse(localStorage.getItem(PAYROLL_RUNS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    return (p as unknown[]).filter((r): r is PayrollRunSnapshot =>
      isObj(r) && typeof r.id === "string" && typeof r.year === "number" && typeof r.month === "number" && Array.isArray(r.employees))
      .sort((a, b) => b.year - a.year || b.month - a.month);
  } catch {
    return [];
  }
}

export function getApprovedRun(year: number, month: number): PayrollRunSnapshot | null {
  return listPayrollRuns().find((r) => r.year === year && r.month === month) ?? null;
}

export type ApproveResult = { ok: true; run: PayrollRunSnapshot } | { ok: false; error: string };

export function approvePayrollRun(args: {
  year: number; month: number; employees: EmployeePayroll[]; settings: PayrollSettings; approver: string | null; now?: Date;
}): ApproveResult {
  const { year, month, employees, settings } = args;
  if (getApprovedRun(year, month)) return { ok: false, error: "يوجد مسير معتمد لهذا الشهر بالفعل ولا يمكن تعديله." };
  const blockers = approvalBlockers(employees);
  if (blockers.length) return { ok: false, error: blockers.join(" ") };

  // نسخة عميقة منفصلة تماماً عن كائنات الشاشة.
  const snapshotEmployees = JSON.parse(JSON.stringify(employees)) as EmployeePayroll[];
  const snapshotSettings = JSON.parse(JSON.stringify(settings)) as PayrollSettings;
  const run: PayrollRunSnapshot = {
    version: PAYROLL_RUN_VERSION,
    id: `pr_${year}${String(month).padStart(2, "0")}_${Date.now().toString(36)}`,
    year, month, status: "approved",
    approvedAt: (args.now ?? new Date()).toISOString(),
    approvedBy: args.approver,
    currency: settings.general.currency,
    settings: snapshotSettings,
    totals: summarizePayroll(snapshotEmployees),
    employees: snapshotEmployees,
    note: LOCAL_NOTE,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(PAYROLL_RUNS_KEY) ?? "[]") as unknown;
    const existing = Array.isArray(raw) ? raw : [];
    localStorage.setItem(PAYROLL_RUNS_KEY, JSON.stringify([...existing, run]));
  } catch {
    return { ok: false, error: "تعذّر حفظ المسير المعتمد (مساحة التخزين غير كافية أو غير متاحة)." };
  }
  return { ok: true, run };
}

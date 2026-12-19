import { emptyProfile, type EmployeeProfile, type LeaveKind } from "../types/employeeProfile";

/**
 * مخزن البيانات الإضافية لكارت الموظف. يبدأ المفتاح بـ clinic. ليدخل في النسخ الاحتياطي.
 * مفصول عن مخزن الموظفين (clinic.hr.employees.v1) فلا يتأثر به أي كود حالي.
 */
const STORAGE_KEY = "clinic.hr.employeeProfiles.v1";

type ProfileMap = Record<string, Partial<EmployeeProfile>>;

function readAll(): ProfileMap {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as unknown;
    return p && typeof p === "object" && !Array.isArray(p) ? (p as ProfileMap) : {};
  } catch {
    return {};
  }
}

/** معرّفات الموظفين التي لها ملف إضافي محفوظ (قراءة فقط). */
export const listProfileOwnerIds = (): string[] => Object.keys(readAll());

/** يدمج المخزَّن مع القيم الافتراضية (حقول جديدة مستقبلاً لا تكسر السجلات القديمة). */
export function loadProfile(employeeId: string): EmployeeProfile {
  return { ...emptyProfile(), ...(readAll()[employeeId] ?? {}) };
}

export function loadAllProfiles(): Record<string, EmployeeProfile> {
  const out: Record<string, EmployeeProfile> = {};
  for (const [id, p] of Object.entries(readAll())) out[id] = { ...emptyProfile(), ...p };
  return out;
}

export function saveProfile(employeeId: string, profile: EmployeeProfile): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [employeeId]: profile }));
    return true;
  } catch {
    return false;
  }
}

// ---------- حسابات نقية ----------

export const grossSalary = (p: EmployeeProfile): number => p.baseSalary + p.allowances + p.incentives + p.bonuses;
export const netSalary = (p: EmployeeProfile): number => grossSalary(p) - p.fixedDeductions;

/** أيام الإجازة المستخدمة من نوع معيّن خلال سنة معيّنة. */
export function leaveUsed(p: EmployeeProfile, kind: LeaveKind, year: number): number {
  return p.leaves
    .filter((l) => l.kind === kind && l.from.startsWith(`${year}-`))
    .reduce((a, l) => a + (Number.isFinite(l.days) ? l.days : 0), 0);
}

export const penaltiesTotal = (p: EmployeeProfile): number => p.penalties.reduce((a, x) => a + (x.amount || 0), 0);

export function lastPenalty(p: EmployeeProfile) {
  return [...p.penalties].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export function lastLeave(p: EmployeeProfile) {
  return [...p.leaves].sort((a, b) => b.from.localeCompare(a.from))[0] ?? null;
}

/** عدد الأيام شاملاً الطرفين (0 لو التواريخ غير صالحة). */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00`), b = Date.parse(`${to}T00:00:00`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

export const newId = (prefix: string): string => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const money = (n: number): string =>
  `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م`;

/** yyyy-mm-dd → d-m-yyyy (نفس تنسيق التقارير). */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${Number(d)}-${Number(m)}-${y}` : iso || "—";
}

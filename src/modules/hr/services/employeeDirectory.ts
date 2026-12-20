import type { HrEmployee, HrShiftAssignment } from "../types";
import { listShifts } from "./shiftsStore";
import { hasCardData } from "./employeeCardStore";
import { migrateEmployee, validateAssignments } from "./employeeSchedule";

/**
 * دليل موظفي الموارد البشرية. يبدأ اسم المفتاح بـ clinic. ليدخل في النسخ الاحتياطي.
 * الربط بجهاز البصمة يتم فقط عبر «كود ZK» المسجَّل للموظف — لا يُفترض أنه يساوي أي رقم داخلي،
 * ولا يتم إنشاء موظفين تلقائياً.
 */
const STORAGE_KEY = "clinic.hr.employees.v1";

export function listEmployees(): HrEmployee[] {
  let list: HrEmployee[];
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    list = Array.isArray(p) ? (p as HrEmployee[]) : [];
  } catch {
    return [];
  }
  // ترحيل تلقائي لمرة واحدة: shiftId (شيفت واحد) → shiftAssignments (كل أيام نظامه).
  if (list.some((e) => e.shiftAssignments === undefined && e.shiftId)) {
    const systems = listShifts();
    const migrated = list.map((e) => migrateEmployee(e, systems));
    if (migrated.some((e, i) => e !== list[i])) {
      list = migrated;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* التخزين غير متاح */ }
    }
  }
  return list;
}

let idCache: { raw: string | null; ids: Set<string> } | null = null;
/** هل يوجد موظف بهذا المعرّف؟ (للعرض في الجداول: يُخزَّن الناتج ما دام نص التخزين لم يتغير، فلا يُقرأ الدليل لكل صف). */
export function hasEmployeeId(id: string): boolean {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch { /* التخزين غير متاح */ }
  if (!idCache || idCache.raw !== raw) idCache = { raw, ids: new Set(listEmployees().map((e) => e.id)) };
  return !!id && idCache.ids.has(id);
}

/** ترتيب أيام كل إسناد وإزالة التكرار. */
function normalizeAssignments(a: HrShiftAssignment[] | undefined): HrShiftAssignment[] {
  return (a ?? []).map((x) => ({ shiftId: x.shiftId, days: [...new Set(x.days)].sort((p, q) => p - q) }));
}

export function findEmployeeByZkCode(zkCode: string): HrEmployee | null {
  const code = zkCode.trim();
  return listEmployees().find((e) => e.zkCode === code) ?? null;
}

/**
 * معرّف جديد بنفس الصيغة القديمة (emp_<وقت>)، ولا يتطابق أبداً مع معرّف موجود: إضافتان في الميلي ثانية نفسها
 * كانتا تنتجان المعرّف نفسه فيشترك موظفان في كارت واحد. المعرّفات الحالية لا تُغيَّر.
 */
export function newEmployeeId(existing: readonly { id: string }[]): string {
  const base = `emp_${Date.now().toString(36)}`;
  const taken = new Set(existing.map((e) => e.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}

export type AddEmployeeResult = { ok: true; employee: HrEmployee } | { ok: false; error: string };

export function addEmployee(
  d: Pick<HrEmployee, "name" | "zkCode"> & Partial<Pick<HrEmployee, "shiftAssignments">> & Partial<Pick<HrEmployee, "classification" | "isDoctor">>,
): AddEmployeeResult {
  const name = d.name.trim();
  const zkCode = d.zkCode.trim();
  if (!name) return { ok: false, error: "أدخل اسم الموظف." };
  if (!zkCode) return { ok: false, error: "أدخل كود الموظف في جهاز البصمة." };
  const list = listEmployees();
  const dup = list.find((e) => e.zkCode === zkCode);
  if (dup) return { ok: false, error: `هذا الكود مسجل بالفعل للموظف «${dup.name}».` };
  const shiftAssignments = normalizeAssignments(d.shiftAssignments);
  const shiftError = validateAssignments(shiftAssignments, listShifts());
  if (shiftError) return { ok: false, error: shiftError };
  const employee: HrEmployee = {
    id: newEmployeeId(list),
    name, zkCode, shiftAssignments,
    classification: d.classification?.trim() || undefined,
    isDoctor: d.isDoctor ? true : undefined,
    createdAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...list, employee]));
  } catch {
    return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
  }
  return { ok: true, employee };
}

function save(list: HrEmployee[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

export type MutateResult = { ok: true } | { ok: false; error: string };

/** تعديل بيانات موظف (الاسم/الكود/الشيفتات/التصنيف/طبيب) مع منع تكرار كود ZK والتحقق من الشيفتات. */
export function updateEmployee(
  id: string, patch: Partial<Pick<HrEmployee, "name" | "zkCode" | "shiftAssignments" | "classification" | "isDoctor">>,
): MutateResult {
  const list = listEmployees();
  const cur = list.find((e) => e.id === id);
  if (!cur) return { ok: false, error: "الموظف غير موجود." };
  const next = { ...cur, ...patch };
  next.name = next.name.trim();
  next.zkCode = next.zkCode.trim();
  if (!next.name) return { ok: false, error: "أدخل اسم الموظف." };
  if (!next.zkCode) return { ok: false, error: "أدخل كود الموظف في جهاز البصمة." };
  if (patch.shiftAssignments !== undefined) {
    next.shiftAssignments = normalizeAssignments(patch.shiftAssignments);
    next.shiftId = undefined; // الحقل القديم لم يعد مستخدماً
    const shiftError = validateAssignments(next.shiftAssignments, listShifts());
    if (shiftError) return { ok: false, error: shiftError };
  }
  next.classification = next.classification?.trim() || undefined;
  next.isDoctor = next.isDoctor ? true : undefined;
  const dup = list.find((e) => e.id !== id && e.zkCode === next.zkCode);
  if (dup) return { ok: false, error: `هذا الكود مسجل بالفعل للموظف «${dup.name}».` };
  return save(list.map((e) => (e.id === id ? next : e))) ? { ok: true } : { ok: false, error: "تعذّر الحفظ." };
}

/**
 * تطبيق إسنادات شيفتات على عدة موظفين دفعة واحدة (للتوزيع الجماعي ونسخ الجدول).
 * كل الإسنادات تُتحقق أولاً (نفس قواعد updateEmployee) وتُكتب بعملية حفظ واحدة؛
 * فإذا فشل أي تحقق لا يُكتب شيء (لا حفظ جزئي). لا يلمس أي حقل آخر في الموظف.
 */
export function setEmployeesShiftAssignments(patches: { id: string; shiftAssignments: HrShiftAssignment[] }[]): MutateResult {
  const list = listEmployees();
  const systems = listShifts();
  const byId = new Map(patches.map((p) => [p.id, normalizeAssignments(p.shiftAssignments)]));
  for (const [id, next] of byId) {
    const emp = list.find((e) => e.id === id);
    if (!emp) return { ok: false, error: "أحد الموظفين المحددين لم يعد موجوداً." };
    const err = validateAssignments(next, systems);
    if (err) return { ok: false, error: `${emp.name}: ${err}` };
  }
  const merged = list.map((e) => (byId.has(e.id) ? { ...e, shiftAssignments: byId.get(e.id)!, shiftId: undefined } : e));
  return save(merged) ? { ok: true } : { ok: false, error: "تعذّر الحفظ." };
}

/**
 * حذف سجل موظف. ممنوع لأي موظف له كارت: الكارت لا يُمسح أبداً، وإيقاف الموظف يتم بإلغاء «فعال» في كارته فقط.
 * (يُسمح بحذف موظف بلا كارت، ومنه التراجع الداخلي إن فشل حفظ كارت موظف جديد.)
 */
export function deleteEmployee(id: string): MutateResult {
  if (hasCardData(id)) return { ok: false, error: "لا يمكن حذف موظف له كارت. لإيقافه ألغِ «فعال» من كارت الموظف." };
  return save(listEmployees().filter((e) => e.id !== id)) ? { ok: true } : { ok: false, error: "تعذّر الحذف." };
}

/** التصنيفات المستخدمة حالياً (بدون تكرار، مرتبة) — للاقتراحات والفلاتر. */
export function listClassifications(): string[] {
  const set = new Set<string>();
  for (const e of listEmployees()) if (e.classification?.trim()) set.add(e.classification.trim());
  return [...set].sort((a, b) => a.localeCompare(b, "ar"));
}

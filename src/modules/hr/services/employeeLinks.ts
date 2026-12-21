/**
 * العلاقة بين سجل الموظف (Employee Record) وكارته (Employee Card) — المرحلة الأولى (تأسيس البنية).
 *
 * - سجل الموظف: employeeDirectory (clinic.hr.employees.v1)، هويته الوحيدة `id`.
 * - كارت الموظف: employeeCardStore (clinic.hr.employeeCards.v1)، مفتاحه Employee ID حصراً (لا الاسم ولا كود البصمة).
 *   وبنية المخزن (كائن مفتاحه المعرّف) تضمن كارتاً واحداً كحد أقصى لكل موظف؛ هذا الملف يضيف الفحص قبل الإنشاء.
 * - لا مخزن جديد ولا نظام موازٍ: كل الكتابة تمر عبر الخدمات الحالية.
 * - موظف بلا كارت يبقى موظفاً كاملاً؛ لا يُنشأ له سجل ولا كارت تلقائياً بالقراءة أو الفحص.
 */
import type { HrEmployee } from "../types";
import type { EmployeeCardData } from "../types/employeeCard";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { hasCardData, listCardOwnerIds, loadCardData, readRawCards, saveCardData } from "./employeeCardStore";
import { addEmployee, deleteEmployee, listEmployees } from "./employeeDirectory";
import { listProfileOwnerIds } from "./employeeProfileStore";

export type CardResult = { ok: true } | { ok: false; error: string; code: "no-employee" | "exists" | "code-taken" | "storage" };

const findEmployee = (id: string): HrEmployee | undefined => (id ? listEmployees().find((e) => e.id === id) : undefined);

export const employeeExists = (employeeId: string): boolean => !!findEmployee(employeeId);

/** هل لهذا الموظف كارت؟ (الموظف غير الموجود لا كارت له). */
export const employeeHasCard = (employeeId: string): boolean => employeeExists(employeeId) && hasCardData(employeeId);

/** كارت الموظف المحفوظ، أو null إن لم يكن للموظف كارت (بخلاف loadCardData التي تعيد قيماً افتراضية). */
export const getEmployeeCard = (employeeId: string): EmployeeCardData | null => (employeeHasCard(employeeId) ? loadCardData(employeeId) : null);

/** الموظفون الموجودون في الدليل بلا كارت (يبقون موظفين كما هم). */
export const listEmployeesWithoutCard = (): HrEmployee[] => listEmployees().filter((e) => !hasCardData(e.id));

/** معرّف الموظف الذي يحمل كارته نفس «الكود» (الحقل code)، أو null. المقارنة بعد قص المسافات وبدون حساسية لحالة الأحرف. */
export function findCardByCode(code: string, exceptEmployeeId?: string): string | null {
  const c = code.trim().toLowerCase();
  if (!c) return null;
  const raw = readRawCards();
  return listCardOwnerIds().find((id) => id !== exceptEmployeeId && String((raw[id] as Record<string, unknown> | undefined)?.code ?? "").trim().toLowerCase() === c) ?? null;
}

/**
 * الكود التالي في التسلسل لكارت جديد: أكبر كود رقمي بين الكروت المحفوظة + 1 («1» إن لم يوجد).
 * الأكواد النصية (مثل A-1) لا تدخل في الحساب. قراءة فقط؛ التفرد يضمنه فحص findCardByCode عند الحفظ.
 */
export function nextCardCode(): string {
  const raw = readRawCards();
  let max = 0;
  for (const id of listCardOwnerIds()) {
    const code = String((raw[id] as Record<string, unknown> | undefined)?.code ?? "").trim();
    if (/^\d+$/.test(code)) max = Math.max(max, Number(code));
  }
  return String(max + 1);
}

const codeTakenError = (code: string): string => `الكود «${code.trim()}» مسجل بالفعل في كارت موظف آخر.`;

/**
 * إنشاء كارت لموظف موجود لا يملك كارتاً. يرفض: موظفاً غير موجود في الدليل، أو موظفاً له كارت (لا استبدال ولا كارت ثانٍ)،
 * أو «كود» مستخدماً في كارت موظف آخر. لا ينشئ سجل موظف أبداً.
 */
export function createEmployeeCard(employeeId: string, initial?: EmployeeCardData): CardResult {
  const emp = findEmployee(employeeId);
  if (!emp) return { ok: false, code: "no-employee", error: "الموظف غير موجود في سجل الموظفين." };
  if (hasCardData(employeeId)) return { ok: false, code: "exists", error: `للموظف «${emp.name}» كارت بالفعل.` };
  const card = initial ?? loadCardData(employeeId);
  if (findCardByCode(card.code, employeeId)) return { ok: false, code: "code-taken", error: codeTakenError(card.code) };
  return saveCardData(employeeId, card) ? { ok: true } : { ok: false, code: "storage", error: "تعذّر الحفظ." };
}

export type NewEmployeeResult =
  | { ok: true; employee: HrEmployee }
  | { ok: false; error: string; field: "name" | "zkCode" | "code" | "general" };

/**
 * مسار «موظف جديد»: سجل موظف جديد بمعرّف مستقل + كارت مرتبط بنفس المعرّف، كوحدة واحدة.
 * تُفحص كل الشروط قبل أي كتابة (الاسم، كود ZK غير مكرر، كود الكارت غير مكرر)، وإن فشل حفظ الكارت بعد إنشاء الموظف
 * يُتراجع عن الموظف فلا يبقى سجل بلا كارت بالخطأ.
 */
export function createEmployeeWithCard(
  emp: Parameters<typeof addEmployee>[0], card: EmployeeCardData,
): NewEmployeeResult {
  if (findCardByCode(card.code)) return { ok: false, field: "code", error: codeTakenError(card.code) };
  const r = addEmployee(emp);
  if (!r.ok) return { ok: false, field: r.error.includes("كود") ? "zkCode" : r.error.includes("اسم") ? "name" : "general", error: r.error };
  if (!saveCardData(r.employee.id, card)) {
    deleteEmployee(r.employee.id);
    return { ok: false, field: "general", error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
  }
  return { ok: true, employee: r.employee };
}

export interface CardPickerSearch {
  /** موظفون بلا كارت (المتاحون لإنشاء كارت لهم). */
  withoutCard: HrEmployee[];
  /** موظفون مطابقون للبحث لكن لهم كارت بالفعل (للتنبيه وفتح كارتهم؛ لا تظهر دون نص بحث). */
  withCard: HrEmployee[];
}

/** بحث نافذة اختيار الموظف: بالاسم (بعد تطبيع الحروف العربية) أو بكود الموظف (كود البصمة أو المعرّف). قراءة فقط. */
export function searchEmployeesForCard(query: string): CardPickerSearch {
  const q = normalizeArabic(query);
  const hit = (e: HrEmployee) => !q || normalizeArabic(e.name).includes(q) || e.zkCode.trim().toLowerCase().includes(q) || e.id.toLowerCase() === q;
  const all = listEmployees().filter(hit);
  return {
    withoutCard: all.filter((e) => !hasCardData(e.id)),
    withCard: q ? all.filter((e) => hasCardData(e.id)) : [],
  };
}

export interface CardSearchHit { employee: HrEmployee; cardCode: string; hasCard: boolean }

/**
 * بحث شاشة كارت الموظف (زر «بحث» في الهيدر): بالاسم (بعد تطبيع الحروف العربية) أو كود الموظف في جهاز البصمة (ZK)
 * أو كود الكارت (حقل «الكود»). التطابق التام للكود يأتي أولاً. بلا نص بحث يعيد كل الموظفين. قراءة فقط.
 */
export function searchEmployeeCards(query: string): CardSearchHit[] {
  const raw = readRawCards();
  const hits: CardSearchHit[] = listEmployees().map((employee) => {
    const hasCard = hasCardData(employee.id);
    const cardCode = hasCard ? String((raw[employee.id] as Record<string, unknown> | undefined)?.code ?? "").trim() : "";
    return { employee, cardCode, hasCard };
  });
  const q = normalizeArabic(query);
  if (!q) return hits;
  const zk = (h: CardSearchHit) => h.employee.zkCode.trim().toLowerCase();
  const code = (h: CardSearchHit) => h.cardCode.toLowerCase();
  const found = hits.filter((h) => normalizeArabic(h.employee.name).includes(q) || zk(h).includes(q) || code(h).includes(q));
  const exact = (h: CardSearchHit) => zk(h) === q || code(h) === q;
  return [...found.filter(exact), ...found.filter((h) => !exact(h))];
}

/**
 * حفظ كارت موظف موجود في الدليل (ينشئ كارته الأول إن لم يكن له كارت، ويحدّث الموجود دون إنشاء ثانٍ).
 * يرفض معرّفاً غير موجود في الدليل، فلا تتكوّن كروت يتيمة.
 */
export function saveEmployeeCard(employeeId: string, data: EmployeeCardData): CardResult {
  if (!employeeExists(employeeId)) return { ok: false, code: "no-employee", error: "الموظف غير موجود في سجل الموظفين." };
  return saveCardData(employeeId, data) ? { ok: true } : { ok: false, code: "storage", error: "تعذّر الحفظ." };
}

/* ---------- التدقيق (قراءة فقط، لا يغيّر ولا يدمج ولا يحذف شيئاً) ---------- */

export interface EmployeeLinksAudit {
  employees: number;
  withCard: number;
  withoutCard: { id: string; name: string }[];
  /** كروت مفتاحها لا يطابق أي موظف في الدليل (محفوظة كما هي). */
  orphanCards: string[];
  orphanProfiles: string[];
  /** معرّف موظف مكرر داخل الدليل نفسه (تلف بيانات). */
  duplicateIds: string[];
  /** كود بصمة مسجل لأكثر من موظف. */
  duplicateZkCodes: { zkCode: string; ids: string[] }[];
  /** موظفون مختلفو المعرّف بنفس الاسم المطبَّع: للمراجعة اليدوية فقط، لا دمج تلقائي. */
  similarNames: { name: string; ids: string[] }[];
  /** قيمة هوية (رقم قومي/تأميني/كود/كارت حضور/كود بصمة الكارت) مسجلة في كارتي موظفين مختلفين. */
  sharedCardIdentifiers: { field: string; value: string; ids: string[] }[];
}

const IDENTIFIER_FIELDS = ["nationalId", "insuranceNumber", "code", "attendanceCard", "fingerCode"] as const;

const groups = (pairs: [string, string][]): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const [k, id] of pairs) if (k) m.set(k, [...(m.get(k) ?? []), id]);
  return m;
};
const many = (m: Map<string, string[]>) => [...m.entries()].map(([k, ids]) => ({ k, ids: [...new Set(ids)] })).filter((x) => x.ids.length > 1);

export function auditEmployeeLinks(): EmployeeLinksAudit {
  const employees = listEmployees();
  const ids = new Set(employees.map((e) => e.id));
  const cardIds = listCardOwnerIds();
  const idCount = new Map<string, number>();
  for (const e of employees) idCount.set(e.id, (idCount.get(e.id) ?? 0) + 1);
  const raw = readRawCards();
  const shared = IDENTIFIER_FIELDS.flatMap((field) =>
    many(groups(cardIds.filter((id) => ids.has(id)).map((id): [string, string] => [String((raw[id] as Record<string, unknown> | undefined)?.[field] ?? "").trim(), id])))
      .map((g) => ({ field, value: g.k, ids: g.ids })));
  return {
    employees: employees.length,
    withCard: employees.filter((e) => hasCardData(e.id)).length,
    withoutCard: listEmployeesWithoutCard().map((e) => ({ id: e.id, name: e.name })),
    orphanCards: cardIds.filter((id) => !ids.has(id)),
    orphanProfiles: listProfileOwnerIds().filter((id) => !ids.has(id)),
    duplicateIds: [...idCount.entries()].filter(([, n]) => n > 1).map(([id]) => id),
    duplicateZkCodes: many(groups(employees.map((e): [string, string] => [e.zkCode.trim(), e.id]))).map((g) => ({ zkCode: g.k, ids: g.ids })),
    similarNames: many(groups(employees.map((e): [string, string] => [normalizeArabic(e.name).replace(/\s+/g, " ").trim(), e.id]))).map((g) => ({ name: g.k, ids: g.ids })),
    sharedCardIdentifiers: shared,
  };
}

/**
 * تعريفات بنود المرتبات (الإعدادات ← الموارد البشرية ← بنود المرتبات).
 *
 * المرحلة الثانية (أ): تعريفات فقط. لا يقرأ هذا الملف كارت الموظف لغرض الاحتساب، ولا يربط البنود بمسير الرواتب،
 * ولا ينفّذ أي معادلة مالية (ضرائب/تأمينات/نسب). payrollCalc لا يعرف هذا الملف.
 *
 * لماذا مفتاح مستقل بجوار مخزن إعدادات الرواتب وليس داخله؟
 *  - إعدادات الرواتب تُحفظ كلها دفعة واحدة بزر «حفظ» (مسودة + تحقق)، أما التعريفات فتُحفظ فور كل إجراء (إضافة/تعديل/تعطيل/مسح).
 *    ولو وُضعت داخلها لكان حفظ الإعدادات يكتب فوق التعريفات (normalizePayrollSettings يحذف أي حقل غير معروف).
 *  - لا يوجد في أي مخزن حالي تعريفات للبنود، فلا ازدواج.
 *  - المفتاح يبدأ بـ clinic. فيدخل تلقائياً في النسخ الاحتياطي والاستعادة.
 *
 * الترحيل (البنود القديمة):
 *  - البنود الـ 11 المعروفة في كارت الموظف (CARD_LINE_OPTIONS) تُعرَّف كبنود «أساسية» (legacy) تحتفظ بمعرّفها القديم نفسه
 *    (مثل line.basicSalary) ليكون هو معرّفها الداخلي، فلا يتكرر تعريف أي بند قديم.
 *  - القيم غير المعروفة لا تتحول إلى صفر: نسب التأمينات للبنود القديمة تبقى null وتظهر «-».
 *  - المبالغ المسجلة في كروت الموظفين لا تُلمس إطلاقاً (هذا الملف لا يكتب في مفتاح الكروت).
 *  - القراءة (loadPayrollItems) لا تكتب شيئاً. أول إجراء حفظ يكتب النسخة الكاملة مع علامة migrated=true،
 *    وبعدها لا يُعاد الترحيل: البنود القديمة تُكمَّل فقط إن غاب أحدها من القائمة (مثلاً إضافة بند جديد للكارت في كود لاحق).
 */
import { CARD_LINE_OPTIONS } from "./employeeCardStore.ts";
import { PAYROLL_RUNS_KEY } from "./payrollRunsStore.ts";
import { loadPayrollSettings, parseFactor } from "./payrollSettingsStore.ts";

export const PAYROLL_ITEMS_KEY = "clinic.hr.payrollItems.v1";
export const PAYROLL_ITEMS_VERSION = 1;
/** أول كود تسلسلي. الأكواد لا تُعاد بعد الحذف (nextCode يُحفظ ولا ينقص). */
export const FIRST_ITEM_CODE = 101;

/**
 * مفتاح تخزين كروت الموظفين (نسخة من الثابت الخاص في employeeCardStore.ts). يُقرأ هنا للفحص فقط لمعرفة
 * هل البند مستخدم في كارت موظف؛ لم يُعدَّل ملف الكارت في هذه المرحلة، ويفحصه الاختبار صراحةً.
 */
export const EMPLOYEE_CARDS_KEY = "clinic.hr.employeeCards.v1";

/* ---------- الأنواع والثوابت ---------- */

export const ITEM_KINDS = [{ id: "earning", label: "استحقاق" }, { id: "deduction", label: "استقطاع" }] as const;
export type PayrollItemKind = (typeof ITEM_KINDS)[number]["id"];
export const KIND_LABEL: Record<PayrollItemKind, string> = { earning: "استحقاق", deduction: "استقطاع" };

export const ITEM_CALC_METHODS = [
  { id: "fixed", label: "مبلغ ثابت" },
  { id: "percentOfSalary", label: "نسبة من الراتب" },
  { id: "fromEmployeeCard", label: "مبلغ من كارت الموظف" },
] as const;
export type PayrollItemCalcMethod = (typeof ITEM_CALC_METHODS)[number]["id"];
export const CALC_METHOD_LABEL: Record<PayrollItemCalcMethod, string> = {
  fixed: "مبلغ ثابت", percentOfSalary: "نسبة من الراتب", fromEmployeeCard: "مبلغ من كارت الموظف",
};

export const SCOPE_MODES = [
  { id: "all", label: "جميع الموظفين" },
  { id: "salarySystems", label: "حسب نظام المرتب" },
  { id: "employees", label: "موظفون محددون" },
  { id: "departments", label: "حسب القسم" },
  { id: "jobTitles", label: "حسب المسمى الوظيفي" },
] as const;
export type PayrollItemScopeMode = (typeof SCOPE_MODES)[number]["id"];

export interface PayrollItemScope { mode: PayrollItemScopeMode; ids: string[] }

export interface PayrollItemDef {
  /** معرّف داخلي ثابت لا يتغير. للبنود القديمة هو معرّف كارت الموظف نفسه (line.*). */
  id: string;
  /** كود تسلسلي فريد، يولَّد تلقائياً ولا يُعدَّل. */
  code: number;
  name: string;
  kind: PayrollItemKind;
  active: boolean;
  calcMethod: PayrollItemCalcMethod;
  /** المبلغ (fixed) أو النسبة (percentOfSalary) نصاً كما كُتب (بأرقام لاتينية). null = لا قيمة (fromEmployeeCard) أو غير معروفة. */
  value: string | null;
  /** خاضع لضريبة كسب العمل — خاصية محفوظة فقط، لا حساب ضريبي. */
  taxable: boolean;
  variableSalary: boolean;
  /** خصم وإضافة. */
  addAndDeduct: boolean;
  /** نسبة تأمينات الموظف / المستشفى (%) — خاصية محفوظة فقط. null = غير محددة. */
  employeeInsurancePct: string | null;
  hospitalInsurancePct: string | null;
  scope: PayrollItemScope;
  /** بند أساسي مرحَّل من كارت الموظف: الاسم والنوع وطريقة الاحتساب مقفلة. */
  legacy: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollItemsData {
  version: number;
  /** true بعد أول حفظ (أي بعد تثبيت الترحيل). */
  migrated: boolean;
  nextCode: number;
  items: PayrollItemDef[];
}

/** مدخلات نموذج الإضافة والتعديل (نصوص كما تُكتب). */
export interface PayrollItemInput {
  name: string;
  kind: PayrollItemKind;
  active: boolean;
  calcMethod: PayrollItemCalcMethod;
  value: string;
  taxable: boolean;
  variableSalary: boolean;
  addAndDeduct: boolean;
  employeeInsurancePct: string;
  hospitalInsurancePct: string;
  scope: PayrollItemScope;
}

export type PayrollItemErrors = Partial<Record<"name" | "kind" | "calcMethod" | "value" | "employeeInsurancePct" | "hospitalInsurancePct" | "scope", string>>;

/* ---------- أدوات ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);

export const cleanItemName = (s: string) => s.replace(/\s+/g, " ").trim();

/** تطبيع الاسم لفحص التكرار فقط (أرقام عربية، تشكيل، همزات، ياء/ألف مقصورة، تاء مربوطة). */
const normName = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\s+/g, " ").toLowerCase().trim();

export const newPayrollItemId = () => `pi_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** نص رقمي مكتوب (عربي/لاتيني) → نص لاتيني نظيف، أو null إن لم يكن رقماً صالحاً. */
function canonNumber(text: string): string | null {
  const n = parseFactor(text);
  return Number.isFinite(n) ? String(n) : null;
}

const MAX_AMOUNT = 1_000_000_000;

const cleanScope = (v: unknown): PayrollItemScope => {
  const o = isObj(v) ? v : {};
  const mode = oneOf<PayrollItemScopeMode>(o.mode, SCOPE_MODES.map((m) => m.id), "all");
  if (mode === "all") return { mode, ids: [] };
  const ids = Array.isArray(o.ids) ? [...new Set(o.ids.filter((x): x is string => typeof x === "string" && x !== ""))] : [];
  return { mode, ids };
};

/* ---------- الترحيل: البنود القديمة ---------- */

function legacyItem(opt: { id: string; label: string }, code: number, now: string): PayrollItemDef {
  return {
    id: opt.id, code, name: opt.label, kind: "earning", active: true,
    calcMethod: "fromEmployeeCard", value: null,
    taxable: false, variableSalary: opt.id === "line.variableSalary", addAndDeduct: false,
    employeeInsurancePct: null, hospitalInsurancePct: null,
    scope: { mode: "all", ids: [] }, legacy: true, createdAt: now, updatedAt: now,
  };
}

/**
 * دمج القائمة مع البنود القديمة: كل معرّف قديم يظهر مرة واحدة بالضبط (يُحذف أي تكرار)،
 * وما غاب منها يُضاف بكود جديد. لا تُمس بنود المستخدم.
 */
function withLegacy(items: PayrollItemDef[], nextCode: number, now: string): { items: PayrollItemDef[]; nextCode: number } {
  const seen = new Set<string>();
  const out: PayrollItemDef[] = [];
  for (const it of items) {
    if (seen.has(it.id)) continue; // معرّف مكرر (تالف): الأول يبقى
    seen.add(it.id);
    out.push(it);
  }
  let next = nextCode;
  for (const opt of CARD_LINE_OPTIONS) {
    if (seen.has(opt.id)) continue;
    out.push(legacyItem(opt, next++, now));
  }
  return { items: out, nextCode: next };
}

/* ---------- التطبيع والقراءة ---------- */

function normalizeItem(raw: unknown): PayrollItemDef | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  if (!id) return null;
  const legacyOpt = CARD_LINE_OPTIONS.find((o) => o.id === id);
  const code = typeof raw.code === "number" && Number.isInteger(raw.code) && raw.code > 0 ? raw.code : 0;
  if (!code) return null;
  const legacy = !!legacyOpt;
  // البند الأساسي: الاسم وطريقة الاحتساب من تعريف الكارت دائماً؛ النوع قابل للتغيير.
  const name = legacy ? legacyOpt.label : cleanItemName(str(raw.name));
  if (!name) return null;
  // النوع قابل للتغيير لكل بند (بما فيها الأساسية)؛ الافتراضي استحقاق عند غياب القيمة المحفوظة فقط.
  const kind = oneOf<PayrollItemKind>(raw.kind, ITEM_KINDS.map((k) => k.id), "earning");
  const calcMethod = legacy ? "fromEmployeeCard" : oneOf<PayrollItemCalcMethod>(raw.calcMethod, ITEM_CALC_METHODS.map((m) => m.id), "fromEmployeeCard");
  const numOrNull = (v: unknown): string | null => (typeof v === "string" || typeof v === "number" ? canonNumber(String(v)) : null);
  const value = calcMethod === "fromEmployeeCard" ? null : numOrNull(raw.value);
  return {
    id, code, name, kind, active: bool(raw.active, true), calcMethod, value,
    taxable: bool(raw.taxable, false), variableSalary: bool(raw.variableSalary, false), addAndDeduct: bool(raw.addAndDeduct, false),
    employeeInsurancePct: numOrNull(raw.employeeInsurancePct), hospitalInsurancePct: numOrNull(raw.hospitalInsurancePct),
    scope: cleanScope(raw.scope), legacy,
    createdAt: str(raw.createdAt), updatedAt: str(raw.updatedAt),
  };
}

/** أي قيمة محفوظة → بنية سليمة: عناصر تالفة تُتجاهل، أكواد مكررة تُصلَح، والبنود القديمة مكتملة بلا تكرار. */
export function normalizePayrollItems(raw: unknown, now: string = new Date().toISOString()): PayrollItemsData {
  const rawItems = isObj(raw) && Array.isArray(raw.items) ? raw.items : [];
  const parsed: PayrollItemDef[] = [];
  for (const r of rawItems) { const it = normalizeItem(r); if (it) parsed.push(it); }
  // الأكواد فريدة: عند التكرار يُعاد ترقيم اللاحق بكود جديد (الأول يحتفظ بكوده).
  const usedCodes = new Set<string>();
  let maxCode = FIRST_ITEM_CODE - 1;
  for (const it of parsed) maxCode = Math.max(maxCode, it.code);
  const storedNext = isObj(raw) && typeof raw.nextCode === "number" && Number.isInteger(raw.nextCode) ? raw.nextCode : 0;
  let next = Math.max(storedNext, maxCode + 1, FIRST_ITEM_CODE);
  const items = parsed.map((it) => {
    const k = String(it.code);
    if (!usedCodes.has(k)) { usedCodes.add(k); return it; }
    const fixed = { ...it, code: next++ };
    usedCodes.add(String(fixed.code));
    return fixed;
  });
  const merged = withLegacy(items, next, now);
  return {
    version: PAYROLL_ITEMS_VERSION,
    migrated: isObj(raw) && raw.migrated === true,
    nextCode: merged.nextCode,
    items: merged.items.sort((a, b) => a.code - b.code),
  };
}

/** قراءة آمنة: لا تكتب في التخزين. غياب المفتاح أو تلفه → البنود القديمة فقط (غير مثبّتة بعد). */
export function loadPayrollItems(): PayrollItemsData {
  try {
    const raw = localStorage.getItem(PAYROLL_ITEMS_KEY);
    if (raw === null) return normalizePayrollItems(null);
    return normalizePayrollItems(JSON.parse(raw));
  } catch {
    return normalizePayrollItems(null);
  }
}

export const listPayrollItems = (): PayrollItemDef[] => loadPayrollItems().items;

function persist(data: PayrollItemsData): boolean {
  try {
    localStorage.setItem(PAYROLL_ITEMS_KEY, JSON.stringify({ ...data, version: PAYROLL_ITEMS_VERSION, migrated: true }));
    return true;
  } catch {
    return false;
  }
}

/* ---------- التحقق ---------- */

export function emptyPayrollItemInput(): PayrollItemInput {
  return {
    name: "", kind: "earning", active: true, calcMethod: "fixed", value: "",
    taxable: false, variableSalary: false, addAndDeduct: false,
    employeeInsurancePct: "", hospitalInsurancePct: "", scope: { mode: "all", ids: [] },
  };
}

/** مدخلات النموذج من بند موجود. */
export function inputFromItem(it: PayrollItemDef): PayrollItemInput {
  return {
    name: it.name, kind: it.kind, active: it.active, calcMethod: it.calcMethod, value: it.value ?? "",
    taxable: it.taxable, variableSalary: it.variableSalary, addAndDeduct: it.addAndDeduct,
    employeeInsurancePct: it.employeeInsurancePct ?? "", hospitalInsurancePct: it.hospitalInsurancePct ?? "",
    scope: { mode: it.scope.mode, ids: [...it.scope.ids] },
  };
}

const SCOPE_EMPTY_MESSAGE: Record<Exclude<PayrollItemScopeMode, "all">, string> = {
  salarySystems: "اختر نظام مرتب واحداً على الأقل.",
  employees: "اختر موظفاً واحداً على الأقل.",
  departments: "اختر قسماً واحداً على الأقل.",
  jobTitles: "اختر مسمى وظيفياً واحداً على الأقل.",
};

function pctError(text: string): string | undefined {
  if (!text.trim()) return undefined; // اختياري: غير محدد
  const n = parseFactor(text);
  if (!Number.isFinite(n)) return "أدخل نسبة رقمية صحيحة.";
  if (n < 0 || n > 100) return "النسبة من 0 إلى 100.";
  return undefined;
}

/**
 * التحقق من مدخلات البند. editingId = البند الجاري تعديله (يُستثنى من فحص التكرار).
 * للبند الأساسي (legacy) لا تُفحص حقول الاسم/النوع/الطريقة لأنها مقفلة.
 */
export function validatePayrollItemInput(items: PayrollItemDef[], input: PayrollItemInput, editingId?: string): PayrollItemErrors {
  const e: PayrollItemErrors = {};
  const editing = editingId ? items.find((i) => i.id === editingId) : undefined;
  if (editing?.legacy) {
    // الاسم وطريقة الاحتساب مقفلان (تُتجاهل قيمهما في التنفيذ)؛ النوع قابل للتعديل ويُتحقق منه.
    if (!ITEM_KINDS.some((k) => k.id === input.kind)) e.kind = "اختر نوع البند.";
  } else {
    const name = cleanItemName(input.name);
    if (!name) e.name = "اسم البند مطلوب.";
    else if (items.some((i) => i.id !== editingId && i.kind === input.kind && normName(i.name) === normName(name))) {
      e.name = "يوجد بند بنفس الاسم والنوع.";
    }
    if (!ITEM_KINDS.some((k) => k.id === input.kind)) e.kind = "اختر نوع البند.";
    if (!ITEM_CALC_METHODS.some((m) => m.id === input.calcMethod)) e.calcMethod = "اختر طريقة الاحتساب.";
    else if (input.calcMethod === "fixed" || input.calcMethod === "percentOfSalary") {
      const label = input.calcMethod === "fixed" ? "المبلغ" : "النسبة";
      if (!input.value.trim()) e.value = `${label} مطلوب.`;
      else {
        const n = parseFactor(input.value);
        if (!Number.isFinite(n)) e.value = `أدخل ${label} رقمياً صحيحاً.`;
        else if (n < 0) e.value = `${label} لا يكون سالباً.`;
        else if (input.calcMethod === "percentOfSalary" && n > 100) e.value = "النسبة من 0 إلى 100.";
        else if (input.calcMethod === "fixed" && n > MAX_AMOUNT) e.value = "المبلغ كبير جداً.";
      }
    }
  }
  const pe = pctError(input.employeeInsurancePct);
  if (pe) e.employeeInsurancePct = pe;
  const ph = pctError(input.hospitalInsurancePct);
  if (ph) e.hospitalInsurancePct = ph;
  const scope = cleanScope(input.scope);
  if (scope.mode !== "all" && scope.ids.length === 0) e.scope = SCOPE_EMPTY_MESSAGE[scope.mode];
  return e;
}

/* ---------- الإضافة والتعديل والتعطيل ---------- */

export type ItemResult =
  | { ok: true; item: PayrollItemDef }
  | { ok: false; errors: PayrollItemErrors; storage?: boolean; notFound?: boolean };

function itemFromInput(input: PayrollItemInput, base: Pick<PayrollItemDef, "id" | "code" | "legacy" | "createdAt">, now: string, prev?: PayrollItemDef): PayrollItemDef {
  const calcMethod = base.legacy ? "fromEmployeeCard" : input.calcMethod;
  const usesValue = calcMethod === "fixed" || calcMethod === "percentOfSalary";
  return {
    id: base.id, code: base.code, legacy: base.legacy, createdAt: base.createdAt, updatedAt: now,
    name: base.legacy && prev ? prev.name : cleanItemName(input.name),
    kind: input.kind,
    active: input.active, calcMethod,
    // الطريقة تحدد الحقل المعروض: القيمة غير المستخدمة لا تُحفظ.
    value: usesValue ? canonNumber(input.value) : null,
    taxable: input.taxable, variableSalary: input.variableSalary, addAndDeduct: input.addAndDeduct,
    employeeInsurancePct: input.employeeInsurancePct.trim() ? canonNumber(input.employeeInsurancePct) : null,
    hospitalInsurancePct: input.hospitalInsurancePct.trim() ? canonNumber(input.hospitalInsurancePct) : null,
    scope: cleanScope(input.scope),
  };
}

export function createPayrollItem(input: PayrollItemInput, now: Date = new Date()): ItemResult {
  const data = loadPayrollItems();
  const errors = validatePayrollItemInput(data.items, input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const iso = now.toISOString();
  const item = itemFromInput(input, { id: newPayrollItemId(), code: data.nextCode, legacy: false, createdAt: iso }, iso);
  const next: PayrollItemsData = { ...data, nextCode: data.nextCode + 1, items: [...data.items, item] };
  if (!persist(next)) return { ok: false, errors: {}, storage: true };
  return { ok: true, item };
}

export function updatePayrollItem(id: string, input: PayrollItemInput, now: Date = new Date()): ItemResult {
  const data = loadPayrollItems();
  const prev = data.items.find((i) => i.id === id);
  if (!prev) return { ok: false, errors: {}, notFound: true };
  const errors = validatePayrollItemInput(data.items, input, id);
  if (Object.keys(errors).length) return { ok: false, errors };
  const item = itemFromInput(input, prev, now.toISOString(), prev);
  const next = { ...data, items: data.items.map((i) => (i.id === id ? item : i)) };
  if (!persist(next)) return { ok: false, errors: {}, storage: true };
  return { ok: true, item };
}

/** تفعيل/تعطيل سريع دون المساس ببقية الخصائص. */
export function setPayrollItemActive(id: string, active: boolean, now: Date = new Date()): ItemResult {
  const data = loadPayrollItems();
  const prev = data.items.find((i) => i.id === id);
  if (!prev) return { ok: false, errors: {}, notFound: true };
  const item = { ...prev, active, updatedAt: now.toISOString() };
  if (!persist({ ...data, items: data.items.map((i) => (i.id === id ? item : i)) })) return { ok: false, errors: {}, storage: true };
  return { ok: true, item };
}

/* ---------- الاستخدام والحذف ---------- */

export interface PayrollItemUsage { used: boolean; reasons: string[] }

function readRawString(key: string): string {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}

/** عدد كروت الموظفين التي تحتوي بنداً بهذا المعرّف (ضمن lines أو archivedLines). */
function cardsUsing(id: string): number {
  try {
    const p = JSON.parse(readRawString(EMPLOYEE_CARDS_KEY) || "{}") as unknown;
    if (!isObj(p)) return 0;
    let n = 0;
    for (const card of Object.values(p)) {
      if (!isObj(card)) continue;
      const lists = [card.lines, card.archivedLines];
      if (lists.some((l) => Array.isArray(l) && l.some((x) => isObj(x) && x.id === id))) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

/**
 * هل البند مستخدم؟ الفحص متحفظ: أي شك = مستخدم (فيُقترح التعطيل ولا يُحذف).
 *  - البند الأساسي: جزء من بنية كارت كل موظف.
 *  - وجوده في كارت موظف محفوظ، أو اختياره في إعدادات الرواتب، أو ذكر معرّفه في مسير رواتب محفوظ.
 */
export function getPayrollItemUsage(item: Pick<PayrollItemDef, "id" | "legacy">): PayrollItemUsage {
  const reasons: string[] = [];
  if (item.legacy) reasons.push("بند أساسي من بنود كارت الموظف");
  const cards = cardsUsing(item.id);
  if (cards > 0) reasons.push(`موجود في كارت ${cards} موظف`);
  try {
    if (loadPayrollSettings().allowances.cardLines[item.id]) reasons.push("مختار في إعدادات الرواتب");
  } catch { /* القراءة آمنة */ }
  if (readRawString(PAYROLL_RUNS_KEY).includes(JSON.stringify(item.id))) reasons.push("مذكور في مسير رواتب محفوظ");
  return { used: reasons.length > 0, reasons };
}

export type DeleteResult =
  | { ok: true }
  | { ok: false; reason: "notFound" | "storage" }
  | { ok: false; reason: "used"; usage: PayrollItemUsage; suggestDisable: boolean };

/** يمنع حذف أي بند مستخدم. البند المحذوف لا يُعاد استخدام كوده. */
export function deletePayrollItem(id: string): DeleteResult {
  const data = loadPayrollItems();
  const item = data.items.find((i) => i.id === id);
  if (!item) return { ok: false, reason: "notFound" };
  const usage = getPayrollItemUsage(item);
  if (usage.used) return { ok: false, reason: "used", usage, suggestDisable: item.active };
  if (!persist({ ...data, items: data.items.filter((i) => i.id !== id) })) return { ok: false, reason: "storage" };
  return { ok: true };
}

/* ---------- عرض ---------- */

/** نسبة للعرض بخانتين؛ null (غير معروفة) تظهر «-» لا صفراً. */
export function formatPct(v: string | null): string {
  if (v === null) return "-";
  const n = parseFactor(v);
  return Number.isFinite(n) ? `${n.toFixed(2)}%` : "-";
}

/** هل البند يطابق البحث (اسم أو كود)؟ */
export function matchesItemSearch(item: Pick<PayrollItemDef, "name" | "code">, q: string): boolean {
  const query = normName(q);
  if (!query) return true;
  return normName(item.name).includes(query) || String(item.code).includes(query);
}

/* ---------- المرحلة الثانية (ب): نطاق التطبيق على الموظف ---------- */

/** ما يلزم لمعرفة هل ينطبق نطاق البند على موظف (من سجل الموظف وكارته). */
export interface ItemScopeSubject { employeeId: string; sectionId: string; jobTitleId: string; /** معرّف نظام المرتب من كارت الموظف (وليس اسمه). */ salarySystemId?: string }

/** هل نطاق البند ينطبق على الموظف؟ (لا يفحص التفعيل). نطاق محدد بلا معرّفات = لا ينطبق على أحد. */
export function itemAppliesTo(item: Pick<PayrollItemDef, "scope">, who: ItemScopeSubject): boolean {
  const { mode, ids } = item.scope;
  if (mode === "all") return true;
  if (mode === "salarySystems") return !!who.salarySystemId && ids.includes(who.salarySystemId);
  if (mode === "employees") return ids.includes(who.employeeId);
  if (mode === "departments") return !!who.sectionId && ids.includes(who.sectionId);
  return !!who.jobTitleId && ids.includes(who.jobTitleId);
}

/** البنود الفعالة التي ينطبق نطاقها على الموظف (هي التي تُعرض في كارته وتدخل احتسابه). */
export function activeItemsFor(items: PayrollItemDef[], who: ItemScopeSubject): PayrollItemDef[] {
  return items.filter((i) => i.active && itemAppliesTo(i, who));
}

/** تغيير خاصية Checkbox واحدة فقط (ضريبة/مرتب متغير/خصم وإضافة) دون المساس بباقي الخصائص. */
export function setPayrollItemFlag(id: string, flag: "taxable" | "variableSalary" | "addAndDeduct", value: boolean, now: Date = new Date()): ItemResult {
  const data = loadPayrollItems();
  const prev = data.items.find((i) => i.id === id);
  if (!prev) return { ok: false, errors: {}, notFound: true };
  const item = { ...prev, [flag]: value, updatedAt: now.toISOString() };
  if (!persist({ ...data, items: data.items.map((i) => (i.id === id ? item : i)) })) return { ok: false, errors: {}, storage: true };
  return { ok: true, item };
}

/* ---------- اختيار «موظفي البند» داخل الجدول (قائمة منسدلة متعددة) ---------- */

/** «جميع الموظفين»: يمسح أي معرّفات. */
export const scopeAll = (): PayrollItemScope => ({ mode: "all", ids: [] });

/**
 * تحديد/إلغاء تحديد نظام مرتب داخل النطاق. أي تحديد يحوّل النطاق إلى «حسب نظام المرتب»؛
 * المعرّفات القديمة غير الموجودة تبقى كما هي (لا تُحذف بصمت). ولو كان النطاق السابق من نوع آخر
 * (موظفون/أقسام/مسميات) فاختيار نظام يستبدله بالكامل.
 */
export function scopeToggleSystem(scope: PayrollItemScope, systemId: string, on: boolean): PayrollItemScope {
  const base = scope.mode === "salarySystems" ? scope.ids : [];
  const ids = on ? [...new Set([...base, systemId])] : base.filter((x) => x !== systemId);
  return { mode: "salarySystems", ids };
}

/**
 * حفظ تغييرات «موظفي البند» المعلّقة (من التعديل داخل الخلية) دفعة واحدة وبشكل ذرّي: إمّا تُحفظ كلها أو لا يُحفظ شيء.
 * تمرّ على نفس التحقق ونفس `persist` المستخدمين في بقية التعديلات؛ لا مخزن ولا آلية مستقلة.
 */
export type ScopeChangesResult =
  | { ok: true; count: number }
  | { ok: false; errors: Record<string, PayrollItemErrors>; storage?: boolean; missing?: string[] };

export function applyPayrollItemScopes(changes: Record<string, PayrollItemScope>, now: Date = new Date()): ScopeChangesResult {
  const ids = Object.keys(changes);
  if (ids.length === 0) return { ok: true, count: 0 };
  const data = loadPayrollItems();
  const iso = now.toISOString();
  const errors: Record<string, PayrollItemErrors> = {};
  const missing: string[] = [];
  const updated = new Map<string, PayrollItemDef>();
  for (const id of ids) {
    const prev = data.items.find((i) => i.id === id);
    if (!prev) { missing.push(id); continue; }
    const input: PayrollItemInput = { ...inputFromItem(prev), scope: changes[id] };
    const e = validatePayrollItemInput(data.items, input, id);
    if (Object.keys(e).length) { errors[id] = e; continue; }
    updated.set(id, itemFromInput(input, prev, iso, prev));
  }
  if (missing.length || Object.keys(errors).length) return { ok: false, errors, missing };
  const next: PayrollItemsData = { ...data, items: data.items.map((i) => updated.get(i.id) ?? i) };
  if (!persist(next)) return { ok: false, errors: {}, storage: true };
  return { ok: true, count: updated.size };
}

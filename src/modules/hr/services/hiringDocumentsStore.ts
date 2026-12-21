import { listEmployees } from "./employeeDirectory";
import { loadAllProfiles } from "./employeeProfileStore";
import { loadCardData } from "./employeeCardStore";

/**
 * مسوغات التعيين (الإعدادات ← سياسة عقود العاملين ← مسوغات التعيين).
 * تخزين النظام نفسه (localStorage) بمفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي.
 * القراءة لا تكتب شيئاً: قبل أول تعديل تُعرض القائمة المعتمدة الأولية (المسوغات الحالية وأكوادها وحالة تفعيلها)،
 * وأول عملية إضافة/تعديل/حذف تحفظها مع التغيير. بعدها المخزَّن هو المرجع (حتى لو حُذف كل شيء).
 */
const STORAGE_KEY = "clinic.hr.hiringDocuments.v1";

export interface HiringDocument {
  id: string;
  code: string;
  name: string;
  /** حالة التفعيل (فعال / غير فعال) — مستقلة تماماً عن تحديد الحذف أو الطباعة. */
  active: boolean;
}

export const MAX_CODE_LENGTH = 10;
export const MAX_NAME_LENGTH = 100;

/** القائمة المعتمدة الحالية: الأكواد والأسماء وحالة التفعيل كما في الشاشة المعتمدة. */
const INITIAL: ReadonlyArray<readonly [string, string, boolean]> = [
  ["1", "رقم قومي صورة بطاقة الرقم القومي", true],
  ["2", "الرقم التأميني", true],
  ["3", "رقم الحساب البنكي", false],
  ["4", "إقرار استلام العمل", true],
  ["5", "برنت تأمينات - إن وجد", false],
  ["21", "فيش وتشبيه", true],
  ["22", "أصل شهادة التخرج", true],
  ["23", "أصل شهادة الخدمة العسكرية", false],
  ["24", "أصل عقد العمل", true],
  ["25", "شهادة طبية", true],
  ["30", "كارنيه النقابة", true],
  ["32", "آخر شهادة علمية", false],
];

const initialList = (): HiringDocument[] =>
  INITIAL.map(([code, name, active]) => ({ id: `hd_seed_${code}`, code, name, active }));

const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export const cleanCode = (s: string) => toLatinDigits(s).replace(/\s+/g, "");
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
const codeKey = (s: string) => cleanCode(s).toLowerCase();
const newId = () => `hd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** الترتيب المعتمد: حسب الكود رقمياً (كما في الشاشة المعتمدة). */
export const sortDocuments = (list: HiringDocument[]): HiringDocument[] =>
  [...list].sort((a, b) => a.code.localeCompare(b.code, "ar", { numeric: true }));

/** المخزَّن كما هو (تُحفظ أي حقول إضافية في السجلات)، أو null إن لم يُكتب شيء بعد. */
function readRaw(): Record<string, unknown>[] | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text === null) return null;
    const p: unknown = JSON.parse(text);
    return Array.isArray(p) ? p.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string") : null;
  } catch {
    return null;
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const normalize = (r: Record<string, unknown>): HiringDocument => ({ id: r.id as string, code: str(r.code), name: str(r.name), active: r.active !== false });

export function listHiringDocuments(): HiringDocument[] {
  const raw = readRaw();
  return sortDocuments(raw ? raw.map(normalize) : initialList());
}

function writeRaw(list: Record<string, unknown>[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

const currentRaw = (): Record<string, unknown>[] => readRaw() ?? initialList().map((d) => ({ ...d }));

export type AddResult = { ok: true; doc: HiringDocument } | { ok: false; errors: { code?: string; name?: string }; message?: string };

/** يضيف مسوغاً جديداً بعد التحقق: الكود والاسم مطلوبان، والكود غير مكرر. لا يُكتب شيء عند الخطأ. */
export function addHiringDocument(input: { code: string; name: string }): AddResult {
  const code = cleanCode(input.code), name = cleanName(input.name);
  const errors: { code?: string; name?: string } = {};
  if (!code) errors.code = "كود المسوغ مطلوب.";
  else if (code.length > MAX_CODE_LENGTH) errors.code = `الكود لا يزيد عن ${MAX_CODE_LENGTH} خانات.`;
  if (!name) errors.name = "اسم المستند مطلوب.";
  else if (name.length > MAX_NAME_LENGTH) errors.name = `الاسم لا يزيد عن ${MAX_NAME_LENGTH} حرفاً.`;
  const raw = currentRaw();
  if (!errors.code && raw.some((r) => codeKey(str(r.code)) === codeKey(code))) errors.code = "هذا الكود مستخدم لمسوغ آخر.";
  if (errors.code || errors.name) return { ok: false, errors };
  const doc: HiringDocument = { id: newId(), code, name, active: true };
  return writeRaw([...raw, { ...doc }]) ? { ok: true, doc } : { ok: false, errors: {}, message: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
}

/** تغيير حالة التفعيل فقط لمسوغ واحد. */
export function setHiringDocumentActive(id: string, active: boolean): boolean {
  return writeRaw(currentRaw().map((r) => (r.id === id ? { ...r, active } : r)));
}

/**
 * عدد ملفات الموظفين التي تستخدم المسوغ.
 * يعتمد على الحقل hiringDocumentIds (قائمة معرّفات مسوغات) في كارت الموظف أو ملفه الإضافي متى وُجد.
 * (لا يوجد هذا الحقل في ملفات الموظفين حالياً، فيكون الاستخدام صفراً، وبمجرد ربط الموظفين بالمسوغات يمتنع الحذف تلقائياً.)
 */
export function hiringDocumentUsage(id: string): number {
  const has = (v: unknown) => !!v && typeof v === "object" && Array.isArray((v as { hiringDocumentIds?: unknown }).hiringDocumentIds)
    && ((v as { hiringDocumentIds: unknown[] }).hiringDocumentIds).includes(id);
  const profiles = loadAllProfiles();
  return listEmployees().filter((e) => has(loadCardData(e.id)) || has(profiles[e.id])).length;
}

export interface DeleteResult {
  ok: boolean;
  deleted: HiringDocument[];
  /** مسوغات مستخدمة في ملفات موظفين فلم تُحذف. */
  blocked: { doc: HiringDocument; employees: number }[];
  message?: string;
}

/** يحذف المسوغات المعرّفة بالمعرّفات فقط، ويستثني المستخدمة فعلياً. بقية السجلات تبقى كما هي. */
export function deleteHiringDocuments(ids: string[]): DeleteResult {
  const wanted = new Set(ids);
  const raw = currentRaw();
  const targets = raw.filter((r) => wanted.has(r.id as string)).map(normalize);
  const blocked: DeleteResult["blocked"] = [];
  const toDelete = new Set<string>();
  for (const doc of targets) {
    const employees = hiringDocumentUsage(doc.id);
    if (employees > 0) blocked.push({ doc, employees }); else toDelete.add(doc.id);
  }
  if (toDelete.size === 0) return { ok: true, deleted: [], blocked };
  if (!writeRaw(raw.filter((r) => !toDelete.has(r.id as string)))) return { ok: false, deleted: [], blocked, message: "تعذّر الحذف (مساحة التخزين غير متاحة)." };
  return { ok: true, deleted: targets.filter((d) => toDelete.has(d.id)), blocked };
}

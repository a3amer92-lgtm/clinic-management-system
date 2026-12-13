/**
 * الهيكل التنظيمي (الإعدادات ← الهيكل التنظيمي): الأقسام، وقراءة الفروع.
 * المفاتيح تبدأ بـ clinic. لتدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات افتراضية.
 */
const DEPARTMENTS_KEY = "clinic.org.departments.v1";
/** سيكتب فيه شاشة «الفروع» مستقبلاً؛ حالياً لا يوجد كاتب له فتبقى القائمة فارغة. */
const BRANCHES_KEY = "clinic.org.branches.v1";

export interface Department {
  id: string;
  /** كود القسم (فريد) */
  code: string;
  /** اسم القسم (فريد) */
  name: string;
  /** معرّف الفرع التابع له القسم، أو "" إن لم يُحدَّد. */
  branchId: string;
  /** اسم الفرع وقت الحفظ، يُعرض إن لم يعد الفرع موجوداً. */
  branchName?: string;
  /** فعال */
  active: boolean;
}

export interface Branch { id: string; name: string }

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const isObj = (r: unknown): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r);

/** تطبيع للمقارنة فقط (فحص التكرار): أرقام عربية→لاتينية، تشكيل، أشكال الألف/الياء/التاء المربوطة، مسافات. */
function normKey(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\s+/g, " ").toLowerCase().trim();
}
/** الكود لا يحتوي مسافات. */
export const cleanCode = (s: string) => s.replace(/\s+/g, "");
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();

/** الفروع المتاحة للاختيار (من شاشة الفروع مستقبلاً). فارغة حتى تُنفَّذ تلك الشاشة. */
export function listBranches(): Branch[] {
  try {
    const p = JSON.parse(localStorage.getItem(BRANCHES_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    const out: Branch[] = [];
    for (const r of p) {
      if (!isObj(r) || typeof r.id !== "string" || !r.id) continue;
      const name = str(r.name).trim();
      if (name) out.push({ id: r.id, name });
    }
    return out;
  } catch {
    return [];
  }
}

function readRaw(): unknown[] {
  try {
    const p = JSON.parse(localStorage.getItem(DEPARTMENTS_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? p : [];
  } catch { return []; }
}

/** الأقسام المحفوظة بترتيب الحفظ. العناصر التالفة تُتجاهل. */
export function listDepartments(): Department[] {
  const out: Department[] = [];
  for (const r of readRaw()) {
    if (!isObj(r) || typeof r.id !== "string" || !r.id) continue;
    out.push({
      id: r.id, code: str(r.code), name: str(r.name), branchId: str(r.branchId),
      branchName: str(r.branchName) || undefined, active: typeof r.active === "boolean" ? r.active : true,
    });
  }
  return out;
}

export const newDepartmentId = () => `dp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type DepartmentErrors = Record<string, { code?: string; name?: string }>;

/** فحص القائمة: الكود والاسم مطلوبان وفريدان (بعد التطبيع). يعيد الأخطاء لكل صف (فارغ = سليم). */
export function validateDepartments(list: Pick<Department, "id" | "code" | "name">[]): DepartmentErrors {
  const errors: DepartmentErrors = {};
  const put = (id: string, k: "code" | "name", msg: string) => { errors[id] = { ...errors[id], [k]: msg }; };
  const seenCode = new Map<string, string>(), seenName = new Map<string, string>();
  for (const d of list) {
    const c = normKey(cleanCode(d.code)), n = normKey(d.name);
    if (!c) put(d.id, "code", "الكود مطلوب."); else if (seenCode.has(c)) { put(d.id, "code", "هذا الكود مستخدم لقسم آخر."); put(seenCode.get(c)!, "code", "هذا الكود مستخدم لقسم آخر."); } else seenCode.set(c, d.id);
    if (!n) put(d.id, "name", "اسم القسم مطلوب."); else if (seenName.has(n)) { put(d.id, "name", "اسم القسم مكرر."); put(seenName.get(n)!, "name", "اسم القسم مكرر."); } else seenName.set(n, d.id);
  }
  return errors;
}

/**
 * حفظ الأقسام: يستبدل القائمة بالمُمرَّرة (ترتيبها كما هو)، مع الإبقاء على أي حقول إضافية في السجلات الموجودة.
 * يعيد false عند تعذّر التخزين.
 */
export function saveDepartments(list: Department[]): boolean {
  const rawById = new Map<string, Record<string, unknown>>();
  for (const r of readRaw()) if (isObj(r) && typeof r.id === "string") rawById.set(r.id, r);
  const next = list.map((d) => ({ ...(rawById.get(d.id) ?? {}), ...d }));
  try { localStorage.setItem(DEPARTMENTS_KEY, JSON.stringify(next)); return true; } catch { return false; }
}

/**
 * حذف قسم واحد فقط من المحفوظ دون المساس بأي سجل آخر (حتى غير المفهوم منها).
 * يعيد false عند تعذّر التخزين.
 */
export function deleteDepartment(id: string): boolean {
  const next = readRaw().filter((r) => !(isObj(r) && r.id === id));
  try { localStorage.setItem(DEPARTMENTS_KEY, JSON.stringify(next)); return true; } catch { return false; }
}

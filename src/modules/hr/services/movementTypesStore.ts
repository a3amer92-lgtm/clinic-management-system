/**
 * أنواع حركات الخصومات والإضافات — قائمة قابلة للإدارة (إضافة/تعديل/حذف) من داخل الشاشة.
 * إن لم تُحفظ القائمة من قبل تُعرض أنواع مبدئية، وتُحفظ كاملة مع أول تعديل.
 * السجلات تحتفظ باسم النوع نصاً، فحذف نوع أو تعديله لا يغيّر الحركات المسجّلة سابقاً.
 */
const STORAGE_KEY = "clinic.hr.movementTypes.v1";

export type MovementKind = "deduction" | "addition";
export const KIND_LABEL: Record<MovementKind, string> = { deduction: "خصم", addition: "إضافة" };

export interface MovementType { id: string; name: string; kind: MovementKind }

const DEFAULTS: MovementType[] = [
  { id: "mt_default_1", name: "خصم جزاءات", kind: "deduction" },
  { id: "mt_default_2", name: "عجز عهدة", kind: "deduction" },
  { id: "mt_default_3", name: "مكافآت", kind: "addition" },
  { id: "mt_default_4", name: "حوافز", kind: "addition" },
];

export const isKind = (v: unknown): v is MovementKind => v === "deduction" || v === "addition";

export function listMovementTypes(): MovementType[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULTS.map((d) => ({ ...d }));
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return DEFAULTS.map((d) => ({ ...d }));
    const out: MovementType[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || typeof r.id !== "string" || typeof r.name !== "string" || !isKind(r.kind)) continue;
      out.push({ id: r.id, name: r.name, kind: r.kind });
    }
    return out;
  } catch {
    return DEFAULTS.map((d) => ({ ...d }));
  }
}

export function saveMovementTypes(list: MovementType[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

export const newMovementTypeId = () => `mt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** التحقق من اسم نوع: غير فارغ وغير مكرر ضمن نفس التصنيف. يعيد رسالة خطأ أو null. */
export function validateTypeName(list: MovementType[], name: string, kind: MovementKind, ignoreId?: string): string | null {
  const n = name.replace(/\s+/g, " ").trim();
  if (!n) return "اسم النوع مطلوب.";
  if (list.some((t) => t.id !== ignoreId && t.kind === kind && t.name === n)) return "هذا النوع موجود بالفعل في نفس التصنيف.";
  return null;
}

const SEED_KEY = "clinic.hr.movementTypes.seed.v2";
const STANDARD: Record<MovementKind, string[]> = {
  addition: ["حوافز حجز المرضى", "بدل طبيعة عمل", "مكافأة شهرية", "نصف يوم", "بدل إجازة", "بدل راحة", "حوافز", "إضافي", "مرتب أساسي", "شيفت إضافي في أيام رسمية"],
  deduction: ["خصم استئذان", "تأخير", "خصم جزاءات", "خصم الأجل", "خصم نقدي", "إجازة بالخصم"],
};

/** يضيف مرة واحدة الأنواع الأساسية الناقصة إلى القائمة المحفوظة؛ لا يغيّر الموجود، وما يحذفه المستخدم لاحقاً لا يعود. */
export function ensureStandardTypes(): void {
  try {
    if (localStorage.getItem(SEED_KEY)) return;
    const list = listMovementTypes();
    for (const kind of ["addition", "deduction"] as const) {
      STANDARD[kind].forEach((name, i) => {
        if (!list.some((t) => t.name === name)) list.push({ id: `mt_std_${kind}_${i}`, name, kind });
      });
    }
    if (saveMovementTypes(list)) localStorage.setItem(SEED_KEY, "1");
  } catch { /* التخزين غير متاح */ }
}

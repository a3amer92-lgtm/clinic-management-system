/**
 * أنواع الحركات القديمة — مرجع تاريخي للقراءة فقط.
 *
 * المرحلة الثانية: تعريف البنود صار من مسؤولية شاشة «بنود إضافية للرواتب» (payrollItemsStore) وحدها.
 * لا توجد هنا أي دالة كتابة أو إضافة أو تعديل أو حذف أو بذر لأنواع جديدة، ولا يُنشأ مصدر ثانٍ لتعريف البنود.
 * المفتاح القديم (clinic.hr.movementTypes.v1) يبقى كما هو في التخزين ولا يُمسح، لأن السجلات التاريخية
 * قد تحتاجه لمعرفة تصنيف (خصم/إضافة) حركات قديمة سُجّلت بدون حقل kind.
 */
const STORAGE_KEY = "clinic.hr.movementTypes.v1";

export type MovementKind = "deduction" | "addition";
export const KIND_LABEL: Record<MovementKind, string> = { deduction: "خصم", addition: "إضافة" };

export interface MovementType { id: string; name: string; kind: MovementKind }

/** كانت تُعرض عند غياب القائمة المحفوظة؛ تبقى كما هي لقراءة السجلات القديمة بنفس النتيجة السابقة. */
const LEGACY_DEFAULTS: MovementType[] = [
  { id: "mt_default_1", name: "خصم جزاءات", kind: "deduction" },
  { id: "mt_default_2", name: "عجز عهدة", kind: "deduction" },
  { id: "mt_default_3", name: "مكافآت", kind: "addition" },
  { id: "mt_default_4", name: "حوافز", kind: "addition" },
];

export const isKind = (v: unknown): v is MovementKind => v === "deduction" || v === "addition";

/** قراءة فقط: لا تكتب شيئاً في التخزين. */
export function listMovementTypes(): MovementType[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return LEGACY_DEFAULTS.map((d) => ({ ...d }));
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return LEGACY_DEFAULTS.map((d) => ({ ...d }));
    const out: MovementType[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || typeof r.id !== "string" || typeof r.name !== "string" || !isKind(r.kind)) continue;
      out.push({ id: r.id, name: r.name, kind: r.kind });
    }
    return out;
  } catch {
    return LEGACY_DEFAULTS.map((d) => ({ ...d }));
  }
}

/** تصنيف حركة قديمة بلا حقل kind من القائمة التاريخية بالاسم (للعرض والاحتساب فقط، لا ترحيل). */
export const legacyKindOfName = (name: string): MovementKind | undefined => listMovementTypes().find((t) => t.name === name)?.kind;

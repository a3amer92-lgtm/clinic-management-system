/**
 * حركات الخصومات والإضافات (شاشة «الخصومات والإضافات»).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات تلقائياً:
 * الشاشة تعرض فقط ما هو محفوظ تحت هذا المفتاح.
 */
import type { MovementKind } from "./movementTypesStore";
import type { UnitType } from "./movementEntry";

const STORAGE_KEY = "clinic.hr.movements.v1";
const isKind = (v: unknown): v is MovementKind => v === "deduction" || v === "addition";

/** الحالات بنفس مسمياتها في الشاشة الأصلية. */
export const MOVEMENT_STATUSES = ["طلب", "إلغاء", "رفض", "موافقة", "تم بالفعل"] as const;
export type MovementStatus = (typeof MOVEMENT_STATUSES)[number];

export interface HrMovement {
  id: string;
  /** تاريخ ووقت الإدخال، ISO محلي: YYYY-MM-DDTHH:mm */
  enteredAt: string;
  /** مدخل الطلب */
  enteredBy: string;
  /** الحركة (مثل: أوفرتايم) */
  type: string;
  /** تاريخ الحدث: YYYY-MM-DD */
  eventDate: string;
  employeeId: string;
  /** اسم الموظف وقت التسجيل، يُستخدم إن لم يعد الموظف في الدليل. */
  employeeName?: string;
  shift: string;
  unit: number;
  quantity: number;
  total: number;
  status: MovementStatus;
  notes: string;
  /** بواسطة: مصدر تسجيل الحركة. */
  source?: string;
  /** تصنيف الحركة وقت التسجيل: خصم أو إضافة (قد يغيب في السجلات القديمة). */
  kind?: MovementKind;
  /** ساعة أو شيفت؛ يغيب في السجلات القديمة المدخلة يدوياً. */
  unitType?: UnitType;
  /**
   * معرّف البند في شاشة «بنود إضافية للرواتب» (PayrollItemDef.id) وكوده وقت التسجيل.
   * يغيبان في الحركات القديمة (سُجّلت باسم النوع نصاً)؛ هذه لا تُرحَّل ولا يُربط اسمها ببند.
   * `type` يبقى لقطة اسم البند وقت التسجيل، فلا يتغير عرض الحركة ولا مبلغها بتعديل اسم البند لاحقاً.
   */
  itemId?: string;
  itemCode?: number;
}

export type DateBasis = "entry" | "event";

export interface MovementFilters {
  type: string;
  employeeId: string;
  source: string;
  basis: DateBasis;
  /** YYYY-MM-DD أو "" (بلا حد). */
  from: string;
  to: string;
}

const isStatus = (s: unknown): s is MovementStatus => (MOVEMENT_STATUSES as readonly string[]).includes(s as string);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const numOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : parseFloat(String(v ?? "")) || 0);

/** قراءة آمنة: تتجاهل أي عنصر تالف أو بحالة غير معروفة بدل أن تكسر الشاشة. */
export function listMovements(): HrMovement[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    const out: HrMovement[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || r.deleted === true || !isStatus(r.status)) continue;
      out.push({
        id: str(r.id), enteredAt: str(r.enteredAt), enteredBy: str(r.enteredBy), type: str(r.type),
        eventDate: str(r.eventDate), employeeId: str(r.employeeId), employeeName: str(r.employeeName) || undefined,
        shift: str(r.shift), unit: numOf(r.unit), quantity: numOf(r.quantity), total: numOf(r.total),
        status: r.status, notes: str(r.notes), source: str(r.source) || undefined,
        kind: isKind(r.kind) ? r.kind : undefined,
        unitType: r.unitType === "hour" || r.unitType === "shift" ? r.unitType : undefined,
        itemId: str(r.itemId) || undefined,
        itemCode: typeof r.itemCode === "number" && Number.isInteger(r.itemCode) ? r.itemCode : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** تصفية الحركات (نوع الحركة، الموظف، بواسطة، ونطاق التاريخ حسب تاريخ الإدخال أو الحدث). */
export function filterMovements(list: HrMovement[], f: MovementFilters): HrMovement[] {
  return list.filter((m) => {
    if (f.type && m.type !== f.type) return false;
    if (f.employeeId && m.employeeId !== f.employeeId) return false;
    if (f.source && (m.source ?? "") !== f.source) return false;
    const day = (f.basis === "entry" ? m.enteredAt : m.eventDate).slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

/**
 * تحويل الحركات «موافقة» (ضمن المعرّفات الممررة فقط) إلى «تم بالفعل».
 * يعمل على المصفوفة الخام المحفوظة ويغيّر حقل الحالة فقط، فلا يُحذف ولا يُعدَّل أي سجل آخر
 * (حتى السجلات التي لا تعرضها الشاشة). يعيد عدد ما تغيّر، أو null عند تعذّر الحفظ.
 */
export function convertApprovedToDone(ids: ReadonlySet<string>): number | null {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"); } catch { return null; }
  if (!Array.isArray(raw)) return 0;
  let changed = 0;
  const next = raw.map((r: unknown) => {
    const m = r as Record<string, unknown> | null;
    if (m && typeof m === "object" && m.status === "موافقة" && typeof m.id === "string" && ids.has(m.id)) {
      changed++;
      return { ...m, status: "تم بالفعل" };
    }
    return r;
  });
  if (changed === 0) return 0;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); return changed; } catch { return null; }
}

/** معرّف حركة جديدة. يُولَّد مرة واحدة عند فتح النموذج، فالحفظ المتكرر لنفس النموذج يعدّل نفس السجل ولا يكرره. */
export const newMovementId = () => `mv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** الآن بصيغة التخزين المحلية: YYYY-MM-DDTHH:mm */
export function nowLocalIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** مجموع = الوحدة × الكمية، بمنزلتين عشريتين (كما في الشاشة المرجعية: 5.00 × 1.00 = 5.00). */
export const movementTotal = (unit: number, quantity: number) => Math.round(unit * quantity * 100) / 100;

/**
 * إضافة حركة جديدة أو تعديل حركة موجودة (حسب id) على المصفوفة الخام المحفوظة:
 * لا يُحذف ولا يُعاد ترتيب أي سجل آخر (حتى غير المفهوم منها)، وتبقى الحقول غير المعروفة في السجل المعدَّل.
 * يعيد false عند تعذّر الحفظ.
 */
export function upsertMovement(m: HrMovement): boolean {
  let raw: unknown[];
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    raw = Array.isArray(p) ? p : [];
  } catch { return false; }
  const at = raw.findIndex((r) => !!r && typeof r === "object" && (r as { id?: unknown }).id === m.id);
  if (at >= 0) raw[at] = { ...(raw[at] as object), ...m };
  else raw.push(m);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); return true; } catch { return false; }
}

/** حذف منطقي (يبقى السجل في التخزين مع من حذفه ووقته). المعتمد و«تم بالفعل» لا يُحذف. */
export function deleteMovement(id: string, by: string): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return false;
    const r = raw.find((x) => !!x && typeof x === "object" && (x as { id?: unknown }).id === id) as Record<string, unknown> | undefined;
    if (!r || r.status === "موافقة" || r.status === "تم بالفعل") return false;
    Object.assign(r, { deleted: true, deletedBy: by, deletedAt: new Date().toISOString() });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    return true;
  } catch {
    return false;
  }
}

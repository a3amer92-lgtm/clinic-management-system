/**
 * أنظمة الاستئذان (الإعدادات ← الموارد البشرية ← أنظمة الاستئذان).
 * القائمة قابلة للإدارة (تعديل / إضافة / حذف). إن لم تُحفظ قائمة من قبل تُعرض الأنظمة المبدئية،
 * وتُحفظ القائمة كاملة مع أول تعديل. يُحفظ بجانبها معرّف النظام المعتمد (واحد فقط في أي وقت).
 * المفاتيح تبدأ بـ clinic. لتدخل في النسخ الاحتياطي.
 */
const LIST_KEY = "clinic.hr.permissionSystems.v1";
const SELECTED_KEY = "clinic.hr.permissionSystem.v1";

export interface PermissionSystem {
  /** معرّف ثابت لا يتغير حتى لو عُدّل الاسم. */
  id: string;
  /** اسم نظام الاستئذان */
  name: string;
  /** عدد الأذونات شهرياً */
  monthlyCount: number;
  /**
   * عدد ساعات الإذن الواحد (قيمة رقمية مخزَّنة، تُستخدم في حساب رصيد الساعات الشهري = عدد الأذونات × هذه القيمة).
   * غائبة (undefined) في الأنظمة القديمة التي لم تُحدَّد لها بعد: يبقى رصيدها مقروءاً من اسم النظام كما كان حتى تُحدَّد.
   */
  permissionHours?: number;
}

/** الأنظمة المبدئية بنفس الترتيب المطلوب (تُستخدم فقط قبل أول حفظ للقائمة). */
export const DEFAULT_PERMISSION_SYSTEMS: readonly PermissionSystem[] = [
  { id: "once-2h", name: "إذن واحد شهرياً لمدة ساعتين", monthlyCount: 0 },
  { id: "once-4h", name: "إذن واحد شهرياً لمدة 4 ساعات", monthlyCount: 0 },
  { id: "once-6h", name: "إذن واحد شهرياً لمدة 6 ساعات", monthlyCount: 0 },
  { id: "twice-1h", name: "إذنان شهرياً مدة الإذن ساعة واحدة", monthlyCount: 0 },
  { id: "four-1h", name: "4 أذونات شهرياً مدة الإذن ساعة واحدة", monthlyCount: 4 },
  { id: "none", name: "لا يوجد", monthlyCount: 0 },
  { id: "twice-2h", name: "إذنان شهرياً مدة الإذن ساعتين", monthlyCount: 0 },
];

/** عدد ساعات صحيح: رقم ≥ 0 و≤ 24 (يقبل كسوراً مثل 0.5)، أو undefined إن لم يكن مفهوماً/غائباً. */
export function cleanPermissionHours(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 24 ? Math.round(n * 100) / 100 : undefined;
}

const defaults = (): PermissionSystem[] => DEFAULT_PERMISSION_SYSTEMS.map((d) => ({ ...d }));
const normName = (s: string) => s.replace(/\s+/g, " ").trim();

/** القائمة الحالية: المحفوظة إن وُجدت (حتى لو فارغة)، وإلا المبدئية. العناصر الفاسدة تُتجاهل. */
export function listPermissionSystems(): PermissionSystem[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (raw === null) return defaults();
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return defaults();
    const out: PermissionSystem[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || typeof r.id !== "string" || !r.id || typeof r.name !== "string") continue;
      const n = typeof r.monthlyCount === "number" ? r.monthlyCount : parseInt(String(r.monthlyCount ?? ""), 10);
      const item: PermissionSystem = { id: r.id, name: r.name, monthlyCount: Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0 };
      const h = cleanPermissionHours(r.permissionHours);
      if (h !== undefined) item.permissionHours = h;
      out.push(item);
    }
    return out;
  } catch {
    return defaults();
  }
}

/** حفظ القائمة كاملة. يعيد false عند تعذّر التخزين. */
export function savePermissionSystems(list: PermissionSystem[]): boolean {
  try { localStorage.setItem(LIST_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

export const newPermissionSystemId = () => `ps_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** التحقق من اسم نظام: غير فارغ وغير مكرر (بعد تطبيع المسافات). يعيد رسالة خطأ أو null. */
export function validatePermissionSystemName(list: PermissionSystem[], name: string, ignoreId?: string): string | null {
  const n = normName(name);
  if (!n) return "اسم النظام مطلوب.";
  if (list.some((s) => s.id !== ignoreId && normName(s.name) === n)) return "يوجد نظام بنفس الاسم بالفعل.";
  return null;
}

/** تطبيع الاسم قبل الحفظ (إزالة المسافات الزائدة). */
export const cleanPermissionSystemName = normName;

/** معرّف النظام المعتمد المحفوظ، أو null إن لم يُحفظ شيء أو لم يعد النظام موجوداً في القائمة (مثلاً بعد حذفه). */
export function getSelectedPermissionSystemId(): string | null {
  try {
    const p = JSON.parse(localStorage.getItem(SELECTED_KEY) ?? "null") as { selectedId?: unknown } | null;
    const id = p && typeof p === "object" ? p.selectedId : null;
    return typeof id === "string" && listPermissionSystems().some((s) => s.id === id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * يعتمد نظاماً واحداً ويستبدل الاعتماد السابق (لا يُخزَّن إلا معرّف واحد، فلا يمكن اعتماد أكثر من نظام).
 * يعيد false لمعرّف غير موجود في القائمة أو عند تعذّر التخزين.
 */
export function saveSelectedPermissionSystem(id: string): boolean {
  if (!listPermissionSystems().some((s) => s.id === id)) return false;
  try { localStorage.setItem(SELECTED_KEY, JSON.stringify({ selectedId: id })); return true; } catch { return false; }
}

/** إلغاء الاعتماد (يُستخدم عند حذف النظام المعتمد نفسه). */
export function clearSelectedPermissionSystem(): void {
  try { localStorage.removeItem(SELECTED_KEY); } catch { /* لا شيء */ }
}

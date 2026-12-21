/**
 * الأذونات والمأموريات (شاشة «الأذونات والمأموريات»).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات تلقائياً:
 * الشاشة تعرض ما هو محفوظ تحت هذا المفتاح، والقيم (الساعات والخصم والأرصدة) تُعرض كما هي محفوظة دون إعادة احتساب.
 * الإضافة (addPermissionRequest) تحفظ القيم المحسوبة وقت الإدخال (permissionCalc.ts)، والحذف ناعم (deleted: true) كبقية شاشات الموارد البشرية.
 * أنظمة الاستئذان (إعدادات) مخزنة بشكل منفصل في permissionSystemsStore ولا تتأثر بهذا المخزن.
 */
const STORAGE_KEY = "clinic.hr.permissionRequests.v1";

export interface PermissionRequest {
  id: string;
  /** تاريخ ووقت الإدخال، ISO محلي: YYYY-MM-DDTHH:mm */
  enteredAt: string;
  /** مدخل الطلب */
  enteredBy: string;
  /** نوع الإذن (إذن / مأمورية ...) */
  permissionType: string;
  /** تاريخ الاستئذان: YYYY-MM-DD */
  permissionDate: string;
  employeeId: string;
  /** اسم الموظف وقت التسجيل، يُستخدم إن لم يعد في الدليل. */
  employeeName?: string;
  shift: string;
  /** الساعة من / إلى: HH:MM */
  timeFrom: string;
  timeTo: string;
  hours: number;
  /** قيمة خصم الاستئذان */
  deduction: number;
  balanceBefore: number;
  balanceAfter: number;
  /** ساعات الإذن الخارجة عن الرصيد المجاني (أساس الخصم). يغيب في السجلات القديمة (تُشتق من الرصيد قبل/بعد). */
  excessHours?: number;
  notes: string;
  /** حالة الإذن كما هي مخزنة (لا تُفترض قائمة ثابتة). */
  status: string;
  /** بيان المأمورية (جهة/غرض)؛ يغيب في الأذونات والسجلات القديمة. */
  details?: string;
  /** آخر تغيير للحالة (موافقة/رفض/إلغاء/تم بالفعل): من ومتى (ISO)؛ يغيب قبل أول تغيير. */
  statusBy?: string;
  statusAt?: string;
}

/** نوعا السجل المعتمدان عند الإضافة من الشاشة. */
export const TYPE_PERMISSION = "إذن";
export const TYPE_MISSION = "مأمورية";
/**
 * حالات الإذن/المأمورية (نفس مفردات شاشة الحركات): طلب ← موافقة ← تم بالفعل، أو رفض/إلغاء.
 * الإذن الجديد يبدأ «طلب» ولا يُعتمد في المرتب إلا بعد «موافقة» أو «تم بالفعل».
 */
export const STATUS_REQUEST = "طلب";
export const STATUS_APPROVED = "موافقة";
export const STATUS_REJECTED = "رفض";
export const STATUS_CANCELLED = "إلغاء";
export const STATUS_DONE = "تم بالفعل";
export const PERMISSION_STATUSES = [STATUS_REQUEST, STATUS_APPROVED, STATUS_REJECTED, STATUS_CANCELLED, STATUS_DONE] as const;
/** الحالة المبدئية للسجل المضاف من الشاشة. */
export const DEFAULT_STATUS = STATUS_REQUEST;

/**
 * الحالات المسموح الانتقال إليها من حالة معيّنة (سياسة شاشة السلف):
 *  - طلب: الموافقة/الرفض لمن يملك الاعتماد، والإلغاء (صاحب الطلب أو من يملك الاعتماد).
 *  - موافقة: «تم بالفعل» أو الإلغاء لمن يملك الاعتماد فقط.
 *  - تم بالفعل: الإلغاء لمن يملك الاعتماد فقط.
 *  - رفض / إلغاء: نهائية. حالة قديمة غير معروفة: لا انتقال.
 */
export function allowedStatusTargets(status: string, canDecide: boolean, isOwner: boolean): string[] {
  switch (status) {
    case STATUS_REQUEST: return canDecide ? [STATUS_APPROVED, STATUS_REJECTED, STATUS_CANCELLED] : isOwner ? [STATUS_CANCELLED] : [];
    case STATUS_APPROVED: return canDecide ? [STATUS_DONE, STATUS_CANCELLED] : [];
    case STATUS_DONE: return canDecide ? [STATUS_CANCELLED] : [];
    default: return [];
  }
}

/** التعديل: لا يُعدَّل المرفوض/الملغي؛ من يملك الاعتماد يعدّل غير ذلك، وغيره يعدّل طلبه الخاص ما دام «طلب». */
export function canEditPermission(r: Pick<PermissionRequest, "status" | "enteredBy">, username: string, canDecide: boolean): boolean {
  if (r.status === STATUS_REJECTED || r.status === STATUS_CANCELLED) return false;
  return canDecide || (r.status === STATUS_REQUEST && r.enteredBy === username);
}

export interface PermissionFilters {
  employeeId: string;
  permissionType: string;
  enteredBy: string;
  /** YYYY-MM-DD أو "" (بلا حد) — على «تاريخ الاستئذان». */
  from: string;
  to: string;
  status: string;
}

export const EMPTY_FILTERS: PermissionFilters = { employeeId: "", permissionType: "", enteredBy: "", from: "", to: "", status: "" };
export const PAGE_SIZE = 20;

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const numOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : parseFloat(String(v ?? "")) || 0);

/** قراءة آمنة: تتجاهل العناصر التالفة أو المحذوفة بدل أن تكسر الشاشة. مرتبة بتاريخ/وقت الإدخال الأحدث أولاً. */
export function listPermissionRequests(): PermissionRequest[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    const out: PermissionRequest[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || r.deleted === true || !str(r.id)) continue;
      out.push({
        id: str(r.id), enteredAt: str(r.enteredAt), enteredBy: str(r.enteredBy), permissionType: str(r.permissionType),
        permissionDate: str(r.permissionDate), employeeId: str(r.employeeId), employeeName: str(r.employeeName) || undefined,
        shift: str(r.shift), timeFrom: str(r.timeFrom), timeTo: str(r.timeTo), hours: numOf(r.hours), deduction: numOf(r.deduction),
        balanceBefore: numOf(r.balanceBefore), balanceAfter: numOf(r.balanceAfter),
        excessHours: typeof r.excessHours === "number" && Number.isFinite(r.excessHours) ? r.excessHours : undefined, notes: str(r.notes), status: str(r.status), details: str(r.details) || undefined,
        statusBy: str(r.statusBy) || undefined, statusAt: str(r.statusAt) || undefined,
      });
    }
    return out.sort((a, b) => b.enteredAt.localeCompare(a.enteredAt));
  } catch {
    return [];
  }
}

export const newPermissionRequestId = () => `pr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** الوقت المحلي الحالي بصيغة YYYY-MM-DDTHH:mm. */
export function nowLocalIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** القراءة الخام: تُحفظ كل العناصر كما هي (حتى غير المفهومة) كي لا يضيع شيء عند الكتابة. */
function readRaw(): Record<string, unknown>[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? (p as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

/** إضافة سجل جديد (إذن أو مأمورية). يعيد false عند تكرار المعرّف أو تعذّر التخزين. */
export function addPermissionRequest(rec: PermissionRequest): boolean {
  const raw = readRaw();
  if (!rec.id || raw.some((r) => r && typeof r === "object" && r.id === rec.id)) return false;
  const item: Record<string, unknown> = { ...rec };
  for (const k of Object.keys(item)) if (item[k] === undefined) delete item[k];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...raw, item])); return true; } catch { return false; }
}

/**
 * تطبيق مجموعة تغييرات دفعة واحدة (كتابة واحدة في التخزين = كلها أو لا شيء):
 * upserts تُدمج في السجل الموجود (وتبقى حقوله غير المعروفة) أو تُلحق إن لم يوجد، وdeletes حذف ناعم.
 * يعيد false عند تعذّر التخزين (ولا يُكتب شيء).
 */
export function applyPermissionChanges(c: { upserts: readonly PermissionRequest[]; deletes: readonly string[]; by: string }): boolean {
  const raw = readRaw();
  const stamp = new Date().toISOString();
  for (const rec of c.upserts) {
    const item: Record<string, unknown> = { ...rec };
    for (const k of Object.keys(item)) if (item[k] === undefined) delete item[k];
    const at = raw.findIndex((r) => r && typeof r === "object" && r.id === rec.id);
    if (at >= 0) raw[at] = { ...raw[at], ...item }; else raw.push(item);
  }
  const del = new Set(c.deletes);
  for (const r of raw) if (r && typeof r === "object" && typeof r.id === "string" && del.has(r.id) && r.deleted !== true) Object.assign(r, { deleted: true, deletedBy: c.by, deletedAt: stamp });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); return true; } catch { return false; }
}

/** حذف ناعم للسجلات المحددة فقط. يعيد عدد ما حُذف فعلاً (0 إن لم يوجد شيء أو تعذّر التخزين). */
export function deletePermissionRequests(ids: readonly string[], by: string): number {
  const want = new Set(ids);
  if (want.size === 0) return 0;
  const raw = readRaw();
  const stamp = new Date().toISOString();
  let n = 0;
  for (const r of raw) {
    if (r && typeof r === "object" && typeof r.id === "string" && want.has(r.id) && r.deleted !== true) {
      Object.assign(r, { deleted: true, deletedBy: by, deletedAt: stamp });
      n++;
    }
  }
  if (n === 0) return 0;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); return n; } catch { return 0; }
}

/** كل الفلاتر تعمل معاً (AND). */
export function filterPermissionRequests(list: PermissionRequest[], f: PermissionFilters): PermissionRequest[] {
  return list.filter((r) => {
    if (f.employeeId && r.employeeId !== f.employeeId) return false;
    if (f.permissionType && r.permissionType !== f.permissionType) return false;
    if (f.enteredBy && r.enteredBy !== f.enteredBy) return false;
    if (f.status && r.status !== f.status) return false;
    const day = r.permissionDate.slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

/** عدد الصفحات وحدود الصفحة الحالية (تُقصّ الصفحة داخل النطاق). */
export function pageSlice<T>(list: T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const cur = Math.min(Math.max(1, page), pages);
  const start = list.length ? (cur - 1) * size : 0;
  return { pages, cur, items: list.slice(start, start + size), from: list.length ? start + 1 : 0, to: Math.min(cur * size, list.length) };
}

/** YYYY/MM/DD */
export const slashDate = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");
/** YYYY/MM/DD HH:MM */
export const slashDateTime = (iso: string) => `${slashDate(iso)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ""}`;
/** HH:MM */
export const hhmm = (t: string) => (t.length >= 5 ? t.slice(0, 5) : t);
/** رقم عشري واحد: 2.0، 1.5، 0.5 */
export const dec1 = (n: number) => n.toFixed(1);

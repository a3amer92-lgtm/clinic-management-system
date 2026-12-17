/**
 * طلبات الإجازات (شاشة «الإجازات»).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات تلقائياً،
 * ولا تُحتسب هنا الأيام ولا الأرصدة: القيم تُعرض كما هي محفوظة.
 */
import { LEAVE_TYPE_CATALOG, loadLeaveTypes } from "./leaveTypesStore.ts";

const STORAGE_KEY = "clinic.hr.leaves.v1";

/** حالات الإجازة بنفس مسمياتها في الشاشة الأصلية. */
export const LEAVE_STATUSES = ["طلب", "إلغاء", "رفض", "موافقة", "تمت بالفعل", "قيد المراجعة"] as const;
/** المسميات المعروضة؛ القيم المخزنة لا تتغير حفاظاً على البيانات السابقة. */
export const STATUS_LABEL: Record<string, string> = { "موافقة": "معتمد", "رفض": "مرفوض", "إلغاء": "ملغي" };
export const isApproved = (s: unknown) => s === "موافقة" || s === "تمت بالفعل";
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export interface HrLeave {
  id: string;
  /** التاريخ (تاريخ الطلب): YYYY-MM-DD */
  requestDate: string;
  /** مدخل الطلب */
  enteredBy: string;
  /** طالب الإجازة */
  employeeId: string;
  /** اسم الموظف وقت التسجيل، يُستخدم إن لم يعد في الدليل. */
  employeeName?: string;
  /** نوع الإجازة (مثل: إجازة من الرصيد) */
  leaveType: string;
  from: string;
  to: string;
  days: number;
  balanceBefore: number;
  balanceAfter: number;
  /** الإجازة الرسمية (اسم المناسبة إن وُجدت) */
  officialHoliday: string;
  shift: string;
  reason: string;
  status: LeaveStatus;
  /** بواسطة */
  decidedBy: string;
  comment: string;
}

export interface LeaveFilters {
  leaveType: string;
  official: string;
  status: string;
  section: string;
  unit: string;
  decidedBy: string;
  employeeId: string;
  /** YYYY-MM-DD أو "" (بلا حد) — على «التاريخ». */
  from: string;
  to: string;
}

const isStatus = (s: unknown): s is LeaveStatus => (LEAVE_STATUSES as readonly string[]).includes(s as string);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const numOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : parseFloat(String(v ?? "")) || 0);

/** قراءة آمنة: تتجاهل العناصر التالفة أو بحالة غير معروفة بدل أن تكسر الشاشة. */
export function listLeaves(): HrLeave[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    const out: HrLeave[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || !isStatus(r.status) || r.deleted) continue;
      out.push({
        id: str(r.id), requestDate: str(r.requestDate), enteredBy: str(r.enteredBy),
        employeeId: str(r.employeeId), employeeName: str(r.employeeName) || undefined,
        leaveType: str(r.leaveType), from: str(r.from), to: str(r.to),
        days: numOf(r.days), balanceBefore: numOf(r.balanceBefore), balanceAfter: numOf(r.balanceAfter),
        officialHoliday: str(r.officialHoliday), shift: str(r.shift), reason: str(r.reason),
        status: r.status, decidedBy: str(r.decidedBy), comment: str(r.comment),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * تصفية الإجازات. القسم والوحدة تأتيان من كارت الموظف (orgOf)، ونطاق التاريخ على «التاريخ».
 */
export function filterLeaves(
  list: HrLeave[], f: LeaveFilters, orgOf: (employeeId: string) => { section: string; unit: string },
): HrLeave[] {
  return list.filter((l) => {
    if (f.leaveType && l.leaveType !== f.leaveType) return false;
    if (f.official && l.officialHoliday !== f.official) return false;
    if (f.status && l.status !== f.status) return false;
    if (f.decidedBy && l.decidedBy !== f.decidedBy) return false;
    if (f.employeeId && l.employeeId !== f.employeeId) return false;
    if (f.section || f.unit) {
      const o = orgOf(l.employeeId);
      if (f.section && o.section !== f.section) return false;
      if (f.unit && o.unit !== f.unit) return false;
    }
    const day = l.requestDate.slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

/**
 * تحويل الإجازات «موافقة» (ضمن المعرّفات الممررة فقط) إلى «تمت بالفعل».
 * يعمل على المصفوفة الخام ويغيّر حقل الحالة فقط: لا يمس الأرصدة ولا الأيام ولا أي سجل آخر.
 * يعيد عدد ما تغيّر، أو null عند تعذّر الحفظ.
 */
export function convertApprovedLeavesToDone(ids: ReadonlySet<string>): number | null {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"); } catch { return null; }
  if (!Array.isArray(raw)) return 0;
  let changed = 0;
  const next = raw.map((r: unknown) => {
    const m = r as Record<string, unknown> | null;
    if (m && typeof m === "object" && m.status === "موافقة" && typeof m.id === "string" && ids.has(m.id)) {
      changed++;
      return { ...m, status: "تمت بالفعل" };
    }
    return r;
  });
  if (changed === 0) return 0;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); return changed; } catch { return null; }
}

/* ====================== إضافة وتعديل الإجازات وحساب الأرصدة ====================== */

/**
 * أنواع الإجازات وسياسة الرصيد لكل نوع. هذا هو المكان الوحيد لسياسة «هل يخصم النوع من الرصيد».
 * أي نوع آخر موجود في سجلات قديمة (غير مدرج هنا) لا يمس الرصيد.
 */
/** الأنواع القديمة (سجلات سابقة) ثم الأنواع المعرّفة في شاشة «أنواع الإجازات». */
export function leaveConsumesBalance(type: string, status: LeaveStatus): boolean {
  if (status === "إلغاء" || status === "رفض") return false;
  if (type === "أجازة من الرصيد") return true;
  const def = LEAVE_TYPE_CATALOG.find((t) => t.name === type);
  return !!def && (def.id === "annual" || loadLeaveTypes().types[def.id].deductsAnnual);
}

export function availableLeaveTypes(): string[] {
  const { types } = loadLeaveTypes();
  return LEAVE_TYPE_CATALOG.filter((t) => types[t.id].available).map((t) => t.name);
}

/** حذف منطقي لطلب غير معتمد (يبقى السجل محفوظاً). */
export function deleteLeave(id: string, by: string): boolean {
  const raw = readRaw();
  const r = raw.find((x) => isLeaveRaw(x) && x.id === id) as RawItem | undefined;
  if (!r || isApproved(r.status)) return false;
  Object.assign(r, { deleted: true, deletedBy: by, deletedAt: new Date().toISOString() });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); return true; } catch { return false; }
}

/** عدد أيام الإجازة شاملاً يومَي البداية والنهاية (من تاريخ إلى تاريخ). 0 إن كان التاريخ ناقصاً أو النهاية قبل البداية. */
export function inclusiveDays(from: string, to: string): number {
  const p = (iso: string): number | null => {
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return y && m && d ? Date.UTC(y, m - 1, d) : null;
  };
  const a = p(from), b = p(to);
  if (a === null || b === null || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

/** معرّف طلب إجازة جديد: يُولَّد عند فتح النموذج فالحفظ المتكرر لا يكرر السجل. */
export const newLeaveId = () => `lv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const round2 = (n: number) => Math.round(n * 100) / 100;

type RawItem = Record<string, unknown>;
const isRec = (r: unknown): r is RawItem => !!r && typeof r === "object" && !Array.isArray(r);
const isLeaveRaw = (r: unknown): r is RawItem => isRec(r) && typeof r.id === "string" && isStatus(r.status) && !r.deleted;

/** آخر رصيد بعد مسجّل لموظف قبل الموضع beforeIndex (أو في كل السجلات إن لم يُحدد)، أو null إن لم توجد سجلات سابقة. */
export function previousBalanceAfter(employeeId: string, beforeIndex?: number): number | null {
  const raw = readRaw();
  const end = beforeIndex ?? raw.length;
  let last: number | null = null;
  for (let i = 0; i < end && i < raw.length; i++) {
    const r = raw[i];
    if (isLeaveRaw(r) && r.employeeId === employeeId) last = numOf(isApproved(r.status) ? r.balanceAfter : r.balanceBefore);
  }
  return last;
}

/** موضع سجل بالمعرّف في المصفوفة المحفوظة (-1 إن لم يوجد). */
export function indexOfLeave(id: string): number {
  return readRaw().findIndex((r) => isLeaveRaw(r) && r.id === id);
}

function readRaw(): unknown[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? p : [];
  } catch { return []; }
}

/**
 * يعيد حساب «رصيد قبل/بعد» لسجلات موظف من الموضع fromIndex فصاعداً (بترتيب التسجيل):
 * قبل = بعد السجل السابق للموظف (وللسجل الأول يبقى المُدخَل كما هو)، وبعد = قبل − الأيام إن كان السجل يستهلك الرصيد.
 * seed: رصيد افتتاحي بديل لأول سجل يُعاد حسابه إن لم يسبقه سجل (عند نقل السجل الأول لموظف آخر).
 * السجلات الأقدم لا تُمس. بهذا يؤدي تعديل أو إلغاء طلب إلى استرجاع رصيده مرة واحدة بدل الخصم مرتين.
 */
function recomputeFrom(raw: unknown[], employeeId: string, fromIndex: number, seed?: number): void {
  let running: number | null = null;
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!isLeaveRaw(r) || r.employeeId !== employeeId) continue;
    if (i < fromIndex) { running = numOf(isApproved(r.status) ? r.balanceAfter : r.balanceBefore); continue; }
    const before: number = running ?? seed ?? numOf(r.balanceBefore);
    const consumes = leaveConsumesBalance(str(r.leaveType), r.status as LeaveStatus);
    const after = consumes ? round2(before - numOf(r.days)) : before;
    r.balanceBefore = before;
    r.balanceAfter = after;
    running = isApproved(r.status) ? after : before;
  }
}

export type SaveLeaveResult = { ok: true; saved: HrLeave } | { ok: false; error: string };

/**
 * إضافة طلب إجازة أو تعديل طلب موجود (حسب id) على المصفوفة الخام المحفوظة، ثم إعادة حساب الأرصدة.
 * لا يُحذف أي سجل (الإلغاء = تغيير الحالة)، والأيام تُحسب هنا من التاريخين دائماً.
 */
export function saveLeave(input: HrLeave, by = "", workDays?: number): SaveLeaveResult {
  const raw = readRaw();
  const days = workDays ?? inclusiveDays(input.from, input.to);
  const rec: HrLeave = { ...input, days };

  const at = raw.findIndex((r) => isRec(r) && r.id === rec.id);
  const oldEmployee = at >= 0 && isLeaveRaw(raw[at]) ? str((raw[at] as RawItem).employeeId) : null;
  // إن كان السجل المعدَّل هو الأول لموظفه، نحتفظ برصيده الافتتاحي لاستخدامه إن انتقل السجل لموظف آخر.
  const oldOpening = at >= 0 && oldEmployee !== null && previousBalanceAfter(oldEmployee, at) === null
    ? numOf((raw[at] as RawItem).balanceBefore) : undefined;
  const idx = at >= 0 ? at : raw.length;
  if (isApproved(rec.status)) {
    const clash = raw.some((r) => isLeaveRaw(r) && r.id !== rec.id && r.employeeId === rec.employeeId && isApproved(r.status) && str(r.from) <= rec.to && str(r.to) >= rec.from);
    if (clash) return { ok: false, error: "توجد إجازة معتمدة متعارضة لنفس الموظف." };
    if (leaveConsumesBalance(rec.leaveType, rec.status) && (previousBalanceAfter(rec.employeeId, idx) ?? rec.balanceBefore) < days)
      return { ok: false, error: "رصيد الموظف لا يكفي لاعتماد الإجازة." };
  }
  const old = (at >= 0 ? raw[at] : {}) as RawItem;
  if (at >= 0) raw[at] = { ...(raw[at] as RawItem), ...rec };
  else raw.push({ ...rec });

  // «رصيد قبل» للسجل غير الأول يُشتق دائماً من السابق، ولا يُقبل ما أُرسل من النموذج.
  recomputeFrom(raw, rec.employeeId, idx);
  if (oldEmployee && oldEmployee !== rec.employeeId) recomputeFrom(raw, oldEmployee, idx, oldOpening);

  const done = raw[idx] as RawItem;
  done.history = [...(Array.isArray(old.history) ? old.history : []),
    { at: new Date().toISOString(), by, status: rec.status, days, before: done.balanceBefore, after: done.balanceAfter }];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); } catch { return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." }; }
  const saved = raw[idx] as RawItem;
  return { ok: true, saved: { ...rec, balanceBefore: numOf(saved.balanceBefore), balanceAfter: numOf(saved.balanceAfter) } };
}

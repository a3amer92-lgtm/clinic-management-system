/**
 * ربط الأذونات برصيد الموظف الشهري وبالمرتبات (لا مخزن جديد: نفس مخزن الأذونات وكارت الموظف وأنظمة الاستئذان).
 *
 *  - الرصيد = رصيد نظام الاستئذان المربوط بكارت الموظف (permissionCalc.monthlyAllowanceHours)، وقيمة الساعة من الكارت.
 *  - كل إضافة/تعديل/حذف يعيد توزيع رصيد شهر الموظف (والشهر/الموظف القديم عند نقل السجل) على كل أذونات ذلك الشهر
 *    ويحفظ النتيجة كلها في كتابة واحدة: الخصم والرصيد قبل/بعد والساعات الزائدة. فلا يُحتسب إذن مرتين ولا يبقى خصم يتيم.
 *  - الشهر الذي له مسير رواتب معتمد مقفل: لا يُعدَّل ولا يُحذف منه (نفس منع «الإجازات الرسمية») بدل تعديل المرتب المعتمد بصمت.
 *  - المأموريات خارج الرصيد والخصم تماماً.
 */
import { loadCardData } from "./employeeCardStore";
import { isPayrollMonthLocked } from "./officialHolidaysStore";
import { allocateMonth, isCountedPermission, monthlyAllowanceHours } from "./permissionCalc";
import {
  STATUS_CANCELLED, STATUS_REJECTED, TYPE_PERMISSION, allowedStatusTargets, applyPermissionChanges, listPermissionRequests, type PermissionRequest,
} from "./permissionRequestsStore";
import { listPermissionSystems, type PermissionSystem } from "./permissionSystemsStore";
import { parseAmount } from "./salaryCalc";
import { hasFullAdvanceAccess } from "./advanceRequestPermissions";

export interface EmployeePermissionContext {
  system: PermissionSystem | undefined;
  /** رصيد الشهر بالساعات؛ null = غير معروف (لا نظام أو اسم مخصص). */
  allowance: number | null;
  /** قيمة الساعة من كارت الموظف؛ null = غير مسجلة. */
  hourlyRate: number | null;
}

export type ContextResolver = (employeeId: string) => EmployeePermissionContext;
export type LockFn = (year: number, month: number) => boolean;

/** نظام الاستئذان وقيمة الساعة من كارت الموظف (المصدر الوحيد لهما). */
export const employeePermissionContext: ContextResolver = (employeeId) => {
  const card = loadCardData(employeeId);
  const system = listPermissionSystems().find((s) => (card.permissionSystemId ? s.id === card.permissionSystemId : !!card.permissionSystem && s.name === card.permissionSystem));
  const rate = parseAmount(card.hourlyRate ?? "");
  return { system, allowance: monthlyAllowanceHours(system), hourlyRate: Number.isFinite(rate) && rate > 0 ? rate : null };
};

export type LedgerResult = { ok: true } | { ok: false; error: string };

const monthOf = (date: string) => date.slice(0, 7);
const lockMessage = (month: string) => `لا يمكن تعديل أذونات شهر ${Number(month.slice(5, 7))}/${month.slice(0, 4)}: يوجد مسير رواتب معتمد لهذا الشهر.`;
const noRate = "قيمة الساعة غير مسجلة في كارت الموظف، ولا يمكن إعادة احتساب خصم الساعات الزائدة عن الرصيد.";

interface MonthKey { employeeId: string; month: string }
const keyStr = (k: MonthKey) => `${k.employeeId}|${k.month}`;

/** إعادة توزيع رصيد شهر موظف على سجلاته الحالية؛ يعيد السجلات التي تغيّرت قيمها فقط. */
function recalcMonth(list: readonly PermissionRequest[], k: MonthKey, resolve: ContextResolver): { ok: true; changed: PermissionRequest[] } | { ok: false; error: string } {
  const mine = list.filter((r) => r.employeeId === k.employeeId && monthOf(r.permissionDate) === k.month && isCountedPermission(r));
  if (mine.length === 0) return { ok: true, changed: [] };
  const ctx = resolve(k.employeeId);
  const a = allocateMonth(mine.map((r) => ({ enteredAt: r.enteredAt, id: r.id, hours: r.hours })), ctx.allowance, ctx.hourlyRate);
  if (a.needsRate) return { ok: false, error: noRate };
  const changed: PermissionRequest[] = [];
  mine.forEach((r, i) => {
    const row = a.rows[i];
    if (r.deduction !== row.deduction || r.balanceBefore !== row.balanceBefore || r.balanceAfter !== row.balanceAfter || r.excessHours !== row.excess) {
      changed.push({ ...r, deduction: row.deduction, balanceBefore: row.balanceBefore, balanceAfter: row.balanceAfter, excessHours: row.excess });
    }
  });
  return { ok: true, changed };
}

function recalcAll(list: readonly PermissionRequest[], keys: MonthKey[], resolve: ContextResolver): { ok: true; changed: Map<string, PermissionRequest> } | { ok: false; error: string } {
  const changed = new Map<string, PermissionRequest>();
  const seen = new Set<string>();
  for (const k of keys) {
    if (seen.has(keyStr(k))) continue;
    seen.add(keyStr(k));
    const res = recalcMonth(list, k, resolve);
    if (!res.ok) return res;
    for (const c of res.changed) changed.set(c.id, c);
  }
  return { ok: true, changed };
}

export interface LedgerOptions { resolve?: ContextResolver; isLocked?: LockFn; list?: readonly PermissionRequest[] }

const lockedMonths = (months: string[], isLocked: LockFn): string | null => {
  for (const m of months) if (isLocked(Number(m.slice(0, 4)), Number(m.slice(5, 7)))) return m;
  return null;
};

/**
 * إضافة (mode=add) أو تعديل (mode=edit) إذن أو مأمورية، مع إعادة احتساب رصيد وخصومات الشهر (والشهر القديم عند نقل التاريخ/الموظف).
 * القيم المحسوبة في rec (الخصم/الرصيد) تُستبدل بنتيجة التوزيع النهائية للشهر.
 */
export function savePermissionRecord(rec: PermissionRequest, mode: "add" | "edit", by: string, o: LedgerOptions = {}): LedgerResult {
  const resolve = o.resolve ?? employeePermissionContext;
  const isLocked = o.isLocked ?? isPayrollMonthLocked;
  const current = o.list ?? listPermissionRequests();
  const original = current.find((r) => r.id === rec.id);
  if (mode === "add" && original) return { ok: false, error: "تم حفظ هذا السجل بالفعل." };
  if (mode === "edit" && !original) return { ok: false, error: "السجل غير موجود (ربما حُذف)." };

  const months = [monthOf(rec.permissionDate), ...(original ? [monthOf(original.permissionDate)] : [])];
  const locked = lockedMonths(months, isLocked);
  if (locked) return { ok: false, error: lockMessage(locked) };

  const next = [...current.filter((r) => r.id !== rec.id), rec];
  const keys: MonthKey[] = [{ employeeId: rec.employeeId, month: monthOf(rec.permissionDate) }];
  if (original) keys.push({ employeeId: original.employeeId, month: monthOf(original.permissionDate) });
  const res = recalcAll(next, keys, resolve);
  if (!res.ok) return res;

  // المأمورية لا رصيد لها ولا خصم.
  const base: PermissionRequest = rec.permissionType === TYPE_PERMISSION ? rec : { ...rec, deduction: 0, excessHours: undefined };
  const self = res.changed.get(rec.id) ?? base;
  const upserts = [self, ...[...res.changed.values()].filter((r) => r.id !== rec.id)];
  if (!applyPermissionChanges({ upserts, deletes: [], by })) return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
  return { ok: true };
}

export interface StatusActor { username: string; role: string }

/**
 * تغيير حالة إذن/مأمورية (موافقة / رفض / إلغاء / تم بالفعل) بنفس سياسة طلبات السلف: الاعتماد للموارد البشرية ومدير النظام،
 * والتحقق من الصلاحية ومن الحالة السابقة هنا (داخل الدالة) لا في الأزرار فقط، فلا يتكرر التحويل ولا يتخطى مرحلة.
 * الرفض والإلغاء يُحرّران الرصيد: يُعاد توزيع رصيد شهر الموظف على بقية أذونات الشهر، ويُصفَّر خصم السجل نفسه.
 * الشهر ذو المسير المعتمد مقفل.
 */
export function setPermissionStatus(id: string, status: string, actor: StatusActor, o: LedgerOptions = {}): LedgerResult {
  const resolve = o.resolve ?? employeePermissionContext;
  const isLocked = o.isLocked ?? isPayrollMonthLocked;
  const current = o.list ?? listPermissionRequests();
  const rec = current.find((r) => r.id === id);
  if (!rec) return { ok: false, error: "السجل غير موجود (ربما حُذف)." };
  const canDecide = hasFullAdvanceAccess(actor.role);
  const targets = allowedStatusTargets(rec.status, canDecide, rec.enteredBy === actor.username);
  if (rec.status === status) return { ok: false, error: `السجل بحالة «${status}» بالفعل.` };
  if (!targets.includes(status)) {
    return { ok: false, error: !canDecide && status !== STATUS_CANCELLED ? "الاعتماد والرفض للموارد البشرية ومدير النظام فقط." : `لا يمكن تحويل السجل من «${rec.status}» إلى «${status}».` };
  }
  const month = monthOf(rec.permissionDate);
  if (lockedMonths([month], isLocked)) return { ok: false, error: lockMessage(month) };

  const released = status === STATUS_REJECTED || status === STATUS_CANCELLED;
  const updated: PermissionRequest = {
    ...rec, status, statusBy: actor.username, statusAt: new Date().toISOString(),
    ...(released ? { deduction: 0, excessHours: rec.permissionType === TYPE_PERMISSION ? 0 : undefined, balanceAfter: rec.balanceBefore } : {}),
  };
  const next = current.map((r) => (r.id === id ? updated : r));
  const res = recalcAll(next, [{ employeeId: rec.employeeId, month }], resolve);
  if (!res.ok) return res;
  const upserts = [res.changed.get(id) ?? updated, ...[...res.changed.values()].filter((r) => r.id !== id)];
  if (!applyPermissionChanges({ upserts, deletes: [], by: actor.username })) return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
  return { ok: true };
}

export interface DeleteResult { deleted: number; blocked: number; error?: string }

/** حذف ناعم مع إعادة احتساب أشهر الموظفين المتأثرة. الأشهر ذات المسير المعتمد لا يُحذف منها. */
export function deletePermissionRecords(ids: readonly string[], by: string, o: LedgerOptions = {}): DeleteResult {
  const resolve = o.resolve ?? employeePermissionContext;
  const isLocked = o.isLocked ?? isPayrollMonthLocked;
  const current = o.list ?? listPermissionRequests();
  const targets = current.filter((r) => ids.includes(r.id));
  if (targets.length === 0) return { deleted: 0, blocked: 0 };
  const allowed = targets.filter((r) => !lockedMonths([monthOf(r.permissionDate)], isLocked));
  const blocked = targets.length - allowed.length;
  if (allowed.length === 0) return { deleted: 0, blocked, error: lockMessage(monthOf(targets[0].permissionDate)) };

  const gone = new Set(allowed.map((r) => r.id));
  const next = current.filter((r) => !gone.has(r.id));
  const res = recalcAll(next, allowed.map((r) => ({ employeeId: r.employeeId, month: monthOf(r.permissionDate) })), resolve);
  if (!res.ok) return { deleted: 0, blocked, error: res.error };
  if (!applyPermissionChanges({ upserts: [...res.changed.values()], deletes: [...gone], by })) return { deleted: 0, blocked, error: "تعذّر الحذف (مساحة التخزين غير متاحة)." };
  return { deleted: allowed.length, blocked, error: blocked > 0 ? lockMessage(monthOf(targets.find((r) => !gone.has(r.id))!.permissionDate)) : undefined };
}

/**
 * طلبات السلف: دورة (تقديم → مراجعة HR → موافقة/رفض → صرف).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. الطلب ليس سلفة: لا يدخل في «السلف» ولا يُنشأ له قسط إلا عند «الصرف»،
 * وعندها يُنشأ سجل في نفس مخزن السلف (advancesStore) بنفس بنيته، مرتبطاً بالطلب عبر requestId — فلا يوجد نظام تخزين موازٍ.
 * كل دالة تحوّل الحالة تتحقق من الصلاحية ومن الحالة السابقة داخل المخزن نفسه (لا تكتفي بإخفاء الأزرار)،
 * وتعيد قراءة السجل قبل الكتابة، فالضغط المتكرر على «اعتماد/صرف» لا ينتج إلا تحوّلاً واحداً وسلفة واحدة.
 */
import { listEmployees } from "./employeeDirectory";
import {
  MAX_INSTALLMENTS, buildInstallments, listAdvances, newAdvanceId, nextSeq, nowIso, parseMoney, saveAdvance, type Advance,
} from "./advancesStore";
import { advanceRequestPermissions, effectiveEmployeeId, type AdvanceActor } from "./advanceRequestPermissions";

export const ADVANCE_REQUESTS_KEY = "clinic.hr.advanceRequests.v1";

export type RequestStatus = "pending" | "approved" | "rejected" | "disbursed" | "cancelled";
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "قيد المراجعة", approved: "تمت الموافقة", rejected: "مرفوض", disbursed: "تم الصرف", cancelled: "ملغي",
};
export type RequestAction = "submitted" | "edited" | "approved" | "rejected" | "disbursed" | "cancelled";
export const REQUEST_ACTION_LABEL: Record<RequestAction, string> = {
  submitted: "تقديم الطلب", edited: "تعديل الطلب", approved: "الموافقة", rejected: "الرفض", disbursed: "تسجيل الصرف", cancelled: "الإلغاء",
};

export interface RequestEvent { at: string; by: string; action: RequestAction; detail: string }
export interface RequestApproval { by: string; at: string; amount: number; count: number; value: number; notes: string }
export interface RequestRejection { by: string; at: string; reason: string }
export interface RequestCancellation { by: string; at: string }
export interface RequestDisbursement { by: string; at: string; advanceId: string; startYear: number; startMonth: number; bank: string }

export interface AdvanceRequest {
  id: string;
  /** رقم الطلب: تصاعدي لا يُعاد استخدامه. */
  seq: number;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  /** تاريخ تقديم الطلب YYYY-MM-DD */
  requestDate: string;
  amount: number;
  proposedCount: number;
  proposedValue: number;
  notes: string;
  status: RequestStatus;
  createdBy: string;
  createdAt: string;
  approval?: RequestApproval;
  rejection?: RequestRejection;
  disbursement?: RequestDisbursement;
  cancellation?: RequestCancellation;
  events: RequestEvent[];
}

export interface RequestInput { employeeId: string; amount: string; count: string; notes: string }
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/* ---------- حسابات / تحقق ---------- */

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** قيمة القسط المعتاد (الأقساط متساوية والفرق في الأخير) لمبلغ وعدد معيّنين. */
export const installmentValue = (amount: number, count: number): number =>
  buildInstallments(amount, count, 2000, 1, () => "x")[0].due;

/** عدد الأقساط اللازم لقيمة قسط معيّنة (للإدخال بقيمة القسط بدل العدد). */
export const countForValue = (amount: number, value: number): number | null =>
  value > 0 && amount > 0 ? Math.min(MAX_INSTALLMENTS, Math.max(1, Math.ceil(Math.round(amount * 100) / Math.round(value * 100)))) : null;

function parseCount(raw: string, amount: number): { count: number } | { error: string } {
  const c = Number(raw);
  if (!Number.isInteger(c) || c < 1 || c > MAX_INSTALLMENTS) return { error: `عدد الأقساط من 1 إلى ${MAX_INSTALLMENTS}.` };
  if (Math.round(amount * 100) < c) return { error: "قيمة القسط أقل من قرش واحد." };
  return { count: c };
}

/* ---------- التخزين ---------- */

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const STATUSES: RequestStatus[] = ["pending", "approved", "rejected", "disbursed", "cancelled"];

function readRaw(): Record<string, unknown>[] {
  try {
    const p = JSON.parse(localStorage.getItem(ADVANCE_REQUESTS_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? (p as Record<string, unknown>[]).filter((x) => !!x && typeof x === "object") : [];
  } catch { return []; }
}
function writeRaw(raw: unknown[]): boolean {
  try { localStorage.setItem(ADVANCE_REQUESTS_KEY, JSON.stringify(raw)); return true; } catch { return false; }
}
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

function parse(r: Record<string, unknown>): AdvanceRequest | null {
  const status = STATUSES.find((s) => s === r.status);
  if (!str(r.id) || !status) return null;
  const ap = obj(r.approval), rj = obj(r.rejection), ds = obj(r.disbursement), cn = obj(r.cancellation);
  return {
    id: str(r.id), seq: num(r.seq), employeeId: str(r.employeeId), employeeName: str(r.employeeName), employeeCode: str(r.employeeCode),
    requestDate: str(r.requestDate), amount: num(r.amount), proposedCount: num(r.proposedCount),
    proposedValue: num(r.proposedValue), notes: str(r.notes), status, createdBy: str(r.createdBy), createdAt: str(r.createdAt),
    ...(ap ? { approval: { by: str(ap.by), at: str(ap.at), amount: num(ap.amount), count: num(ap.count), value: num(ap.value), notes: str(ap.notes) } } : {}),
    ...(rj ? { rejection: { by: str(rj.by), at: str(rj.at), reason: str(rj.reason) } } : {}),
    ...(ds ? { disbursement: { by: str(ds.by), at: str(ds.at), advanceId: str(ds.advanceId), startYear: num(ds.startYear), startMonth: num(ds.startMonth), bank: str(ds.bank) } } : {}),
    ...(cn ? { cancellation: { by: str(cn.by), at: str(cn.at) } } : {}),
    events: (Array.isArray(r.events) ? (r.events as Record<string, unknown>[]) : []).map((e) => ({
      at: str(e.at), by: str(e.by), action: (str(e.action) as RequestAction), detail: str(e.detail),
    })),
  };
}

function allRequests(): AdvanceRequest[] {
  return readRaw().map(parse).filter((x): x is AdvanceRequest => x !== null).sort((a, b) => a.seq - b.seq);
}

const newRequestId = () => `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const nextRequestSeq = () => readRaw().reduce((m, r) => Math.max(m, num(r.seq)), 0) + 1;

/** هل الطلب يخص الممثّل؟ (HR يرى الكل، غيره طلباته فقط). */
export function canSeeRequest(actor: AdvanceActor, r: Pick<AdvanceRequest, "employeeId">): boolean {
  if (advanceRequestPermissions(actor.role).viewAll) return true;
  const mine = effectiveEmployeeId(actor);
  return !!mine && r.employeeId === mine;
}

/** الطلبات المسموح للممثّل برؤيتها فقط. */
export function listRequests(actor: AdvanceActor): AdvanceRequest[] {
  return allRequests().filter((r) => canSeeRequest(actor, r));
}
export function getRequest(actor: AdvanceActor, id: string): AdvanceRequest | null {
  const r = allRequests().find((x) => x.id === id);
  return r && canSeeRequest(actor, r) ? r : null;
}

/** تحوّل واحد على سجل واحد: يعيد قراءته طازجاً، ويتحقق، ثم يكتب. */
function mutate(id: string, apply: (cur: AdvanceRequest) => Result<AdvanceRequest>): Result<AdvanceRequest> {
  const raw = readRaw();
  const at = raw.findIndex((x) => x.id === id);
  const cur = at >= 0 ? parse(raw[at]) : null;
  if (!cur) return fail("الطلب غير موجود.");
  const next = apply(cur);
  if (!next.ok) return next;
  raw[at] = { ...raw[at], ...(next.value as unknown as Record<string, unknown>) };
  return writeRaw(raw) ? next : fail("تعذّر الحفظ (مساحة التخزين غير متاحة).");
}

const ev = (by: string, action: RequestAction, detail: string, now: Date): RequestEvent => ({ at: nowIso(now), by, action, detail });
const money = (n: number) => n.toFixed(2);

/* ---------- تقديم وتعديل ---------- */

type Validated = { amount: number; count: number; value: number; notes: string };
function validateInput(i: RequestInput): Result<Validated> {
  const amount = parseMoney(i.amount);
  if (amount === null || amount <= 0) return fail("أدخل مبلغاً صحيحاً أكبر من صفر (حتى منزلتين عشريتين).");
  const c = parseCount(i.count, amount);
  if ("error" in c) return fail(c.error);
  return { ok: true, value: { amount, count: c.count, value: installmentValue(amount, c.count), notes: i.notes.trim() } };
}

export function submitRequest(actor: AdvanceActor, input: RequestInput, now: Date = new Date()): Result<AdvanceRequest> {
  if (!advanceRequestPermissions(actor.role).submit) return fail("ليست لديك صلاحية تقديم طلب سلفة.");
  const emp = listEmployees().find((e) => e.id === input.employeeId);
  if (!emp) return fail("اختر الموظف.");
  // عند وجود ربط حقيقي بين الحساب والموظف لا يُقبل طلب باسم غيره.
  if (actor.employeeId && actor.employeeId !== emp.id) return fail("لا يمكن تقديم طلب باسم موظف آخر.");
  const v = validateInput(input);
  if (!v.ok) return v;
  const req: AdvanceRequest = {
    id: newRequestId(), seq: nextRequestSeq(), employeeId: emp.id, employeeName: emp.name, employeeCode: emp.zkCode,
    requestDate: isoDate(now), amount: v.value.amount, proposedCount: v.value.count, proposedValue: v.value.value,
    notes: v.value.notes, status: "pending", createdBy: actor.name || actor.username, createdAt: nowIso(now),
    events: [ev(actor.name || actor.username, "submitted", `المبلغ ${money(v.value.amount)} — ${v.value.count} قسط`, now)],
  };
  const raw = readRaw();
  raw.push(req as unknown as Record<string, unknown>);
  return writeRaw(raw) ? { ok: true, value: req } : fail("تعذّر الحفظ (مساحة التخزين غير متاحة).");
}

/** تعديل صاحب الطلب لطلبه وهو «قيد المراجعة» فقط؛ بعد الموافقة أو الرفض أو الصرف يُمنع. */
export function editRequest(actor: AdvanceActor, id: string, input: RequestInput, now: Date = new Date()): Result<AdvanceRequest> {
  const v = validateInput(input);
  if (!v.ok) return v;
  return mutate(id, (cur) => {
    const mine = effectiveEmployeeId(actor);
    if (!mine || cur.employeeId !== mine) return fail("لا يمكنك تعديل طلب لا يخصك.");
    if (cur.status !== "pending") return fail("لا يمكن تعديل الطلب بعد الموافقة عليه أو رفضه.");
    return { ok: true, value: {
      ...cur, amount: v.value.amount, proposedCount: v.value.count, proposedValue: v.value.value, notes: v.value.notes,
      events: [...cur.events, ev(actor.name || actor.username, "edited", `المبلغ ${money(v.value.amount)} — ${v.value.count} قسط`, now)],
    } };
  });
}

/* ---------- إجراءات HR ---------- */

export interface ApproveInput { amount: string; count: string; notes: string }

export function approveRequest(actor: AdvanceActor, id: string, input: ApproveInput, now: Date = new Date()): Result<AdvanceRequest> {
  if (!advanceRequestPermissions(actor.role).review) return fail("الموافقة على طلبات السلف من صلاحية الموارد البشرية ومدير النظام فقط.");
  return mutate(id, (cur) => {
    if (cur.status !== "pending") return fail("تمت معالجة هذا الطلب مسبقاً ولا يمكن اعتماده مرة أخرى.");
    const amount = parseMoney(input.amount);
    if (amount === null || amount <= 0) return fail("أدخل مبلغاً معتمداً صحيحاً أكبر من صفر.");
    if (amount > cur.amount) return fail("المبلغ المعتمد لا يتجاوز المبلغ المطلوب.");
    const c = parseCount(input.count, amount);
    if ("error" in c) return fail(c.error);
    const by = actor.name || actor.username;
    const value = installmentValue(amount, c.count);
    return { ok: true, value: {
      ...cur, status: "approved",
      approval: { by, at: nowIso(now), amount, count: c.count, value, notes: input.notes.trim() },
      events: [...cur.events, ev(by, "approved", `معتمد ${money(amount)} — ${c.count} قسط × ${money(value)}`, now)],
    } };
  });
}

export function rejectRequest(actor: AdvanceActor, id: string, reason: string, now: Date = new Date()): Result<AdvanceRequest> {
  if (!advanceRequestPermissions(actor.role).review) return fail("رفض طلبات السلف من صلاحية الموارد البشرية ومدير النظام فقط.");
  if (!reason.trim()) return fail("سبب الرفض مطلوب.");
  return mutate(id, (cur) => {
    if (cur.status !== "pending") return fail("تمت معالجة هذا الطلب مسبقاً ولا يمكن رفضه.");
    const by = actor.name || actor.username;
    return { ok: true, value: {
      ...cur, status: "rejected", rejection: { by, at: nowIso(now), reason: reason.trim() },
      events: [...cur.events, ev(by, "rejected", reason.trim(), now)],
    } };
  });
}

/**
 * إلغاء طلب لم يُصرف بعد: HR (قيد المراجعة أو بعد الموافقة وقبل الصرف) أو صاحب الطلب وهو قيد المراجعة فقط.
 * لا يُلغى طلب مصروف (له سلفة وأقساط) ولا مرفوض/ملغي مسبقاً.
 */
export function cancelRequest(actor: AdvanceActor, id: string, now: Date = new Date()): Result<AdvanceRequest> {
  const hr = advanceRequestPermissions(actor.role).review;
  return mutate(id, (cur) => {
    const owner = !!effectiveEmployeeId(actor) && cur.employeeId === effectiveEmployeeId(actor);
    if (!hr && !owner) return fail("لا يمكنك إلغاء هذا الطلب.");
    if (cur.status === "disbursed") return fail("لا يمكن إلغاء طلب تم صرفه.");
    if (cur.status === "rejected" || cur.status === "cancelled") return fail("تمت معالجة هذا الطلب مسبقاً ولا يمكن إلغاؤه.");
    if (cur.status === "approved" && !hr) return fail("إلغاء طلب تمت الموافقة عليه من صلاحية الموارد البشرية ومدير النظام فقط.");
    const by = actor.name || actor.username;
    return { ok: true, value: { ...cur, status: "cancelled", cancellation: { by, at: nowIso(now) }, events: [...cur.events, ev(by, "cancelled", "", now)] } };
  });
}

export interface DisburseInput { startMonth: string; startYear: string; bank: string }

/**
 * الصرف: يُنشئ سجل السلفة وجدول الأقساط في مخزن السلف مرة واحدة فقط لكل طلب (requestId).
 * إن وُجدت سلفة للطلب (ضغط مكرر أو فشل كتابة سابق بعد إنشائها) تُربط ولا تُنشأ ثانية.
 */
export function disburseRequest(actor: AdvanceActor, id: string, input: DisburseInput, now: Date = new Date()): Result<AdvanceRequest> {
  if (!advanceRequestPermissions(actor.role).disburse) return fail("تسجيل صرف السلفة من صلاحية الموارد البشرية ومدير النظام فقط.");
  const m = Number(input.startMonth), y = Number(input.startYear);
  if (!Number.isInteger(m) || m < 1 || m > 12) return fail("شهر القسط الأول غير صحيح.");
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return fail("سنة القسط الأول غير صحيحة.");
  const cur = allRequests().find((r) => r.id === id);
  if (!cur) return fail("الطلب غير موجود.");
  const existing = listAdvances().find((a) => a.requestId === id);
  if (cur.status === "disbursed") return fail("تم صرف هذا الطلب مسبقاً.");
  if (cur.status !== "approved" || !cur.approval) return fail(cur.status === "rejected" ? "لا يمكن صرف طلب مرفوض." : cur.status === "cancelled" ? "لا يمكن صرف طلب ملغي." : "لا يمكن الصرف قبل الموافقة على الطلب.");
  const ap = cur.approval;
  const by = actor.name || actor.username;
  let advance: Advance | undefined = existing;
  if (!advance) {
    const emp = listEmployees().find((e) => e.id === cur.employeeId);
    advance = {
      id: newAdvanceId(), seq: nextSeq(), createdBy: by, createdAt: nowIso(now), employeeId: cur.employeeId,
      employeeName: emp?.name ?? cur.employeeName, employeeCode: emp?.zkCode ?? cur.employeeCode, amount: ap.amount,
      advanceDate: isoDate(now), payDate: isoDate(now), payTime: nowIso(now).slice(11, 16), bank: input.bank.trim(),
      notes: `طلب سلفة رقم ${cur.seq}${ap.notes ? ` — ${ap.notes}` : ""}`,
      installments: buildInstallments(ap.amount, ap.count, y, m, () => `${newAdvanceId()}-i`), payments: [], requestId: cur.id,
    };
    if (!saveAdvance(advance)) return fail("تعذّر الحفظ (مساحة التخزين غير متاحة).");
  }
  const advanceId = advance.id;
  return mutate(id, (c2) => {
    if (c2.status !== "approved") return fail("تم صرف هذا الطلب مسبقاً.");
    return { ok: true, value: {
      ...c2, status: "disbursed",
      disbursement: { by, at: nowIso(now), advanceId, startYear: y, startMonth: m, bank: input.bank.trim() },
      events: [...c2.events, ev(by, "disbursed", `سلفة رقم ${advance!.seq} — ${ap.count} قسط`, now)],
    } };
  });
}

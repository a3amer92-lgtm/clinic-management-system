/**
 * سلف الموظفين (شاشة «السلف»).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات تلقائياً.
 * الأقساط تُخزَّن بقيمتها المطلوبة فقط، أما «المدفوع» و«المتبقي» وحالة السلفة فتُحسب دائماً من سجل السداد (payments)،
 * فلا توجد قيمة ثابتة يمكن أن تختلف عن مجموع العمليات. لا ربط بالرواتب في هذه المرحلة.
 */
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";

const STORAGE_KEY = "clinic.hr.advances.v1";

export interface AdvanceInstallment { id: string; year: number; month: number; due: number }
export interface AdvancePayment { id: string; installmentId: string; amount: number; at: string; by: string }

export interface Advance {
  id: string;
  /** مسلسل تصاعدي لا يُعاد استخدامه حتى بعد الحذف. */
  seq: number;
  createdBy: string;
  /** تاريخ ووقت الإنشاء: YYYY-MM-DDTHH:mm */
  createdAt: string;
  employeeId: string;
  /** اسم/كود الموظف وقت التسجيل، يُستخدم إن لم يعد في الدليل. */
  employeeName: string;
  employeeCode: string;
  amount: number;
  /** تاريخ السلفة YYYY-MM-DD */
  advanceDate: string;
  /** تاريخ ووقت الصرف */
  payDate: string;
  payTime: string;
  bank: string;
  notes: string;
  installments: AdvanceInstallment[];
  payments: AdvancePayment[];
  /** معرّف طلب السلفة الذي أنشأ هذا السجل (السلف القديمة المسجلة مباشرة بلا طلب: غير موجود). */
  requestId?: string;
}

export type AdvanceStatus = "pending" | "disbursed" | "due" | "closed";
export const ADVANCE_STATUS_LABEL: Record<AdvanceStatus, string> = {
  pending: "قيد الصرف", disbursed: "تم الصرف", due: "مستحقة", closed: "مغلقة",
};
export type InstallmentState = "paid" | "partial" | "unpaid";
export const MONTH_NAMES = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const MAX_INSTALLMENTS = 60;

/* ---------- حسابات (دوال نقية) ---------- */

/** تقريب لأقرب قرش لتفادي أخطاء الفاصلة العائمة. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** مبلغ صارم: أرقام (عربية/إنجليزية) وفاصلة عشرية واحدة بحد أقصى منزلتين. null إن لم يكن صالحاً. */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫]/g, ".").replace(/[٬,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? round2(n) : null;
}

export const paidOfInstallment = (a: Advance, instId: string) =>
  round2(a.payments.filter((p) => p.installmentId === instId).reduce((s, p) => s + p.amount, 0));
export const remainingOfInstallment = (a: Advance, inst: AdvanceInstallment) => round2(inst.due - paidOfInstallment(a, inst.id));
export const totalPaid = (a: Advance) => round2(a.payments.reduce((s, p) => s + p.amount, 0));
/** المتبقي من السلفة = مبلغ السلفة − إجمالي المبالغ المسددة. */
export const remainingOfAdvance = (a: Advance) => round2(a.amount - totalPaid(a));

export function installmentState(a: Advance, inst: AdvanceInstallment): InstallmentState {
  const paid = paidOfInstallment(a, inst.id);
  if (paid <= 0) return "unpaid";
  return remainingOfInstallment(a, inst) <= 0 ? "paid" : "partial";
}

/** هل تاريخ/وقت الصرف قد حان؟ */
export function isDisbursed(a: Pick<Advance, "payDate" | "payTime">, now: Date = new Date()): boolean {
  const t = new Date(`${a.payDate}T${a.payTime || "00:00"}:00`).getTime();
  return Number.isFinite(t) && t <= now.getTime();
}

/**
 * حالة السلفة تُشتق من البيانات:
 * قيد الصرف: لم يحن موعد الصرف بعد | مغلقة: سُدِّد كامل المبلغ |
 * مستحقة: صُرفت ويوجد قسط حلّ شهره (أو مضى) ولم يُسدَّد بالكامل | تم الصرف: صُرفت ولا متأخرات.
 */
export function advanceStatus(a: Advance, now: Date = new Date()): AdvanceStatus {
  if (!isDisbursed(a, now)) return "pending";
  if (remainingOfAdvance(a) <= 0) return "closed";
  const ym = now.getFullYear() * 12 + now.getMonth();
  const overdue = a.installments.some((i) => i.year * 12 + (i.month - 1) <= ym && remainingOfInstallment(a, i) > 0);
  return overdue ? "due" : "disbursed";
}

/** توزيع المبلغ على أقساط متساوية بالقرش، والفرق الناتج عن التقريب يُضاف لآخر قسط. */
export function buildInstallments(amount: number, count: number, startYear: number, startMonth: number, newId: () => string): AdvanceInstallment[] {
  const cents = Math.round(amount * 100);
  const base = Math.floor(cents / count);
  const out: AdvanceInstallment[] = [];
  for (let i = 0; i < count; i++) {
    const idx = startYear * 12 + (startMonth - 1) + i;
    const due = (i === count - 1 ? cents - base * (count - 1) : base) / 100;
    out.push({ id: newId(), year: Math.floor(idx / 12), month: (idx % 12) + 1, due });
  }
  return out;
}

/* ---------- التحقق ---------- */

export interface AdvanceInput {
  employeeId: string; amount: string; advanceDate: string; payDate: string; payTime: string;
  bank: string; notes: string; installmentsCount: string; startMonth: string; startYear: string;
}
export type AdvanceErrors = Partial<Record<keyof AdvanceInput, string>>;

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime());
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function validateAdvanceInput(i: AdvanceInput): AdvanceErrors {
  const e: AdvanceErrors = {};
  if (!i.employeeId) e.employeeId = "اختر الموظف.";
  const amt = parseMoney(i.amount);
  if (amt === null || amt <= 0) e.amount = "أدخل مبلغاً صحيحاً أكبر من صفر (حتى منزلتين عشريتين).";
  if (!isIsoDate(i.advanceDate)) e.advanceDate = "أدخل تاريخ السلفة.";
  if (!isIsoDate(i.payDate)) e.payDate = "أدخل تاريخ الصرف.";
  else if (isIsoDate(i.advanceDate) && i.payDate < i.advanceDate) e.payDate = "تاريخ الصرف لا يسبق تاريخ السلفة.";
  if (!isTime(i.payTime)) e.payTime = "أدخل وقت الصرف.";
  const cnt = Number(i.installmentsCount);
  if (!Number.isInteger(cnt) || cnt < 1 || cnt > MAX_INSTALLMENTS) e.installmentsCount = `عدد الأقساط من 1 إلى ${MAX_INSTALLMENTS}.`;
  else if (amt !== null && amt > 0 && Math.round(amt * 100) < cnt) e.installmentsCount = "قيمة القسط أقل من قرش واحد.";
  const m = Number(i.startMonth), y = Number(i.startYear);
  if (!Number.isInteger(m) || m < 1 || m > 12) e.startMonth = "شهر غير صحيح.";
  if (!Number.isInteger(y) || y < 2000 || y > 2100) e.startYear = "سنة غير صحيحة.";
  return e;
}

export type PaymentCheck = { ok: true; amount: number } | { ok: false; error: string };
/** فحص سداد قسط: موجب، لا يتجاوز المتبقي من القسط ولا من السلفة، والسلفة مصروفة. */
export function checkPayment(a: Advance, installmentId: string, raw: string, now: Date = new Date()): PaymentCheck {
  const inst = a.installments.find((i) => i.id === installmentId);
  if (!inst) return { ok: false, error: "القسط غير موجود." };
  if (!isDisbursed(a, now)) return { ok: false, error: "السلفة قيد الصرف ولا يمكن تسجيل سداد قبل موعد الصرف." };
  const amount = parseMoney(raw);
  if (amount === null || amount <= 0) return { ok: false, error: "أدخل مبلغ سداد صحيحاً أكبر من صفر." };
  const instLeft = remainingOfInstallment(a, inst);
  if (instLeft <= 0) return { ok: false, error: "هذا القسط مسدد بالكامل." };
  if (amount > instLeft) return { ok: false, error: `المبلغ يتجاوز المتبقي من القسط (${instLeft.toFixed(2)}).` };
  if (amount > remainingOfAdvance(a)) return { ok: false, error: "المبلغ يتجاوز الرصيد المتبقي من السلفة." };
  return { ok: true, amount };
}

/* ---------- ترشيح ---------- */

export interface AdvanceFilters { query: string; status: "" | AdvanceStatus; from: string; to: string }
export const EMPTY_ADVANCE_FILTERS: AdvanceFilters = { query: "", status: "", from: "", to: "" };

/** بحث بالكود أو الاسم (جزئي، يتجاهل التشكيل/الهمزات) + الحالة + نطاق تاريخ السلفة (شامل الطرفين). */
export function filterAdvances(list: Advance[], f: AdvanceFilters, now: Date = new Date()): Advance[] {
  const q = normalizeArabic(f.query);
  return list.filter((a) => {
    if (q && !normalizeArabic(a.employeeName).includes(q) && !normalizeArabic(a.employeeCode).includes(q)) return false;
    if (f.status && advanceStatus(a, now) !== f.status) return false;
    if (f.from && a.advanceDate < f.from) return false;
    if (f.to && a.advanceDate > f.to) return false;
    return true;
  });
}

/* ---------- التخزين ---------- */

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function readRaw(): Record<string, unknown>[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? (p as Record<string, unknown>[]).filter((x) => !!x && typeof x === "object") : [];
  } catch { return []; }
}
function writeRaw(raw: unknown[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(raw)); return true; } catch { return false; }
}

/** قراءة آمنة: تتجاهل المحذوف والتالف بدل أن تكسر الشاشة. */
export function listAdvances(): Advance[] {
  const out: Advance[] = [];
  for (const r of readRaw()) {
    if (r.deleted === true || !str(r.id)) continue;
    const insts = Array.isArray(r.installments) ? (r.installments as Record<string, unknown>[]) : [];
    const pays = Array.isArray(r.payments) ? (r.payments as Record<string, unknown>[]) : [];
    out.push({
      id: str(r.id), seq: num(r.seq), createdBy: str(r.createdBy), createdAt: str(r.createdAt),
      employeeId: str(r.employeeId), employeeName: str(r.employeeName), employeeCode: str(r.employeeCode),
      amount: num(r.amount), advanceDate: str(r.advanceDate), payDate: str(r.payDate), payTime: str(r.payTime),
      bank: str(r.bank), notes: str(r.notes),
      installments: insts.map((i) => ({ id: str(i.id), year: num(i.year), month: num(i.month), due: num(i.due) })),
      payments: pays.map((p) => ({ id: str(p.id), installmentId: str(p.installmentId), amount: num(p.amount), at: str(p.at), by: str(p.by) })),
      ...(str(r.requestId) ? { requestId: str(r.requestId) } : {}),
    });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

export const newAdvanceId = () => `adv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const newPartId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** المسلسل التالي: أعلى مسلسل مستخدم (حتى المحذوف) + 1. */
export function nextSeq(): number {
  return readRaw().reduce((m, r) => Math.max(m, num(r.seq)), 0) + 1;
}

/** إدراج/تحديث نفس السجل بمعرّفه (لا تكرار). */
export function saveAdvance(a: Advance): boolean {
  const raw = readRaw();
  const at = raw.findIndex((r) => r.id === a.id);
  if (at >= 0) raw[at] = { ...raw[at], ...(a as unknown as Record<string, unknown>) }; else raw.push(a as unknown as Record<string, unknown>);
  return writeRaw(raw);
}

/** تسجيل سداد قسط بعد الفحص، ويُحفظ ضمن نفس السجل. */
export function registerPayment(advanceId: string, installmentId: string, raw: string, by: string, now: Date = new Date()): { ok: true; advance: Advance } | { ok: false; error: string } {
  const a = listAdvances().find((x) => x.id === advanceId);
  if (!a) return { ok: false, error: "السلفة غير موجودة." };
  const chk = checkPayment(a, installmentId, raw, now);
  if (!chk.ok) return chk;
  const next: Advance = { ...a, payments: [...a.payments, { id: newPartId(), installmentId, amount: chk.amount, at: nowIso(now), by }] };
  return saveAdvance(next) ? { ok: true, advance: next } : { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
}

export function nowIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** حذف منطقي يحفظ من حذف ومتى. يُمنع إن وُجدت عمليات سداد حفاظاً على سلامة السجل. */
export function deleteAdvance(id: string, by: string): { ok: true } | { ok: false; error: string } {
  const raw = readRaw();
  const r = raw.find((x) => x.id === id && x.deleted !== true);
  if (!r) return { ok: false, error: "السلفة غير موجودة." };
  if (Array.isArray(r.payments) && r.payments.length > 0) return { ok: false, error: "لا يمكن حذف سلفة لها عمليات سداد مسجلة." };
  Object.assign(r, { deleted: true, deletedBy: by, deletedAt: new Date().toISOString() });
  return writeRaw(raw) ? { ok: true } : { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
}

/**
 * المسيرات المعتمدة (Snapshots ثابتة) — مفتاح مستقل عن بيانات الموظفين: clinic.hr.payrollRuns.v1.
 *
 * مهم: التخزين محلي في هذا المتصفح فقط (لا Backend ولا مزامنة بين الأجهزة)، فالاعتماد هنا ليس اعتماداً مركزياً آمناً.
 * القواعد:
 *  - لا توجد دالة تعديل لقيم المسير ولا حذف: المسير المعتمد يُضاف فقط، والمبالغ واللقطة والسجل لا تتغير بعد الاعتماد.
 *  - الذي يتغير بعد الاعتماد هو «مرحلة التشغيل» فقط (معتمد ← بانتظار الصرف ← تم الصرف ← مغلق) مع إلحاق حدث في history.
 *  - لا يُعتمد شهران لنفس (سنة، شهر).
 *  - الاعتماد العادي يتطلب أن يكون كل الموظفين مؤهلين (approvalBlockers).
 *  - الاعتماد الاستثنائي (على مستوى المسير كله) يتطلب سبباً + إقراراً، ويحفظ كل الملاحظات التي تُجوِّزت.
 *    ولا يسمح باعتماد مبلغ مجهول: من لا صافي له (أو صافيه سالب) يلزمه مبلغ يدوي صريح بمصدر وسبب.
 *  - اللقطة نسخة عميقة (JSON) من النتائج والإعدادات وقت الاعتماد، فلا تتأثر بتعديل كارت أو حركة لاحقاً.
 *  - إرسال المسير للصرف لا يعني أن الرواتب دُفعت؛ تسجيل الصرف الفعلي إجراء مستقل.
 */
import {
  approvalBlockers, summarizePayroll, type CalcStatus, type EmployeePayroll, type ManualSalary, type PayrollIssue, type PayrollTotals,
} from "./payrollCalc";
import type { PayrollSettings } from "./payrollSettingsStore";

export const PAYROLL_RUNS_KEY = "clinic.hr.payrollRuns.v1";
export const PAYROLL_RUN_VERSION = 2;

/** مرحلة المسير بعد الاعتماد. (المسودة/يحتاج مراجعة/جاهز للاعتماد حالات حيّة للمسير غير المعتمد ولا تُخزَّن.) */
export type RunStage = "approved" | "pending_disbursement" | "disbursed" | "closed";
export type ApprovalType = "regular" | "exceptional";
export type DisbursementMethod = "cash" | "bank" | "other";

export const DISBURSEMENT_METHOD_LABEL: Record<DisbursementMethod, string> = { cash: "نقداً", bank: "تحويل بنكي", other: "أخرى" };

/** حالة لحقتها ملاحظات وقت الاعتماد (تُحفظ كما كانت لتبقى موثّقة). */
export interface OverriddenCase {
  employeeId: string;
  zkCode: string;
  name: string;
  status: CalcStatus;
  issues: PayrollIssue[];
  /** المبلغ اليدوي المعتمد لهذا الموظف إن لم يكن راتبه قابلاً للحساب. */
  manual?: ManualSalary;
}

export interface ApprovalRecord {
  type: ApprovalType;
  /** اسم المستخدم؛ إلزامي في الاستثنائي حتى لو عُطّل تسجيل المعتمِد للاعتماد العادي. null = غير مسجّل بإعداد. */
  by: string | null;
  at: string;
  /** سبب الاعتماد الاستثنائي؛ null في العادي. */
  reason: string | null;
  /** إقرار المسؤول بمراجعة النتائج (الاستثنائي). */
  acknowledged: boolean;
  /** الملاحظات والنواقص وقت الاعتماد (فارغة في العادي). */
  overridden: OverriddenCase[];
  /** إجماليات المسير وقت الاعتماد. */
  totals: PayrollTotals;
  /** عدد وإجمالي المبالغ اليدوية داخل الإجماليات. */
  manualCount: number;
  manualTotal: number;
}

export interface DisbursementSend {
  by: string;
  at: string;
  /** هل ظهر للمستخدم تنبيه الحالات الاستثنائية وأكّده (إن كان المسير استثنائياً). */
  exceptionalAcknowledged: boolean;
}

/** تسجيل الصرف الفعلي (منفصل عن الإرسال). */
export interface DisbursementRecord {
  by: string;
  /** وقت التسجيل في النظام. */
  at: string;
  /** تاريخ الصرف الفعلي (YYYY-MM-DD). */
  paidDate: string;
  method: DisbursementMethod;
  reference: string;
  note: string;
}

export type RunAction = "approved" | "sent_to_disbursement" | "disbursement_recorded" | "closed";
export interface RunEvent { at: string; by: string | null; action: RunAction; detail?: string }

export interface PayrollRunSnapshot {
  version: number;
  id: string;
  year: number;
  month: number;
  /** مرحلة التشغيل (الوحيد القابل للتقدّم بعد الاعتماد). */
  status: RunStage;
  approvalType: ApprovalType;
  /** حقلان قديمان محفوظان للتوافق: يطابقان approval.at / approval.by. */
  approvedAt: string;
  approvedBy: string | null;
  approval: ApprovalRecord;
  sentToDisbursement: DisbursementSend | null;
  disbursement: DisbursementRecord | null;
  closedAt: string | null;
  closedBy: string | null;
  /** سجل أحداث للإلحاق فقط. */
  history: RunEvent[];
  currency: string;
  /** الإعدادات التي حُسب بها المسير وقت الاعتماد. */
  settings: PayrollSettings;
  totals: PayrollTotals;
  employees: EmployeePayroll[];
  /** تذكير ثابت داخل اللقطة بطبيعة الاعتماد المحلي. */
  note: string;
}

const LOCAL_NOTE = "اعتماد محلي في هذا المتصفح فقط؛ ليس اعتماداً مركزياً ولا يتزامن بين الأجهزة.";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const round2 = (n: number) => Math.round(n * 100) / 100;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** ترقية مسير قديم (v1) إلى الشكل الحالي بدون كتابة في التخزين: يُعدّ اعتماداً عادياً بمرحلة «معتمد». */
function normalizeRun(r: PayrollRunSnapshot): PayrollRunSnapshot {
  const approvalType: ApprovalType = r.approvalType === "exceptional" ? "exceptional" : "regular";
  const stage: RunStage = (["approved", "pending_disbursement", "disbursed", "closed"] as const).includes(r.status) ? r.status : "approved";
  const totals = r.totals ?? summarizePayroll(r.employees);
  return {
    ...r,
    status: stage,
    approvalType,
    approval: r.approval ?? {
      type: approvalType, by: r.approvedBy ?? null, at: r.approvedAt, reason: null, acknowledged: false,
      overridden: [], totals, manualCount: 0, manualTotal: 0,
    },
    sentToDisbursement: r.sentToDisbursement ?? null,
    disbursement: r.disbursement ?? null,
    closedAt: r.closedAt ?? null,
    closedBy: r.closedBy ?? null,
    history: Array.isArray(r.history) ? r.history : [{ at: r.approvedAt, by: r.approvedBy ?? null, action: "approved", detail: "اعتماد عادي (رواتب محفوظة قبل إضافة سجل الأحداث)" }],
  };
}

function readRaw(): unknown[] {
  try {
    const p = JSON.parse(localStorage.getItem(PAYROLL_RUNS_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

/** قراءة آمنة: تتجاهل العناصر التالفة بدل أن تكسر الشاشة، وتُرقّي القديم إلى الشكل الحالي. */
export function listPayrollRuns(): PayrollRunSnapshot[] {
  return readRaw()
    .filter((r): r is PayrollRunSnapshot =>
      isObj(r) && typeof r.id === "string" && typeof r.year === "number" && typeof r.month === "number" && Array.isArray(r.employees))
    .map(normalizeRun)
    .sort((a, b) => b.year - a.year || b.month - a.month);
}

export function getApprovedRun(year: number, month: number): PayrollRunSnapshot | null {
  return listPayrollRuns().find((r) => r.year === year && r.month === month) ?? null;
}

export type ApproveResult = { ok: true; run: PayrollRunSnapshot } | { ok: false; error: string };

/* ====================== الحالات (تسمية موحّدة) ====================== */

export type LiveRunStatus = "draft" | "needsReview" | "ready";
export const LIVE_RUN_STATUS_LABEL: Record<LiveRunStatus, string> = { draft: "مسودة", needsReview: "يحتاج مراجعة", ready: "جاهز للاعتماد" };

/** حالة مسير غير معتمد: مسودة (لا موظفين) / يحتاج مراجعة (فيه غير مؤهل أو مراجعة) / جاهز للاعتماد. */
export function liveRunStatus(employees: EmployeePayroll[]): LiveRunStatus {
  if (employees.length === 0) return "draft";
  return approvalBlockers(employees).length === 0 ? "ready" : "needsReview";
}

/** اسم الحالة المعروضة لمسير محفوظ (حالة واحدة لكل مسير؛ الاستثنائي يظهر باسم مستقل في مرحلة «معتمد»). */
export function runStatusLabel(run: Pick<PayrollRunSnapshot, "status" | "approvalType">): string {
  switch (run.status) {
    case "closed": return "مغلق";
    case "disbursed": return "تم الصرف";
    case "pending_disbursement": return "بانتظار الصرف";
    default: return "معتمد"; // الاعتماد الاستثنائي يظهر في «نوع الاعتماد» لا في حالة المسير
  }
}

/* ====================== الاعتماد الاستثنائي: التحقق ====================== */

/** الموظفون الذين تلزمهم قيمة يدوية صريحة: لا صافٍ محسوب (غياب الراتب/النظام) أو صافٍ سالب. */
export const needsManualAmount = (e: EmployeePayroll): boolean => e.net === null || e.net < 0;

export interface ManualInput { amount: number | string; source: string; reason: string }
export type ManualInputs = Record<string, ManualInput>;

const parseManualAmount = (v: number | string): number => {
  if (typeof v === "number") return v;
  const t = v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s٬]/g, "").replace("٫", ".");
  return t === "" ? Number.NaN : Number(t);
};

/**
 * يطبّق المبالغ اليدوية على موظفيها فقط (نسخ جديدة؛ لا يمس غيرهم ولا الأصل) ويعيد أسباب الرفض.
 * لا يُنشئ راتباً ولا يستخدم صفراً تلقائياً: كل من يحتاج مبلغاً بلا إدخال صريح صالح = خطأ.
 */
export function applyManualSalaries(
  employees: EmployeePayroll[], inputs: ManualInputs, by: string, at: string,
): { employees: EmployeePayroll[]; errors: string[] } {
  const errors: string[] = [];
  const known = new Set(employees.map((e) => e.employeeId));
  for (const id of Object.keys(inputs)) {
    if (!known.has(id)) errors.push("مبلغ يدوي لموظف غير موجود في الرواتب.");
  }
  const out = employees.map((e) => {
    const inp = inputs[e.employeeId];
    if (!needsManualAmount(e)) {
      if (inp) errors.push(`«${e.name}»: راتبه محسوب ولا يقبل مبلغاً يدوياً.`);
      return e;
    }
    if (!inp) { errors.push(`«${e.name}»: راتبه غير قابل للاحتساب ويلزم إدخال مبلغ صريح بمصدره وسببه.`); return e; }
    const amount = parseManualAmount(inp.amount);
    const source = inp.source.trim();
    const reason = inp.reason.trim();
    if (!Number.isFinite(amount) || amount <= 0) { errors.push(`«${e.name}»: المبلغ اليدوي يجب أن يكون رقماً أكبر من صفر.`); return e; }
    if (!source) { errors.push(`«${e.name}»: مصدر المبلغ اليدوي مطلوب.`); return e; }
    if (!reason) { errors.push(`«${e.name}»: سبب استخدام المبلغ اليدوي مطلوب.`); return e; }
    const manual: ManualSalary = { amount: round2(amount), source, reason, enteredBy: by, enteredAt: at };
    return { ...clone(e), totalEarnings: manual.amount, totalDeductions: 0, net: manual.amount, manual };
  });
  return { employees: out, errors };
}

export interface ExceptionalInput {
  reason: string;
  acknowledged: boolean;
  manualSalaries: ManualInputs;
}

/** كل أسباب رفض الاعتماد الاستثنائي (فارغة = مسموح). */
export function exceptionalApprovalErrors(
  employees: EmployeePayroll[], input: ExceptionalInput, by: string, at: string,
): string[] {
  const errors: string[] = [];
  if (employees.length === 0) return ["لا يوجد موظفون في الرواتب."];
  if (!by.trim()) errors.push("اسم المستخدم المعتمِد مطلوب.");
  if (approvalBlockers(employees).length === 0) errors.push("لا توجد حالات تحتاج استثناءً: الرواتب مكتملة وتُعتمد اعتماداً عادياً.");
  if (!input.reason.trim()) errors.push("سبب الاعتماد الاستثنائي مطلوب.");
  if (input.acknowledged !== true) errors.push("يجب تأكيد مراجعة النتائج والموافقة على الاعتماد الاستثنائي.");
  errors.push(...applyManualSalaries(employees, input.manualSalaries, by, at).errors);
  return errors;
}

/* ====================== الاعتماد ====================== */

function persistNew(run: PayrollRunSnapshot): ApproveResult {
  try {
    localStorage.setItem(PAYROLL_RUNS_KEY, JSON.stringify([...readRaw(), run]));
  } catch {
    return { ok: false, error: "تعذّر حفظ الرواتب المعتمدة (مساحة التخزين غير كافية أو غير متاحة)." };
  }
  return { ok: true, run };
}

function buildRun(args: {
  year: number; month: number; employees: EmployeePayroll[]; settings: PayrollSettings; at: string; by: string | null;
  type: ApprovalType; reason: string | null; acknowledged: boolean; overridden: OverriddenCase[];
}): PayrollRunSnapshot {
  const employees = clone(args.employees);
  const totals = summarizePayroll(employees);
  const manual = employees.filter((e) => e.manual);
  const approval: ApprovalRecord = {
    type: args.type, by: args.by, at: args.at, reason: args.reason, acknowledged: args.acknowledged, overridden: args.overridden,
    totals: clone(totals), manualCount: manual.length, manualTotal: round2(manual.reduce((a, e) => a + (e.manual?.amount ?? 0), 0)),
  };
  return {
    version: PAYROLL_RUN_VERSION,
    id: `pr_${args.year}${String(args.month).padStart(2, "0")}_${Date.now().toString(36)}`,
    year: args.year, month: args.month, status: "approved", approvalType: args.type,
    approvedAt: args.at, approvedBy: args.by, approval,
    sentToDisbursement: null, disbursement: null, closedAt: null, closedBy: null,
    history: [{ at: args.at, by: args.by, action: "approved", detail: args.type === "exceptional" ? `اعتماد استثنائي — ${args.reason}` : "اعتماد عادي" }],
    currency: args.settings.general.currency,
    settings: clone(args.settings),
    totals, employees, note: LOCAL_NOTE,
  };
}

/** الاعتماد العادي: كل الموظفين مؤهلون. */
export function approvePayrollRun(args: {
  year: number; month: number; employees: EmployeePayroll[]; settings: PayrollSettings; approver: string | null; now?: Date;
}): ApproveResult {
  const { year, month, employees, settings } = args;
  if (getApprovedRun(year, month)) return { ok: false, error: "توجد رواتب معتمدة لهذا الشهر بالفعل ولا يمكن تعديلها." };
  const blockers = approvalBlockers(employees);
  if (blockers.length) return { ok: false, error: blockers.join(" ") };
  const at = (args.now ?? new Date()).toISOString();
  return persistNew(buildRun({ year, month, employees, settings, at, by: args.approver, type: "regular", reason: null, acknowledged: false, overridden: [] }));
}

/**
 * الاعتماد الاستثنائي على مستوى المسير كله. لا يغيّر حساب أحد: من حُسب راتبه يُعتمد كما حُسب (مع ملاحظاته)،
 * ومن تعذّر حسابه يلزمه مبلغ يدوي صريح موثّق، وإلا يُرفض الاعتماد كله.
 */
export function approvePayrollRunExceptionally(args: {
  year: number; month: number; employees: EmployeePayroll[]; settings: PayrollSettings; approver: string;
  reason: string; acknowledged: boolean; manualSalaries?: ManualInputs; now?: Date;
}): ApproveResult {
  const { year, month, settings } = args;
  if (getApprovedRun(year, month)) return { ok: false, error: "توجد رواتب معتمدة لهذا الشهر بالفعل ولا يمكن تعديلها." };
  const at = (args.now ?? new Date()).toISOString();
  const by = args.approver.trim();
  const input: ExceptionalInput = { reason: args.reason, acknowledged: args.acknowledged, manualSalaries: args.manualSalaries ?? {} };
  const errors = exceptionalApprovalErrors(args.employees, input, by, at);
  if (errors.length) return { ok: false, error: errors.join(" ") };

  const applied = applyManualSalaries(args.employees, input.manualSalaries, by, at).employees;
  // الحالات المتجاوَزة تُحفظ بمشاكلها الأصلية (من النتائج قبل أي مبلغ يدوي).
  const overridden: OverriddenCase[] = applied.filter((e) => e.status !== "eligible").map((e) => ({
    employeeId: e.employeeId, zkCode: e.zkCode, name: e.name, status: e.status, issues: clone(e.issues), ...(e.manual ? { manual: clone(e.manual) } : {}),
  }));
  return persistNew(buildRun({ year, month, employees: applied, settings, at, by, type: "exceptional", reason: args.reason.trim(), acknowledged: true, overridden }));
}

/* ====================== بعد الاعتماد: الصرف والإغلاق ====================== */

/** تعديل مرحلة مسير محفوظ فقط (لا تلمس المبالغ ولا اللقطة ولا سجل الاعتماد). */
function advance(runId: string, apply: (run: PayrollRunSnapshot) => PayrollRunSnapshot | string): ApproveResult {
  const raw = readRaw();
  const idx = raw.findIndex((r) => isObj(r) && r.id === runId);
  if (idx < 0) return { ok: false, error: "الرواتب غير موجودة." };
  const current = normalizeRun(raw[idx] as PayrollRunSnapshot);
  const next = apply(current);
  if (typeof next === "string") return { ok: false, error: next };
  const copy = [...raw];
  copy[idx] = next;
  try {
    localStorage.setItem(PAYROLL_RUNS_KEY, JSON.stringify(copy));
  } catch {
    return { ok: false, error: "تعذّر حفظ التغيير (مساحة التخزين غير كافية أو غير متاحة)." };
  }
  return { ok: true, run: next };
}

/** إرسال مسير معتمد للصرف (عادي أو استثنائي). ليس دفعاً فعلياً. */
export function sendRunToDisbursement(args: { runId: string; by: string; exceptionalAcknowledged?: boolean; now?: Date }): ApproveResult {
  const by = args.by.trim();
  if (!by) return { ok: false, error: "اسم المستخدم المُرسِل مطلوب." };
  const at = (args.now ?? new Date()).toISOString();
  return advance(args.runId, (r) => {
    if (r.status !== "approved") return r.status === "pending_disbursement" ? "الرواتب مُرسلة للصرف بالفعل." : "لا يمكن إرسال الرواتب في حالتها الحالية.";
    if (r.approvalType === "exceptional" && args.exceptionalAcknowledged !== true) return "هذه الرواتب معتمدة استثنائياً؛ يجب تأكيد تنبيه الحالات الاستثنائية قبل الإرسال.";
    return {
      ...r, status: "pending_disbursement",
      sentToDisbursement: { by, at, exceptionalAcknowledged: r.approvalType === "exceptional" },
      history: [...r.history, { at, by, action: "sent_to_disbursement", detail: r.approvalType === "exceptional" ? "رواتب معتمدة استثنائياً" : undefined }],
    };
  });
}

/** تسجيل الصرف الفعلي (إجراء مستقل عن الإرسال). */
export function recordRunDisbursement(args: {
  runId: string; by: string; paidDate: string; method: DisbursementMethod; reference?: string; note?: string; now?: Date;
}): ApproveResult {
  const by = args.by.trim();
  if (!by) return { ok: false, error: "اسم المستخدم مطلوب." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.paidDate) || Number.isNaN(Date.parse(args.paidDate))) return { ok: false, error: "تاريخ الصرف الفعلي مطلوب وبصيغة صحيحة." };
  if (!(args.method in DISBURSEMENT_METHOD_LABEL)) return { ok: false, error: "طريقة الصرف غير صالحة." };
  const at = (args.now ?? new Date()).toISOString();
  return advance(args.runId, (r) => {
    if (r.status !== "pending_disbursement") return r.status === "approved" ? "أرسل الرواتب للصرف أولاً." : "لا يمكن تسجيل الصرف في حالة الرواتب الحالية.";
    return {
      ...r, status: "disbursed",
      disbursement: { by, at, paidDate: args.paidDate, method: args.method, reference: (args.reference ?? "").trim(), note: (args.note ?? "").trim() },
      history: [...r.history, { at, by, action: "disbursement_recorded", detail: `تاريخ الصرف ${args.paidDate} — ${DISBURSEMENT_METHOD_LABEL[args.method]}` }],
    };
  });
}

/** إغلاق مسير تم صرفه. سجل الاعتماد (ومنه الاستثنائي) يبقى كما هو. */
export function closePayrollRun(args: { runId: string; by: string; now?: Date }): ApproveResult {
  const by = args.by.trim();
  if (!by) return { ok: false, error: "اسم المستخدم مطلوب." };
  const at = (args.now ?? new Date()).toISOString();
  return advance(args.runId, (r) => {
    if (r.status !== "disbursed") return "لا تُغلق الرواتب قبل تسجيل الصرف.";
    return { ...r, status: "closed", closedAt: at, closedBy: by, history: [...r.history, { at, by, action: "closed" }] };
  });
}

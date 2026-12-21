/**
 * مخزن «عقود العاملين» (المرحلة الثانية).
 *
 * التخزين: localStorage بمفاتيح تبدأ بـ clinic. لتدخل تلقائياً في النسخ الاحتياطي (نفس آلية بقية شاشات الموارد البشرية).
 * لا يوجد Backend: البيانات محلية لهذا المتصفح فقط، ولا يوجد قفل بين مستخدمين أو أجهزة.
 *
 * مبادئ هذه الطبقة:
 *  - لا إعدادات مكررة: الأنواع والمدد والبنود وسياسة الاعتماد والترقيم كلها تُقرأ من «سياسة عقود العاملين».
 *  - لا أثر رجعي: يُحفظ مع كل عقد «لقطة» من اسم النوع وبنوده ورقم إصدار السياسة وقت الإنشاء.
 *  - لا فقد للبيانات: كل تعديل/اعتماد/تجديد/إنهاء يُسجَّل في سجل العمليات مع نسخة العقد قبل التغيير.
 *  - لا حذف نهائي لعقد غير مسودة.
 */
import { listEmployees } from "./employeeDirectory";
import { loadCardData } from "./employeeCardStore";
import {
  addDuration, issueContractNumber, isContractTypeAllowed, loadContractPolicy,
  type ContractPolicy, type ContractTypeSetting, type Duration,
} from "./contractPolicyStore";

const CONTRACTS_KEY = "clinic.hr.workerContracts.v1";
const LOG_KEY = "clinic.hr.workerContractsLog.v1";

/* ------------------------------------------------------------------ الأنواع ------------------------------------------------------------------ */

/** مسودة ← بانتظار الاعتماد ← معتمد ← منهي. (المنتهي بالتاريخ والمُجدَّد حالتان مشتقتان من التواريخ والربط.) */
export type ContractState = "draft" | "pending" | "approved" | "terminated";

export const STATE_LABEL: Record<ContractState, string> = {
  draft: "مسودة",
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  terminated: "منهي",
};

export interface ContractMoney { id: string; name: string; amount: number }
export interface ContractClauseCopy { id: string; title: string; body: string; included: boolean }
export interface ContractTermination { date: string; reason: string; by: string; at: string }

export interface WorkerContract {
  id: string;
  contractNumber: string;
  state: ContractState;
  /** يزداد مع كل تعديل محفوظ. */
  revision: number;

  employeeId: string;
  /** لقطة من ملف الموظف وقت إنشاء العقد؛ لا تتغير إذا تغيّر الكارت لاحقاً. */
  employeeName: string;
  employeeCode: string;
  department: string;
  jobTitle: string;
  classification: string;

  typeId: string;
  typeName: string;
  /** بلا تاريخ انتهاء (غير محدد المدة) وقت الإنشاء. */
  open: boolean;
  startDate: string;
  /** null للعقد غير محدد المدة. */
  endDate: string | null;
  /** null عند تعطيل فترة الاختبار في السياسة، أو في عقد تجديد. */
  probationDays: number | null;

  baseSalary: number;
  allowances: ContractMoney[];
  benefits: ContractMoney[];

  clauses: ContractClauseCopy[];
  notes: string;
  /** رقم إصدار السياسة وقت الإنشاء. */
  policyVersion: number;

  renewedFromId: string | null;
  renewedToId: string | null;
  termination: ContractTermination | null;

  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

export type LogAction = "create" | "edit" | "submit" | "approve" | "return" | "renew" | "terminate" | "delete";

export const LOG_LABEL: Record<LogAction, string> = {
  create: "إنشاء",
  edit: "تعديل",
  submit: "إرسال للاعتماد",
  approve: "اعتماد",
  return: "إرجاع للمسودة",
  renew: "تجديد",
  terminate: "إنهاء",
  delete: "حذف مسودة",
};

export interface ContractLogEntry {
  id: string;
  contractId: string;
  contractNumber: string;
  employeeId: string;
  at: string;
  by: string;
  action: LogAction;
  note: string;
  /** نسخة العقد قبل العملية (للتعديل والإنهاء والتجديد…) كي لا تضيع البيانات السابقة. */
  before: WorkerContract | null;
}

export interface Actor { username: string; name: string; role: string }

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; fields?: Record<string, string> };

/** مدخلات النموذج (ما يكتبه المستخدم). */
export interface ContractInput {
  employeeId: string;
  typeId: string;
  startDate: string;
  endDate: string | null;
  probationDays: number | null;
  baseSalary: number;
  allowances: ContractMoney[];
  benefits: ContractMoney[];
  clauses: ContractClauseCopy[];
  notes: string;
}

/** الحالة المطلوبة عند الحفظ: مسودة، أو إرسال للاعتماد، أو اعتماد مباشر. */
export type SaveTarget = "draft" | "pending" | "approved";

/* ------------------------------------------------------------------ تواريخ ------------------------------------------------------------------ */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(v: string): boolean {
  const m = ISO_RE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
}

export function plusDays(isoDate: string, delta: number): string {
  const m = ISO_RE.exec(isoDate);
  if (!m) return isoDate;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta)).toISOString().slice(0, 10);
}

/** آخر يوم يشغله العقد فعلياً: تاريخ الإنهاء إن أُنهي، وإلا تاريخ نهايته؛ null = مفتوح. */
export const effectiveEnd = (c: Pick<WorkerContract, "endDate" | "termination">): string | null => c.termination?.date ?? c.endDate;

/** هل يشغل العقد فترة زمنية تمنع تداخل غيره؟ (المسودة لا تحجز فترة.) */
const holdsPeriod = (c: WorkerContract) => c.state === "pending" || c.state === "approved" || c.state === "terminated";

/** أول عقد للموظف تتداخل فترته مع [start, end]. end = null يعني مفتوحاً. */
export function findOverlap(contracts: WorkerContract[], employeeId: string, start: string, end: string | null, ignoreId?: string): WorkerContract | null {
  for (const c of contracts) {
    if (c.employeeId !== employeeId || c.id === ignoreId || !holdsPeriod(c)) continue;
    const cEnd = effectiveEnd(c);
    const startsBeforeOtherEnds = cEnd === null || start <= cEnd;
    const otherStartsBeforeEnds = end === null || c.startDate <= end;
    if (startsBeforeOtherEnds && otherStartsBeforeEnds) return c;
  }
  return null;
}

/* ------------------------------------------------------------------ القراءة والكتابة ------------------------------------------------------------------ */

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const STATES: readonly string[] = ["draft", "pending", "approved", "terminated"];

function normMoney(v: unknown): ContractMoney[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((m): ContractMoney[] => (isRec(m) && s(m.name).trim() ? [{ id: s(m.id) || newId("m"), name: s(m.name).trim(), amount: n(m.amount) }] : []));
}

function normContract(raw: unknown): WorkerContract | null {
  if (!isRec(raw) || !s(raw.id) || !s(raw.contractNumber) || !STATES.includes(s(raw.state)) || !isIsoDate(s(raw.startDate))) return null;
  const term = isRec(raw.termination) && isIsoDate(s(raw.termination.date))
    ? { date: s(raw.termination.date), reason: s(raw.termination.reason), by: s(raw.termination.by), at: s(raw.termination.at) } : null;
  const open = raw.open === true;
  const end = !open && isIsoDate(s(raw.endDate)) ? s(raw.endDate) : null;
  return {
    id: s(raw.id), contractNumber: s(raw.contractNumber), state: s(raw.state) as ContractState, revision: Math.max(1, Math.trunc(n(raw.revision, 1))),
    employeeId: s(raw.employeeId), employeeName: s(raw.employeeName), employeeCode: s(raw.employeeCode), department: s(raw.department),
    jobTitle: s(raw.jobTitle), classification: s(raw.classification),
    typeId: s(raw.typeId), typeName: s(raw.typeName), open, startDate: s(raw.startDate), endDate: end,
    probationDays: typeof raw.probationDays === "number" && Number.isInteger(raw.probationDays) ? raw.probationDays : null,
    baseSalary: n(raw.baseSalary), allowances: normMoney(raw.allowances), benefits: normMoney(raw.benefits),
    clauses: Array.isArray(raw.clauses)
      ? raw.clauses.flatMap((c): ContractClauseCopy[] => (isRec(c) && s(c.id) ? [{ id: s(c.id), title: s(c.title), body: s(c.body), included: c.included !== false }] : []))
      : [],
    notes: s(raw.notes), policyVersion: Math.max(0, Math.trunc(n(raw.policyVersion))),
    renewedFromId: s(raw.renewedFromId) || null, renewedToId: s(raw.renewedToId) || null, termination: term,
    createdAt: s(raw.createdAt), createdBy: s(raw.createdBy), updatedAt: s(raw.updatedAt), updatedBy: s(raw.updatedBy),
    approvedAt: s(raw.approvedAt) || null, approvedBy: s(raw.approvedBy) || null,
  };
}

/** قراءة آمنة: العناصر التالفة تُتجاهل بدل أن تكسر الشاشة. */
export function listContracts(): WorkerContract[] {
  try {
    const p = JSON.parse(localStorage.getItem(CONTRACTS_KEY) ?? "[]") as unknown;
    return Array.isArray(p) ? p.flatMap((r) => { const c = normContract(r); return c ? [c] : []; }) : [];
  } catch {
    return [];
  }
}

export function listContractLog(): ContractLogEntry[] {
  try {
    const p = JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    return p.flatMap((r): ContractLogEntry[] => {
      if (!isRec(r) || !s(r.id) || !s(r.contractId) || !(s(r.action) in LOG_LABEL)) return [];
      return [{
        id: s(r.id), contractId: s(r.contractId), contractNumber: s(r.contractNumber), employeeId: s(r.employeeId), at: s(r.at), by: s(r.by),
        action: s(r.action) as LogAction, note: s(r.note), before: normContract(r.before),
      }];
    });
  } catch {
    return [];
  }
}

export const getContract = (id: string): WorkerContract | null => listContracts().find((c) => c.id === id) ?? null;
export const contractsOfEmployee = (employeeId: string): WorkerContract[] =>
  listContracts().filter((c) => c.employeeId === employeeId).sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));
export const logOfContract = (contractId: string): ContractLogEntry[] => listContractLog().filter((e) => e.contractId === contractId);
export const logOfEmployee = (employeeId: string): ContractLogEntry[] => listContractLog().filter((e) => e.employeeId === employeeId);

function newId(p: string): string {
  return `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
export const newMoneyId = () => newId("m");

const nowIso = () => new Date().toISOString();

/**
 * يكتب العقود والسجل معاً؛ إذا فشلت كتابة السجل تُسترجع العقود السابقة فلا يبقى تغيير بلا أثر في السجل.
 * التفاصيل الكاملة للسجل تُحفظ دائماً قبل أن تُعاد رسالة النجاح.
 */
function commit(contracts: WorkerContract[], entries: ContractLogEntry[]): boolean {
  const prevContracts = localStorage.getItem(CONTRACTS_KEY);
  try {
    localStorage.setItem(CONTRACTS_KEY, JSON.stringify(contracts));
    localStorage.setItem(LOG_KEY, JSON.stringify([...listContractLog(), ...entries]));
    return true;
  } catch {
    try {
      if (prevContracts === null) localStorage.removeItem(CONTRACTS_KEY); else localStorage.setItem(CONTRACTS_KEY, prevContracts);
    } catch { /* التخزين غير متاح */ }
    return false;
  }
}

const STORAGE_ERROR = "تعذّر الحفظ (مساحة التخزين غير متاحة). لم يُغيَّر شيء.";

function logEntry(c: WorkerContract, action: LogAction, by: Actor, note: string, before: WorkerContract | null): ContractLogEntry {
  return { id: newId("log"), contractId: c.id, contractNumber: c.contractNumber, employeeId: c.employeeId, at: nowIso(), by: by.username || by.name, action, note, before };
}

/* ------------------------------------------------------------------ بيانات الموظف من ملفه ------------------------------------------------------------------ */

export interface EmployeeSnapshot {
  employeeId: string; employeeName: string; employeeCode: string; department: string; jobTitle: string; classification: string;
  /** الراتب الأساسي المسجَّل في كارت الموظف (اقتراح فقط). */
  baseSalary: number;
  /** مزايا الكارت غير الصفرية: اقتراح لحقل «المزايا المالية». */
  cardBenefits: { name: string; amount: number }[];
}

/** بنود الكارت التي هي مرتب/وردية وليست مزايا مالية إضافية. */
const SALARY_LINE_IDS = new Set(["line.basicSalary", "line.variableSalary", "line.shift1", "line.shift2", "line.shift3"]);

const num = (v: string) => { const x = parseFloat(String(v).replace(/,/g, "")); return Number.isFinite(x) ? x : 0; };

export function employeeSnapshot(employeeId: string): EmployeeSnapshot | null {
  const emp = listEmployees().find((e) => e.id === employeeId);
  if (!emp) return null;
  const card = loadCardData(emp.id);
  const basicLine = card.lines.find((l) => l.id === "line.basicSalary");
  const baseSalary = num(card.salaryAmount) || (basicLine?.checked ? num(basicLine.amount) : 0);
  return {
    employeeId: emp.id, employeeName: emp.name,
    // الرقم الوظيفي من الكارت، وإن لم يُسجَّل فكود البصمة المسجَّل للموظف.
    employeeCode: card.code.trim() || emp.zkCode,
    department: card.section.trim(), jobTitle: card.jobTitle.trim(), classification: emp.classification?.trim() ?? "",
    baseSalary,
    cardBenefits: card.lines.filter((l) => l.checked && !SALARY_LINE_IDS.has(l.id) && num(l.amount) > 0).map((l) => ({ name: l.reason, amount: num(l.amount) })),
  };
}

/* ------------------------------------------------------------------ التحقق ------------------------------------------------------------------ */

export const MAX_NOTES = 1000;
export const MAX_REASON = 500;
const MAX_MONEY = 100_000_000;

function moneyErrors(list: ContractMoney[], label: string, fields: Record<string, string>) {
  const seen = new Set<string>();
  list.forEach((m, i) => {
    const name = m.name.trim();
    if (!name) fields[`${label}.${i}.name`] = "الاسم مطلوب.";
    else if (seen.has(name)) fields[`${label}.${i}.name`] = "اسم مكرر.";
    seen.add(name);
    if (!Number.isFinite(m.amount) || m.amount < 0 || m.amount > MAX_MONEY) fields[`${label}.${i}.amount`] = "مبلغ غير صالح.";
  });
}

export interface ValidateCtx {
  policy: ContractPolicy;
  contracts: WorkerContract[];
  /** العقد الجاري تعديله (إن وُجد). */
  existing: WorkerContract | null;
  target: SaveTarget;
}

/**
 * يتحقق من المدخلات ويعيد أخطاء الحقول (فارغ = صالح).
 * المسودة تحتاج الموظف والنوع وتاريخاً صالحاً فقط؛ الإرسال والاعتماد يطبقان بقية القواعد ومنع التداخل.
 */
export function validateContractInput(input: ContractInput, ctx: ValidateCtx): Record<string, string> {
  const f: Record<string, string> = {};
  const { policy, existing } = ctx;
  const strict = ctx.target !== "draft";

  if (!input.employeeId || !listEmployees().some((e) => e.id === input.employeeId)) f.employeeId = "اختر موظفاً من القائمة.";

  const type = policy.types.find((t) => t.id === input.typeId);
  if (!input.typeId) f.typeId = "اختر نوع العقد.";
  else if (!existing || existing.typeId !== input.typeId) {
    if (!isContractTypeAllowed(policy, input.typeId)) f.typeId = "نوع العقد غير مفعّل في السياسة.";
  }

  const open = existing && existing.typeId === input.typeId ? existing.open : type ? !type.requiresEndDate : false;
  if (!isIsoDate(input.startDate)) f.startDate = "تاريخ البداية غير صالح.";
  if (open) {
    if (input.endDate) f.endDate = "العقد غير محدد المدة لا يحتاج تاريخ نهاية.";
  } else if (!input.endDate) {
    f.endDate = "تاريخ النهاية مطلوب لهذا النوع.";
  } else if (!isIsoDate(input.endDate)) {
    f.endDate = "تاريخ النهاية غير صالح.";
  } else if (isIsoDate(input.startDate) && input.endDate < input.startDate) {
    f.endDate = "تاريخ النهاية قبل تاريخ البداية.";
  }

  if (input.probationDays !== null) {
    if (!Number.isInteger(input.probationDays) || input.probationDays < 0) f.probationDays = "فترة الاختبار بالأيام (عدد صحيح).";
    else if (!existing && !policy.probation.enabled) f.probationDays = "فترة الاختبار غير مفعّلة في السياسة.";
    else if (!existing && !policy.probation.allowOverride && input.probationDays !== policy.probation.days) f.probationDays = "السياسة لا تسمح بتغيير فترة الاختبار الافتراضية.";
    else if (input.probationDays > 365) f.probationDays = "فترة الاختبار أكبر من اللازم.";
  }

  if (!Number.isFinite(input.baseSalary) || input.baseSalary < 0 || input.baseSalary > MAX_MONEY) f.baseSalary = "الراتب الأساسي غير صالح.";
  else if (strict && input.baseSalary <= 0) f.baseSalary = "أدخل الراتب الأساسي.";
  moneyErrors(input.allowances, "allowances", f);
  moneyErrors(input.benefits, "benefits", f);
  if (input.notes.length > MAX_NOTES) f.notes = `الملاحظات لا تزيد عن ${MAX_NOTES} حرف.`;

  if (strict && !f.employeeId && !f.startDate && !f.endDate) {
    const clash = findOverlap(ctx.contracts, input.employeeId, input.startDate, open ? null : input.endDate, existing?.id);
    if (clash) f.startDate = `تتعارض الفترة مع العقد ${clash.contractNumber} (${clash.startDate} ← ${effectiveEnd(clash) ?? "مفتوح"}).`;
  }
  return f;
}

const firstError = (f: Record<string, string>) => Object.values(f)[0] ?? "";

/* ------------------------------------------------------------------ إنشاء وتعديل ------------------------------------------------------------------ */

/** سبب منع تعديل العقد، أو null إن كان قابلاً للتعديل. */
export function editBlocker(c: WorkerContract): string | null {
  if (c.state === "terminated") return "العقد منهي ولا يمكن تعديله.";
  if (c.renewedToId) return "تم تجديد هذا العقد؛ عدّل العقد الجديد بدلاً منه.";
  return null;
}

export interface SaveOptions { id?: string; target: SaveTarget; actor: Actor }

/**
 * ينشئ عقداً جديداً أو يعدّل عقداً قائماً.
 *  - مسودة/بانتظار الاعتماد: يُعدَّل في مكانه، وتُحفظ نسخة ما قبل التعديل في السجل.
 *  - المعتمد: لا يتغير الموظف ولا النوع ولا تاريخ البداية ولا الرقم؛ بقية التعديلات تُسجَّل بنسختها السابقة.
 *  - المنهي والمُجدَّد (له عقد لاحق): للقراءة فقط.
 * رقم العقد يُصرف عند أول حفظ (حتى للمسودة) ولا يتكرر ولا يُعاد استخدامه.
 */
export async function saveContract(input: ContractInput, opts: SaveOptions, policy: ContractPolicy = loadContractPolicy()): Promise<Result<WorkerContract>> {
  const contracts = listContracts();
  const existing = opts.id ? contracts.find((c) => c.id === opts.id) ?? null : null;
  if (opts.id && !existing) return { ok: false, error: "العقد غير موجود." };
  const blocked = existing ? editBlocker(existing) : null;
  if (blocked) return { ok: false, error: blocked };

  const locked = existing?.state === "approved";
  const target: SaveTarget = locked ? "approved" : opts.target;
  const effective: ContractInput = locked && existing
    ? { ...input, employeeId: existing.employeeId, typeId: existing.typeId, startDate: existing.startDate }
    : input;

  const fields = validateContractInput(effective, { policy, contracts, existing, target });
  if (Object.keys(fields).length) return { ok: false, error: firstError(fields), fields };

  const type = policy.types.find((t) => t.id === effective.typeId);
  const at = nowIso();
  const emp = existing && existing.employeeId === effective.employeeId ? null : employeeSnapshot(effective.employeeId);
  if (!existing && !emp) return { ok: false, error: "الموظف غير موجود." };
  const open = existing && existing.typeId === effective.typeId ? existing.open : !type?.requiresEndDate;

  let number = existing?.contractNumber ?? "";
  if (!existing) {
    const issued = await issueContractNumber(policy.numbering, Number(effective.startDate.slice(0, 4)));
    if (!issued) return { ok: false, error: STORAGE_ERROR };
    if (listContracts().some((c) => c.contractNumber === issued)) return { ok: false, error: "رقم العقد مكرر؛ أعد المحاولة." };
    number = issued;
  }

  const next: WorkerContract = {
    id: existing?.id ?? newId("wc"),
    contractNumber: number,
    state: target,
    revision: existing ? existing.revision + 1 : 1,
    employeeId: effective.employeeId,
    employeeName: emp?.employeeName ?? existing!.employeeName,
    employeeCode: emp?.employeeCode ?? existing!.employeeCode,
    department: emp?.department ?? existing!.department,
    jobTitle: emp?.jobTitle ?? existing!.jobTitle,
    classification: emp?.classification ?? existing!.classification,
    typeId: effective.typeId,
    typeName: existing && existing.typeId === effective.typeId ? existing.typeName : type?.name ?? "",
    open,
    startDate: effective.startDate,
    endDate: open ? null : effective.endDate,
    probationDays: effective.probationDays,
    baseSalary: effective.baseSalary,
    allowances: effective.allowances.map((m) => ({ ...m, name: m.name.trim() })),
    benefits: effective.benefits.map((m) => ({ ...m, name: m.name.trim() })),
    clauses: effective.clauses.map((c) => ({ ...c })),
    notes: effective.notes.trim(),
    policyVersion: existing?.policyVersion ?? policy.version,
    renewedFromId: existing?.renewedFromId ?? null,
    renewedToId: null,
    termination: null,
    createdAt: existing?.createdAt ?? at,
    createdBy: existing?.createdBy ?? (opts.actor.username || opts.actor.name),
    updatedAt: at,
    updatedBy: opts.actor.username || opts.actor.name,
    approvedAt: target === "approved" ? (existing?.approvedAt ?? at) : null,
    approvedBy: target === "approved" ? (existing?.approvedBy ?? (opts.actor.username || opts.actor.name)) : null,
  };

  const entries: ContractLogEntry[] = [];
  if (!existing) {
    entries.push(logEntry(next, "create", opts.actor, STATE_LABEL[target], null));
    if (target === "approved") entries.push(logEntry(next, "approve", opts.actor, "اعتماد عند الحفظ", null));
  } else {
    entries.push(logEntry(next, "edit", opts.actor, `نسخة رقم ${next.revision}`, existing));
    if (existing.state !== target && target === "approved") entries.push(logEntry(next, "approve", opts.actor, "اعتماد عند الحفظ", null));
  }
  if (target === "pending" && existing?.state !== "pending") entries.push(logEntry(next, "submit", opts.actor, "أُرسل للاعتماد", null));

  const merged = existing ? contracts.map((c) => (c.id === next.id ? next : c)) : [...contracts, next];
  return commit(merged, entries) ? { ok: true, value: next } : { ok: false, error: STORAGE_ERROR };
}

/** المدخلات الافتراضية لعقد جديد من السياسة وملف الموظف. */
export function defaultInput(policy: ContractPolicy, type: ContractTypeSetting, startDate: string, emp: EmployeeSnapshot | null): ContractInput {
  return {
    employeeId: emp?.employeeId ?? "",
    typeId: type.id,
    startDate,
    endDate: contractEndFor(type, startDate),
    probationDays: policy.probation.enabled ? policy.probation.days : null,
    baseSalary: emp?.baseSalary ?? 0,
    allowances: [],
    benefits: (emp?.cardBenefits ?? []).map((b) => ({ id: newMoneyId(), name: b.name, amount: b.amount })),
    clauses: defaultClauses(policy, policy.probation.enabled ? policy.probation.days : null),
    notes: "",
  };
}

const PROBATION_VAR = /\{\{\s*probation_days\s*\}\}/;

/** بنود السياسة المفعّلة كنسخة للعقد؛ بند فترة الاختبار لا يُضمَّن مبدئياً إذا لا توجد فترة اختبار. */
export function defaultClauses(policy: ContractPolicy, probationDays: number | null): ContractClauseCopy[] {
  return policy.clauses.filter((c) => c.enabled).map((c) => ({ id: c.id, title: c.title, body: c.body, included: probationDays !== null || !PROBATION_VAR.test(c.body) }));
}

/** تاريخ نهاية العقد حسب مدة النوع الافتراضية (بداية + المدة − يوم)؛ null لغير محدد المدة. */
export function contractEndFor(type: ContractTypeSetting, startIso: string): string | null {
  return type.requiresEndDate && type.defaultDuration ? endAfter(startIso, type.defaultDuration) : null;
}

function endAfter(startIso: string, d: Duration): string | null {
  const next = addDuration(startIso, d);
  return next ? plusDays(next, -1) : null;
}

/* ------------------------------------------------------------------ الاعتماد والإرجاع والحذف ------------------------------------------------------------------ */

export function approveContract(id: string, actor: Actor, policy: ContractPolicy = loadContractPolicy()): Result<WorkerContract> {
  const contracts = listContracts();
  const cur = contracts.find((c) => c.id === id);
  if (!cur) return { ok: false, error: "العقد غير موجود." };
  if (cur.state !== "pending") return { ok: false, error: "لا يُعتمد إلا عقد بانتظار الاعتماد." };
  const who = actor.username || actor.name;
  if (policy.approval.required && policy.approval.preventSelfApproval && cur.createdBy === who) {
    return { ok: false, error: "السياسة تمنع اعتماد عقد أنشأته بنفسك." };
  }
  const clash = findOverlap(contracts, cur.employeeId, cur.startDate, cur.endDate, cur.id);
  if (clash) return { ok: false, error: `تتعارض فترة العقد مع العقد ${clash.contractNumber}.` };
  const at = nowIso();
  const next: WorkerContract = { ...cur, state: "approved", revision: cur.revision + 1, approvedAt: at, approvedBy: who, updatedAt: at, updatedBy: who };
  const ok = commit(contracts.map((c) => (c.id === id ? next : c)), [logEntry(next, "approve", actor, "", cur)]);
  return ok ? { ok: true, value: next } : { ok: false, error: STORAGE_ERROR };
}

/** يعيد عقداً بانتظار الاعتماد إلى مسودة (رفض/طلب تعديل) مع ملاحظة. */
export function returnToDraft(id: string, actor: Actor, note: string): Result<WorkerContract> {
  const contracts = listContracts();
  const cur = contracts.find((c) => c.id === id);
  if (!cur) return { ok: false, error: "العقد غير موجود." };
  if (cur.state !== "pending") return { ok: false, error: "لا يُعاد إلى المسودة إلا عقد بانتظار الاعتماد." };
  const at = nowIso();
  const next: WorkerContract = { ...cur, state: "draft", revision: cur.revision + 1, updatedAt: at, updatedBy: actor.username || actor.name };
  const ok = commit(contracts.map((c) => (c.id === id ? next : c)), [logEntry(next, "return", actor, note.trim(), cur)]);
  return ok ? { ok: true, value: next } : { ok: false, error: STORAGE_ERROR };
}

/**
 * حذف مسودة فقط. أي عقد آخر (بانتظار الاعتماد، معتمد، منهي) لا يُحذف أبداً.
 * إذا كانت المسودة تجديداً لعقد سابق يُفك الربط فيعود السابق قابلاً للتجديد.
 */
export function deleteDraft(id: string, actor: Actor): Result<true> {
  const contracts = listContracts();
  const cur = contracts.find((c) => c.id === id);
  if (!cur) return { ok: false, error: "العقد غير موجود." };
  if (cur.state !== "draft") return { ok: false, error: "لا تُحذف إلا المسودات؛ العقود الأخرى تبقى محفوظة." };
  const rest = contracts
    .filter((c) => c.id !== id)
    .map((c) => (c.id === cur.renewedFromId && c.renewedToId === id ? { ...c, renewedToId: null } : c));
  return commit(rest, [logEntry(cur, "delete", actor, "", cur)]) ? { ok: true, value: true } : { ok: false, error: STORAGE_ERROR };
}

/* ------------------------------------------------------------------ التجديد ------------------------------------------------------------------ */

/** سبب منع التجديد، أو null إن كان العقد قابلاً للتجديد. */
export function renewalBlocker(c: WorkerContract, policy: ContractPolicy): string | null {
  if (c.state === "terminated") return "العقد منهي ولا يُجدَّد.";
  if (c.state !== "approved") return "لا يُجدَّد إلا عقد معتمد.";
  if (c.open || c.endDate === null) return "العقد غير محدد المدة ولا يُجدَّد.";
  if (c.renewedToId) return "تم تجديد هذا العقد من قبل.";
  const type = policy.types.find((t) => t.id === c.typeId);
  if (!type) return "نوع العقد لم يعد موجوداً في السياسة.";
  if (!type.enabled) return "نوع العقد معطّل في السياسة.";
  if (!type.requiresEndDate || !type.renewalDuration) return "السياسة الحالية لا تحدد مدة تجديد لهذا النوع.";
  return null;
}

export interface RenewalSuggestion { startDate: string; endDate: string | null; baseSalary: number; allowances: ContractMoney[]; benefits: ContractMoney[]; durationLabel: string }

/** اقتراح التجديد: يبدأ بعد نهاية العقد الحالي بيوم، بمدة التجديد في السياسة، وبنفس الراتب والبدلات (للمراجعة). */
export function suggestRenewal(c: WorkerContract, policy: ContractPolicy): Result<RenewalSuggestion> {
  const blocked = renewalBlocker(c, policy);
  if (blocked) return { ok: false, error: blocked };
  const type = policy.types.find((t) => t.id === c.typeId)!;
  const dur = type.renewalDuration!;
  const start = plusDays(c.endDate!, 1);
  return {
    ok: true,
    value: {
      startDate: start, endDate: endAfter(start, dur), baseSalary: c.baseSalary,
      allowances: c.allowances.map((m) => ({ ...m, id: newMoneyId() })), benefits: c.benefits.map((m) => ({ ...m, id: newMoneyId() })),
      durationLabel: `${dur.value} ${dur.unit === "years" ? "سنة" : "شهر"}`,
    },
  };
}

export interface RenewalInput { startDate: string; endDate: string; baseSalary: number; allowances: ContractMoney[]; benefits: ContractMoney[]; notes: string }

/**
 * يسجّل تجديداً: ينشئ عقداً جديداً مرتبطاً بالسابق، ويبقى السابق كما هو (يُربط فقط بعقده الجديد).
 * حالة العقد الجديد تحددها سياسة الاعتماد عبر target (pending أو approved)، والبنود تُؤخذ من السياسة الحالية للعقد الجديد فقط.
 */
export async function renewContract(oldId: string, input: RenewalInput, opts: { target: Exclude<SaveTarget, "draft">; actor: Actor }, policy: ContractPolicy = loadContractPolicy()): Promise<Result<WorkerContract>> {
  const contracts = listContracts();
  const old = contracts.find((c) => c.id === oldId);
  if (!old) return { ok: false, error: "العقد غير موجود." };
  const blocked = renewalBlocker(old, policy);
  if (blocked) return { ok: false, error: blocked };
  if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) return { ok: false, error: "تاريخ البداية أو النهاية غير صالح.", fields: { startDate: "تاريخ غير صالح." } };
  if (input.startDate <= old.endDate!) return { ok: false, error: "يجب أن يبدأ العقد الجديد بعد نهاية العقد الحالي.", fields: { startDate: "يبدأ بعد نهاية العقد الحالي." } };

  const emp = employeeSnapshot(old.employeeId);
  const draft: ContractInput = {
    employeeId: old.employeeId, typeId: old.typeId, startDate: input.startDate, endDate: input.endDate, probationDays: null,
    baseSalary: input.baseSalary, allowances: input.allowances, benefits: input.benefits,
    clauses: defaultClauses(policy, null),
    notes: input.notes,
  };
  const fields = validateContractInput(draft, { policy, contracts, existing: null, target: opts.target });
  if (Object.keys(fields).length) return { ok: false, error: firstError(fields), fields };

  const issued = await issueContractNumber(policy.numbering, Number(input.startDate.slice(0, 4)));
  if (!issued) return { ok: false, error: STORAGE_ERROR };
  const at = nowIso();
  const who = opts.actor.username || opts.actor.name;
  const fresh = listContracts();
  const oldNow = fresh.find((c) => c.id === oldId);
  if (!oldNow || oldNow.renewedToId) return { ok: false, error: "تم تجديد هذا العقد في الأثناء." };
  const created: WorkerContract = {
    id: newId("wc"), contractNumber: issued, state: opts.target, revision: 1,
    employeeId: old.employeeId,
    // بيانات الموظف الحالية من ملفه إن توفرت، وإلا لقطة العقد السابق.
    employeeName: emp?.employeeName ?? old.employeeName, employeeCode: emp?.employeeCode ?? old.employeeCode,
    department: emp?.department ?? old.department, jobTitle: emp?.jobTitle ?? old.jobTitle, classification: emp?.classification ?? old.classification,
    typeId: old.typeId, typeName: policy.types.find((t) => t.id === old.typeId)?.name ?? old.typeName, open: false,
    startDate: input.startDate, endDate: input.endDate, probationDays: null,
    baseSalary: input.baseSalary, allowances: input.allowances.map((m) => ({ ...m, name: m.name.trim() })), benefits: input.benefits.map((m) => ({ ...m, name: m.name.trim() })),
    clauses: draft.clauses, notes: input.notes.trim(), policyVersion: policy.version,
    renewedFromId: old.id, renewedToId: null, termination: null,
    createdAt: at, createdBy: who, updatedAt: at, updatedBy: who,
    approvedAt: opts.target === "approved" ? at : null, approvedBy: opts.target === "approved" ? who : null,
  };
  const linkedOld: WorkerContract = { ...oldNow, renewedToId: created.id, revision: oldNow.revision + 1, updatedAt: at, updatedBy: who };
  const entries = [
    logEntry(linkedOld, "renew", opts.actor, `جُدِّد بالعقد ${created.contractNumber}`, oldNow),
    logEntry(created, "create", opts.actor, `تجديد للعقد ${old.contractNumber}`, null),
  ];
  if (opts.target === "approved") entries.push(logEntry(created, "approve", opts.actor, "اعتماد عند التجديد", null));
  const ok = commit(fresh.map((c) => (c.id === oldId ? linkedOld : c)).concat(created), entries);
  return ok ? { ok: true, value: created } : { ok: false, error: STORAGE_ERROR };
}

/* ------------------------------------------------------------------ الإنهاء ------------------------------------------------------------------ */

export function terminationBlocker(c: WorkerContract, today: string): string | null {
  if (c.state === "terminated") return "العقد منهي بالفعل.";
  if (c.state !== "approved") return "لا يُنهى إلا عقد معتمد.";
  if (c.renewedToId) return "تم تجديد هذا العقد؛ أنهِ العقد الجديد بدلاً منه.";
  if (c.endDate !== null && c.endDate < today) return "العقد منتهي بتاريخه ولا يحتاج إنهاء.";
  return null;
}

export function terminateContract(id: string, input: { date: string; reason: string }, actor: Actor, today: string): Result<WorkerContract> {
  const contracts = listContracts();
  const cur = contracts.find((c) => c.id === id);
  if (!cur) return { ok: false, error: "العقد غير موجود." };
  const blocked = terminationBlocker(cur, today);
  if (blocked) return { ok: false, error: blocked };
  const reason = input.reason.trim();
  const fields: Record<string, string> = {};
  if (!isIsoDate(input.date)) fields.date = "تاريخ الإنهاء غير صالح.";
  else if (input.date < cur.startDate) fields.date = "تاريخ الإنهاء قبل بداية العقد.";
  else if (cur.endDate !== null && input.date > cur.endDate) fields.date = "تاريخ الإنهاء بعد نهاية العقد.";
  if (reason.length < 3) fields.reason = "سبب الإنهاء مطلوب.";
  else if (reason.length > MAX_REASON) fields.reason = `السبب لا يزيد عن ${MAX_REASON} حرف.`;
  if (Object.keys(fields).length) return { ok: false, error: firstError(fields), fields };
  const at = nowIso();
  const who = actor.username || actor.name;
  const next: WorkerContract = { ...cur, state: "terminated", revision: cur.revision + 1, termination: { date: input.date, reason, by: who, at }, updatedAt: at, updatedBy: who };
  const ok = commit(contracts.map((c) => (c.id === id ? next : c)), [logEntry(next, "terminate", actor, reason, cur)]);
  return ok ? { ok: true, value: next } : { ok: false, error: STORAGE_ERROR };
}

/* ------------------------------------------------------------------ حسابات عرض ------------------------------------------------------------------ */

export const totalMonthly = (c: Pick<WorkerContract, "baseSalary" | "allowances" | "benefits">): number =>
  c.baseSalary + c.allowances.reduce((a, m) => a + m.amount, 0) + c.benefits.reduce((a, m) => a + m.amount, 0);

/** أسماء الحقول التي اختلفت بين نسختين من العقد (لعرض «ما الذي تغيّر» في سجل التعديلات). */
export function changedFieldLabels(a: WorkerContract, b: WorkerContract): string[] {
  const out: string[] = [];
  if (a.startDate !== b.startDate) out.push("تاريخ البداية");
  if (a.endDate !== b.endDate) out.push("تاريخ النهاية");
  if (a.probationDays !== b.probationDays) out.push("فترة الاختبار");
  if (a.baseSalary !== b.baseSalary) out.push("الراتب الأساسي");
  if (JSON.stringify(a.allowances.map((m) => [m.name, m.amount])) !== JSON.stringify(b.allowances.map((m) => [m.name, m.amount]))) out.push("البدلات");
  if (JSON.stringify(a.benefits.map((m) => [m.name, m.amount])) !== JSON.stringify(b.benefits.map((m) => [m.name, m.amount]))) out.push("المزايا المالية");
  if (JSON.stringify(a.clauses) !== JSON.stringify(b.clauses)) out.push("البنود");
  if (a.notes !== b.notes) out.push("الملاحظات");
  if (a.state !== b.state) out.push("الحالة");
  return out;
}

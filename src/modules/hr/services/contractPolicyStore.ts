/**
 * سياسة عقود العاملين (الإعدادات ← الموارد البشرية ← سياسة عقود العاملين).
 *
 * هذه الطبقة تعرّف السياسة فقط: أنواع العقود ومددها وفترة الاختبار والتنبيهات والتجديد وبنود المستند
 * وسياسة الاعتماد وطريقة الترقيم. لا تنشئ عقوداً ولا تعدّل عقداً قائماً ولا تنفّذ أي اعتماد؛
 * شاشة «عقود العاملين» الرئيسية (لاحقاً) تقرأ هذه الإعدادات عبر الدوال المصدَّرة هنا.
 *
 * المفاتيح تبدأ بـ clinic. لتدخل في النسخ الاحتياطي. لا يُكتب شيء قبل أن يضغط المستخدم «حفظ».
 */
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { APPROVERS, type ApproverId } from "./leaveTypesStore";

const STORAGE_KEY = "clinic.hr.contractPolicy.v1";
const NUMBERS_KEY = "clinic.hr.contractNumbers.v1";

/* ------------------------------------------------------------------ الأنواع ------------------------------------------------------------------ */

export type DurationUnit = "months" | "years";
export interface Duration { value: number; unit: DurationUnit }

export const DURATION_UNIT_LABEL: Record<DurationUnit, string> = { months: "شهر", years: "سنة" };
/** أقصى مدة منطقية لعقد أو تجديد (10 سنوات). */
export const MAX_DURATION_MONTHS = 120;
export const MAX_PROBATION_DAYS = 180;
export const MAX_ALERT_DAYS = 365;
export const MAX_TYPE_NAME = 40;
export const MAX_CLAUSE_TITLE = 80;
export const MAX_CLAUSE_BODY = 2000;
export const MAX_PREFIX = 10;
export const MIN_SERIAL_DIGITS = 3;
export const MAX_SERIAL_DIGITS = 8;

export interface ContractTypeSetting {
  /** معرّف ثابت لا يتغير حتى لو عُدّل الاسم؛ الأنواع الأربعة الأساسية معرّفاتها ثابتة. */
  id: string;
  name: string;
  /** نوع أساسي لا يُحذف (يُعطَّل فقط). */
  builtin: boolean;
  enabled: boolean;
  /** هل يلزم تاريخ انتهاء عند تسجيل عقد من هذا النوع. */
  requiresEndDate: boolean;
  /** المدة الافتراضية؛ null عندما لا يلزم تاريخ انتهاء. */
  defaultDuration: Duration | null;
  /** مدة التجديد الافتراضية؛ null عندما لا يلزم تاريخ انتهاء. */
  renewalDuration: Duration | null;
}

export type RenewalMode = "auto" | "approval" | "manual";
export const RENEWAL_MODES: { id: RenewalMode; label: string; hint: string }[] = [
  { id: "auto", label: "تجديد تلقائي", hint: "يُنشأ طلب تجديد تلقائياً عند اقتراب الانتهاء ويمر بدورة الاعتماد قبل أن يسري." },
  { id: "approval", label: "تجديد بعد موافقة إدارية", hint: "لا يُجدَّد العقد إلا بعد طلب وموافقة من الجهة المخوّلة." },
  { id: "manual", label: "عدم التجديد تلقائياً", hint: "ينتهي العقد في موعده، وأي تمديد يتم يدوياً من شاشة العقد." },
];

export interface ContractClause {
  id: string;
  title: string;
  body: string;
  enabled: boolean;
}

export type NumberingMode = "year-serial" | "serial";

export interface ContractPolicy {
  /** يزداد مع كل حفظ؛ تستطيع شاشة العقود تخزينه مع العقد لمعرفة السياسة التي أُنشئ بها. */
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
  /** ترتيب القائمة هو ترتيب العرض. */
  types: ContractTypeSetting[];
  probation: { enabled: boolean; days: number; allowOverride: boolean };
  alerts: { enabled: boolean; daysBefore: number[]; recipients: ApproverId[] };
  renewal: { mode: RenewalMode };
  /** ترتيب القائمة هو ترتيب ظهور البنود في المستند. */
  clauses: ContractClause[];
  approval: {
    required: boolean;
    creators: ApproverId[];
    reviewers: ApproverId[];
    approvers: ApproverId[];
    /** لا يعتمد المستخدم عقداً أنشأه بنفسه. */
    preventSelfApproval: boolean;
  };
  numbering: { mode: NumberingMode; prefix: string; digits: number };
}

export type PolicyTab = "types" | "durations" | "probation" | "alerts" | "renewal" | "clauses" | "approval" | "numbering";

export const POLICY_TABS: { id: PolicyTab; label: string }[] = [
  { id: "types", label: "أنواع العقود" },
  { id: "durations", label: "مدد العقود" },
  { id: "probation", label: "فترة الاختبار" },
  { id: "alerts", label: "التنبيهات" },
  { id: "renewal", label: "التجديد" },
  { id: "clauses", label: "بنود وشروط العقود" },
  { id: "approval", label: "اعتماد العقود" },
  { id: "numbering", label: "ترقيم العقود" },
];

/** الأدوار المتاحة للتنبيه والإنشاء والمراجعة والاعتماد: نفس قائمة الأدوار الموجودة في الموارد البشرية. */
export const POLICY_ROLES = APPROVERS;

/** متغيرات يمكن استخدامها داخل نص البند بصيغة {{اسم_المتغير}}. */
export const CLAUSE_VARIABLES = [
  { id: "employee_name", label: "اسم الموظف", sample: "أحمد محمد" },
  { id: "employee_code", label: "كود الموظف", sample: "1024" },
  { id: "job_title", label: "المسمى الوظيفي", sample: "طبيب أسنان" },
  { id: "department", label: "القسم", sample: "الأسنان" },
  { id: "contract_number", label: "رقم العقد", sample: "2026-0001" },
  { id: "contract_type", label: "نوع العقد", sample: "عقد محدد المدة" },
  { id: "start_date", label: "تاريخ بداية العقد", sample: "2026-01-01" },
  { id: "end_date", label: "تاريخ نهاية العقد", sample: "2026-12-31" },
  { id: "probation_days", label: "مدة فترة الاختبار (أيام)", sample: "90" },
] as const;
export type ClauseVariableId = (typeof CLAUSE_VARIABLES)[number]["id"];
const VARIABLE_IDS: readonly string[] = CLAUSE_VARIABLES.map((v) => v.id);

/* ------------------------------------------------------------------ القيم الافتراضية ------------------------------------------------------------------ */

const months = (value: number): Duration => ({ value, unit: "months" });

const BUILTIN_TYPES: ContractTypeSetting[] = [
  { id: "fixed", name: "عقد محدد المدة", builtin: true, enabled: true, requiresEndDate: true, defaultDuration: months(12), renewalDuration: months(12) },
  { id: "permanent", name: "عقد غير محدد المدة", builtin: true, enabled: true, requiresEndDate: false, defaultDuration: null, renewalDuration: null },
  { id: "temporary", name: "عقد مؤقت", builtin: true, enabled: true, requiresEndDate: true, defaultDuration: months(6), renewalDuration: months(6) },
  { id: "part-time", name: "عقد دوام جزئي", builtin: true, enabled: true, requiresEndDate: true, defaultDuration: months(12), renewalDuration: months(12) },
];

/** بنود مبدئية عامة قابلة للتعديل؛ يُنصح بمراجعتها قانونياً قبل الاعتماد. */
const DEFAULT_CLAUSES: ContractClause[] = [
  { id: "cl-parties", title: "أطراف العقد", enabled: true,
    body: "أُبرم هذا العقد رقم {{contract_number}} بين المنشأة (الطرف الأول) والسيد/السيدة {{employee_name}} (الطرف الثاني)، كود الموظف {{employee_code}}." },
  { id: "cl-job", title: "الوظيفة والقسم", enabled: true,
    body: "يعمل الطرف الثاني بوظيفة {{job_title}} في قسم {{department}}، ويلتزم بأداء المهام المسندة إليه وفق لوائح المنشأة." },
  { id: "cl-term", title: "مدة العقد", enabled: true,
    body: "نوع العقد: {{contract_type}}. يبدأ العقد من {{start_date}}، وينتهي في {{end_date}} إن كان محدد المدة." },
  { id: "cl-probation", title: "فترة الاختبار", enabled: true,
    body: "يخضع الطرف الثاني لفترة اختبار مدتها {{probation_days}} يوماً من تاريخ بداية العقد." },
  { id: "cl-confidential", title: "السرية", enabled: true,
    body: "يلتزم الطرف الثاني بالمحافظة على سرية بيانات المرضى والمنشأة أثناء العمل وبعد انتهاء العقد." },
];

export function defaultPolicy(): ContractPolicy {
  return {
    version: 0,
    updatedAt: null,
    updatedBy: null,
    types: BUILTIN_TYPES.map((t) => ({ ...t, defaultDuration: t.defaultDuration && { ...t.defaultDuration }, renewalDuration: t.renewalDuration && { ...t.renewalDuration } })),
    probation: { enabled: true, days: 90, allowOverride: true },
    alerts: { enabled: true, daysBefore: [90, 60, 30, 15], recipients: ["hr"] },
    renewal: { mode: "approval" },
    clauses: DEFAULT_CLAUSES.map((c) => ({ ...c })),
    approval: { required: true, creators: ["hr"], reviewers: ["department-head"], approvers: ["general-manager"], preventSelfApproval: true },
    numbering: { mode: "year-serial", prefix: "", digits: 4 },
  };
}

export const newPolicyId = (p: "ct" | "cl") => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** مدة افتراضية عند تفعيل «يلزم تاريخ انتهاء» لنوع كان مفتوحاً. */
export const fallbackDuration = (): Duration => months(12);

/* ------------------------------------------------------------------ القراءة الآمنة ------------------------------------------------------------------ */

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const intIn = (v: unknown, min: number, max: number, d: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : d;
const roles = (v: unknown, d: ApproverId[]): ApproverId[] =>
  Array.isArray(v) ? [...new Set(v)].filter((r): r is ApproverId => APPROVERS.some((a) => a.id === r)) : d;

/** عدد الأشهر المكافئ لمدة (للمقارنة بالحد الأقصى). */
export const durationInMonths = (d: Duration) => (d.unit === "years" ? d.value * 12 : d.value);

function normDuration(v: unknown, d: Duration): Duration {
  if (!isRec(v)) return d;
  const unit: DurationUnit = v.unit === "years" ? "years" : "months";
  const value = typeof v.value === "number" && Number.isInteger(v.value) && v.value >= 1 ? v.value : d.value;
  const out = { value, unit };
  return durationInMonths(out) <= MAX_DURATION_MONTHS ? out : d;
}

function normType(raw: unknown, base?: ContractTypeSetting): ContractTypeSetting | null {
  if (!isRec(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const name = str(raw.name).replace(/\s+/g, " ").trim().slice(0, MAX_TYPE_NAME) || base?.name || "";
  if (!name) return null;
  const requiresEndDate = bool(raw.requiresEndDate, base?.requiresEndDate ?? true);
  return {
    id: raw.id,
    name,
    builtin: !!base,
    enabled: bool(raw.enabled, base?.enabled ?? true),
    requiresEndDate,
    defaultDuration: requiresEndDate ? normDuration(raw.defaultDuration, base?.defaultDuration ?? fallbackDuration()) : null,
    renewalDuration: requiresEndDate ? normDuration(raw.renewalDuration, base?.renewalDuration ?? fallbackDuration()) : null,
  };
}

/** يضبط أي مدخل (محفوظ أو تالف أو ناقص) على سياسة صالحة؛ الحقول التالفة تعود لقيمتها الافتراضية. */
export function normalizePolicy(input: unknown): ContractPolicy {
  const d = defaultPolicy();
  if (!isRec(input)) return d;

  // الأنواع الأساسية تبقى دائماً (بترتيبها الثابت)، ثم الأنواع المضافة بترتيب حفظها.
  const rawTypes = Array.isArray(input.types) ? input.types : [];
  const byId = new Map<string, unknown>();
  for (const t of rawTypes) if (isRec(t) && typeof t.id === "string") byId.set(t.id, t);
  const types: ContractTypeSetting[] = d.types.map((b) => normType(byId.get(b.id) ?? b, b) ?? b);
  const seen = new Set(types.map((t) => t.id));
  for (const t of rawTypes) {
    const n = isRec(t) && typeof t.id === "string" && !seen.has(t.id) ? normType(t) : null;
    if (n) { types.push({ ...n, builtin: false }); seen.add(n.id); }
  }

  const pr = isRec(input.probation) ? input.probation : {};
  const al = isRec(input.alerts) ? input.alerts : {};
  const alertDays = Array.isArray(al.daysBefore)
    ? [...new Set(al.daysBefore.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= MAX_ALERT_DAYS))].sort((a, b) => b - a)
    : d.alerts.daysBefore;
  const rn = isRec(input.renewal) ? input.renewal : {};
  const ap = isRec(input.approval) ? input.approval : {};
  const nm = isRec(input.numbering) ? input.numbering : {};

  const clauses: ContractClause[] = Array.isArray(input.clauses)
    ? input.clauses.flatMap((c): ContractClause[] =>
      isRec(c) && typeof c.id === "string" && c.id
        ? [{ id: c.id, title: str(c.title).slice(0, MAX_CLAUSE_TITLE), body: str(c.body).slice(0, MAX_CLAUSE_BODY), enabled: bool(c.enabled, true) }]
        : [])
    : d.clauses;

  const prefix = str(nm.prefix);
  return {
    version: typeof input.version === "number" && Number.isInteger(input.version) && input.version >= 0 ? input.version : 0,
    updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : null,
    updatedBy: typeof input.updatedBy === "string" ? input.updatedBy : null,
    types,
    probation: { enabled: bool(pr.enabled, d.probation.enabled), days: intIn(pr.days, 1, MAX_PROBATION_DAYS, d.probation.days), allowOverride: bool(pr.allowOverride, d.probation.allowOverride) },
    alerts: { enabled: bool(al.enabled, d.alerts.enabled), daysBefore: alertDays, recipients: roles(al.recipients, d.alerts.recipients) },
    renewal: { mode: rn.mode === "auto" || rn.mode === "manual" || rn.mode === "approval" ? rn.mode : d.renewal.mode },
    clauses,
    approval: {
      required: bool(ap.required, d.approval.required),
      creators: roles(ap.creators, d.approval.creators),
      reviewers: roles(ap.reviewers, d.approval.reviewers),
      approvers: roles(ap.approvers, d.approval.approvers),
      preventSelfApproval: bool(ap.preventSelfApproval, d.approval.preventSelfApproval),
    },
    numbering: {
      mode: nm.mode === "serial" ? "serial" : "year-serial",
      prefix: PREFIX_RE.test(prefix) && prefix.length <= MAX_PREFIX ? prefix : "",
      digits: intIn(nm.digits, MIN_SERIAL_DIGITS, MAX_SERIAL_DIGITS, d.numbering.digits),
    },
  };
}

/** قراءة آمنة: عند غياب البيانات أو تلفها تُعرض القيم الافتراضية (ولا يُكتب شيء). */
export function loadContractPolicy(): ContractPolicy {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? defaultPolicy() : normalizePolicy(JSON.parse(raw));
  } catch {
    return defaultPolicy();
  }
}

/**
 * يحفظ السياسة بعد ضبطها ويزيد رقم الإصدار. يعيد السياسة المحفوظة، أو null إذا تعذّر التخزين.
 * التحقق (validatePolicy) مسؤولية المستدعي قبل الحفظ.
 */
export function saveContractPolicy(policy: ContractPolicy, updatedBy: string | null = null): ContractPolicy | null {
  const next: ContractPolicy = { ...normalizePolicy(policy), version: policy.version + 1, updatedAt: new Date().toISOString(), updatedBy };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); return next; } catch { return null; }
}

/* ------------------------------------------------------------------ التحقق ------------------------------------------------------------------ */

export interface PolicyIssue {
  tab: PolicyTab;
  /** مفتاح الحقل لتمييزه في الواجهة، مثل types.<id>.name */
  key: string;
  message: string;
}

/** مسموح: حروف عربية/لاتينية وأرقام وشرطة وشرطة سفلية. */
const PREFIX_RE = /^[A-Za-z0-9\u0600-\u06FF_-]*$/;
const VARIABLE_RE = /\{\{([^{}]*)\}\}/g;

/** أسماء المتغيرات غير المعروفة داخل نص، ومعها «{{» أو «}}» غير مكتملة. */
export function clauseProblems(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(VARIABLE_RE)) {
    const name = m[1].trim();
    if (!VARIABLE_IDS.includes(name)) out.push(`المتغير {{${name}}} غير معروف.`);
  }
  if (/\{\{|\}\}/.test(body.replace(VARIABLE_RE, ""))) out.push("يوجد متغير غير مكتمل (تأكد من إغلاق {{ و }}).");
  return out;
}

const durationError = (d: Duration | null, what: string): string | null => {
  if (!d || !Number.isInteger(d.value) || d.value < 1) return `${what}: أدخل مدة صحيحة (1 فأكثر).`;
  if (durationInMonths(d) > MAX_DURATION_MONTHS) return `${what}: المدة لا تزيد عن ${MAX_DURATION_MONTHS / 12} سنوات.`;
  return null;
};

export function validatePolicy(p: ContractPolicy): PolicyIssue[] {
  const out: PolicyIssue[] = [];
  const add = (tab: PolicyTab, key: string, message: string) => out.push({ tab, key, message });

  // أنواع العقود
  const names = new Set<string>();
  for (const t of p.types) {
    const name = t.name.replace(/\s+/g, " ").trim();
    if (!name) add("types", `types.${t.id}.name`, "اسم نوع العقد مطلوب.");
    else if (name.length > MAX_TYPE_NAME) add("types", `types.${t.id}.name`, `اسم نوع العقد لا يزيد عن ${MAX_TYPE_NAME} حرفاً.`);
    else if (names.has(normalizeArabic(name))) add("types", `types.${t.id}.name`, `اسم النوع «${name}» مكرر.`);
    names.add(normalizeArabic(name));
  }
  if (!p.types.some((t) => t.enabled)) add("types", "types.enabled", "فعّل نوع عقد واحداً على الأقل.");

  // المدد والتجديد لكل نوع يلزمه تاريخ انتهاء
  for (const t of p.types) {
    if (!t.requiresEndDate) continue;
    const e1 = durationError(t.defaultDuration, `المدة الافتراضية لـ«${t.name}»`);
    if (e1) add("durations", `durations.${t.id}`, e1);
    const e2 = durationError(t.renewalDuration, `مدة التجديد لـ«${t.name}»`);
    if (e2) add("renewal", `renewal.${t.id}`, e2);
  }

  // فترة الاختبار
  if (p.probation.enabled && !(Number.isInteger(p.probation.days) && p.probation.days >= 1 && p.probation.days <= MAX_PROBATION_DAYS)) {
    add("probation", "probation.days", `مدة فترة الاختبار من 1 إلى ${MAX_PROBATION_DAYS} يوماً.`);
  }

  // التنبيهات
  if (p.alerts.enabled) {
    if (p.alerts.daysBefore.length === 0) add("alerts", "alerts.days", "أضف موعد تنبيه واحداً على الأقل.");
    if (p.alerts.daysBefore.some((n) => !Number.isInteger(n) || n < 1 || n > MAX_ALERT_DAYS)) add("alerts", "alerts.days", `مواعيد التنبيه من 1 إلى ${MAX_ALERT_DAYS} يوماً.`);
    if (new Set(p.alerts.daysBefore).size !== p.alerts.daysBefore.length) add("alerts", "alerts.days", "يوجد موعد تنبيه مكرر.");
    if (p.alerts.recipients.length === 0) add("alerts", "alerts.recipients", "اختر جهة واحدة على الأقل تستقبل التنبيهات.");
  }

  // البنود
  for (const c of p.clauses) {
    const title = c.title.trim();
    const body = c.body.trim();
    if (!title) add("clauses", `clauses.${c.id}.title`, "عنوان البند مطلوب.");
    else if (title.length > MAX_CLAUSE_TITLE) add("clauses", `clauses.${c.id}.title`, `عنوان البند لا يزيد عن ${MAX_CLAUSE_TITLE} حرفاً.`);
    if (!body) add("clauses", `clauses.${c.id}.body`, `نص البند «${title || "بدون عنوان"}» مطلوب.`);
    else if (body.length > MAX_CLAUSE_BODY) add("clauses", `clauses.${c.id}.body`, `نص البند لا يزيد عن ${MAX_CLAUSE_BODY} حرف.`);
    for (const m of clauseProblems(c.body)) add("clauses", `clauses.${c.id}.body`, `البند «${title || "بدون عنوان"}»: ${m}`);
  }

  // الاعتماد
  if (p.approval.required) {
    if (p.approval.creators.length === 0) add("approval", "approval.creators", "حدّد جهة واحدة على الأقل لإنشاء العقود.");
    if (p.approval.approvers.length === 0) add("approval", "approval.approvers", "حدّد جهة واحدة على الأقل لاعتماد العقود.");
  }

  // الترقيم
  if (p.numbering.prefix.length > MAX_PREFIX) add("numbering", "numbering.prefix", `البادئة لا تزيد عن ${MAX_PREFIX} أحرف.`);
  else if (!PREFIX_RE.test(p.numbering.prefix)) add("numbering", "numbering.prefix", "البادئة: حروف وأرقام وشرطة (-) أو (_) فقط، بلا مسافات.");
  if (!Number.isInteger(p.numbering.digits) || p.numbering.digits < MIN_SERIAL_DIGITS || p.numbering.digits > MAX_SERIAL_DIGITS) {
    add("numbering", "numbering.digits", `عدد خانات الرقم المتسلسل من ${MIN_SERIAL_DIGITS} إلى ${MAX_SERIAL_DIGITS}.`);
  }
  return out;
}

/* ------------------------------------------------------------------ واجهة الاستخدام لشاشة العقود (لاحقاً) ------------------------------------------------------------------ */

/** الأنواع المسموح اختيارها عند إنشاء عقد جديد. */
export const enabledContractTypes = (p: ContractPolicy): ContractTypeSetting[] => p.types.filter((t) => t.enabled);

/** هل يصلح هذا النوع لتسجيل عقد جديد؟ (غير المفعّل أو غير الموجود مرفوض). */
export const isContractTypeAllowed = (p: ContractPolicy, typeId: string): boolean => p.types.some((t) => t.id === typeId && t.enabled);

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** يضيف مدة إلى تاريخ ISO؛ إن لم يوجد اليوم في الشهر الهدف يُستخدم آخر يوم فيه. يعيد null لتاريخ غير صالح. */
export function addDuration(startIso: string, d: Duration): string | null {
  const m = ISO_RE.exec(startIso);
  if (!m) return null;
  const [y, mo, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, day));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== day) return null;
  const total = mo - 1 + durationInMonths(d);
  const ty = y + Math.floor(total / 12);
  const tm = total % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(ty, tm, Math.min(day, last))));
}

/**
 * تاريخ النهاية الافتراضي: بداية العقد + المدة − يوم واحد (عقد 12 شهراً يبدأ 2026-01-01 ينتهي 2026-12-31).
 * يعيد null للنوع الذي لا يلزمه تاريخ انتهاء أو لتاريخ بداية غير صالح.
 */
export function defaultContractEnd(type: ContractTypeSetting, startIso: string): string | null {
  if (!type.requiresEndDate || !type.defaultDuration) return null;
  const next = addDuration(startIso, type.defaultDuration);
  return next ? shiftDays(next, -1) : null;
}

function shiftDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1, d + delta)));
}

/** تواريخ التنبيه (تصاعدياً) لعقد تاريخ انتهائه الفعلي endIso؛ لا شيء إذا كانت التنبيهات معطّلة. */
export function contractAlertDates(p: ContractPolicy, endIso: string): string[] {
  if (!p.alerts.enabled || !ISO_RE.test(endIso)) return [];
  return [...new Set(p.alerts.daysBefore)].map((n) => shiftDays(endIso, -n)).sort();
}

/** يستبدل المتغيرات المعروفة بقيمها؛ المتغير بلا قيمة يبقى كما هو ليظهر النقص بدل أن يُخفى. */
export function renderClauseText(body: string, values: Partial<Record<ClauseVariableId, string>>): string {
  return body.replace(VARIABLE_RE, (whole, raw: string) => {
    const v = values[raw.trim() as ClauseVariableId];
    return v === undefined || v === "" ? whole : v;
  });
}

/** مثال على بند بقيم تجريبية (للمعاينة في الشاشة). */
export const SAMPLE_VALUES: Record<ClauseVariableId, string> = Object.fromEntries(CLAUSE_VARIABLES.map((v) => [v.id, v.sample])) as Record<ClauseVariableId, string>;

/* ------------------------------------------------------------------ ترقيم العقود ------------------------------------------------------------------ */

export type ContractNumbering = ContractPolicy["numbering"];

export function formatContractNumber(n: ContractNumbering, year: number, serial: number): string {
  const s = String(serial).padStart(n.digits, "0");
  const head = n.prefix ? `${n.prefix}-` : "";
  return n.mode === "year-serial" ? `${head}${year}-${s}` : `${head}${s}`;
}

interface NumbersState { counters: Record<string, number>; issued: string[] }

function readNumbers(): NumbersState {
  try {
    const p = JSON.parse(localStorage.getItem(NUMBERS_KEY) ?? "null") as unknown;
    if (!isRec(p)) return { counters: {}, issued: [] };
    const counters: Record<string, number> = {};
    if (isRec(p.counters)) for (const [k, v] of Object.entries(p.counters)) if (typeof v === "number" && Number.isInteger(v) && v >= 0) counters[k] = v;
    return { counters, issued: Array.isArray(p.issued) ? p.issued.filter((s): s is string => typeof s === "string") : [] };
  } catch {
    return { counters: {}, issued: [] };
  }
}

/** عدّاد السنة (أو العام عند الترقيم المتسلسل فقط): مستقل عن البادئة وعدد الخانات حتى لا يتغير بتغييرهما. */
const scopeOf = (n: ContractNumbering, year: number) => (n.mode === "year-serial" ? `y${year}` : "all");

/** أول رقم متاح لم يُصرف من قبل (دون حفظ). */
function nextFree(n: ContractNumbering, year: number, state: NumbersState): { serial: number; number: string } {
  const issued = new Set(state.issued);
  let serial = (state.counters[scopeOf(n, year)] ?? 0) + 1;
  let number = formatContractNumber(n, year, serial);
  while (issued.has(number)) { serial += 1; number = formatContractNumber(n, year, serial); }
  return { serial, number };
}

/** الرقم التالي كمعاينة فقط؛ لا يستهلكه. */
export const peekNextContractNumber = (n: ContractNumbering, year: number): string => nextFree(n, year, readNumbers()).number;

/**
 * يصرف رقماً جديداً ويحجزه نهائياً: العدّاد لا يرجع للخلف، والرقم المصروف يبقى محجوزاً حتى لو أُلغي العقد،
 * ولا يتكرر حتى لو تغيّر شكل الترقيم لاحقاً. الصرف والحفظ داخل قفل واحد (Web Locks) كي لا يتكرر بين تبويبين.
 * يعيد null إذا تعذّر التخزين (ولا يُصرف رقم).
 */
export function issueContractNumber(n: ContractNumbering, year: number): Promise<string | null> {
  const run = (): string | null => {
    const state = readNumbers();
    const { serial, number } = nextFree(n, year, state);
    const next: NumbersState = { counters: { ...state.counters, [scopeOf(n, year)]: serial }, issued: [...state.issued, number] };
    try { localStorage.setItem(NUMBERS_KEY, JSON.stringify(next)); return number; } catch { return null; }
  };
  return typeof navigator !== "undefined" && navigator.locks
    ? (navigator.locks.request("clinic.contractNumbers", run) as Promise<string | null>)
    : Promise.resolve(run());
}

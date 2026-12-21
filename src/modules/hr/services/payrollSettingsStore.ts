/**
 * إعدادات الرواتب (الإعدادات ← الموارد البشرية ← إعدادات الرواتب).
 *
 * - مفتاح مستقل في localStorage يبدأ بـ clinic. ليدخل في النسخ الاحتياطي.
 * - هذا الملف تعريف للإعدادات فقط: لا يحسب أي راتب. خدمة payrollCalc (لاحقاً) هي التي ستقرأ
 *   هذه البنية عبر loadPayrollSettings() وتطبّق فقط السياسات «المفعّلة» (انظر isPolicyActive).
 * - القيم الافتراضية آمنة: لا تُفعَّل أي سياسة خصم أو إضافي قبل أن يضبطها المستخدم ويحفظها.
 * - القراءة لا تكتب شيئاً في التخزين.
 * - القيم الرقمية المكتوبة في الحقول (المعاملات) تُحفظ نصاً كما في كارت الموظف، وتُحوَّل عند الحاجة بـ parseFactor.
 */
import { MOVEMENT_STATUSES } from "./movementsStore.ts";
import { CARD_LINE_OPTIONS } from "./employeeCardStore.ts";

export const PAYROLL_SETTINGS_KEY = "clinic.hr.payrollSettings.v1";
export const PAYROLL_SETTINGS_VERSION = 1;

/* ---------- الثوابت والقوائم ---------- */

export const CURRENCIES = [
  { code: "EGP", label: "جنيه مصري (ج.م)" },
  { code: "SAR", label: "ريال سعودي (ر.س)" },
  { code: "AED", label: "درهم إماراتي (د.إ)" },
  { code: "USD", label: "دولار أمريكي ($)" },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

export const CYCLES = [{ id: "monthly", label: "شهري" }] as const;
export type PayrollCycle = (typeof CYCLES)[number]["id"];

/** أقصى يوم لبداية الدورة: 28 حتى يوجد في كل الشهور. */
export const MAX_CYCLE_START_DAY = 28;

export const CALC_METHODS = [
  { id: "policy", label: "حسب سياسة الرواتب" },
  { id: "card", label: "حسب كارت الموظف" },
] as const;
export type DefaultCalcMethod = (typeof CALC_METHODS)[number]["id"];

/** أساس الراتب كما يُعرَّف في كارت الموظف/نظام المرتب. */
export type PayBasis = "monthly" | "hourly" | "shift";
export const PAY_BASIS_LABEL: Record<PayBasis, string> = { monthly: "الراتب الشهري", hourly: "الراتب بالساعة", shift: "الراتب بالشيفت" };

export interface MethodOption<T extends string> { id: T; label: string; hint: string }

export const MONTHLY_METHODS: MethodOption<"calendarDays" | "workingDays">[] = [
  { id: "calendarDays", label: "القسمة على أيام الشهر", hint: "قيمة اليوم = الراتب ÷ عدد أيام الشهر التقويمية." },
  { id: "workingDays", label: "القسمة على أيام العمل الشهرية", hint: "قيمة اليوم = الراتب ÷ أيام العمل الشهرية المسجّلة في كارت الموظف." },
];
export const HOURLY_METHODS: MethodOption<"missedHours">[] = [
  { id: "missedHours", label: "الساعات الغائبة × مبلغ الساعة", hint: "يُخصم عدد الساعات غير المنجزة بمبلغ الساعة المسجّل في الكارت." },
];
export const SHIFT_METHODS: MethodOption<"shiftValue">[] = [
  { id: "shiftValue", label: "الشيفتات الغائبة × مبلغ الشيفت", hint: "يُخصم عدد الشيفتات الغائبة بمبلغ الشيفت المسجّل في الكارت." },
];

/* ---------- الأنواع ---------- */

export type MonthlyMethod = "unset" | (typeof MONTHLY_METHODS)[number]["id"];
export type HourlyMethod = "unset" | (typeof HOURLY_METHODS)[number]["id"];
export type ShiftMethod = "unset" | (typeof SHIFT_METHODS)[number]["id"];

export interface PolicyItem<M extends string> { enabled: boolean; method: M }

/** سياسة خصم لكل أساس راتب على حدة (تُستخدم للغياب وللإجازة بدون راتب بشكل مستقل). */
export interface BasisPolicy {
  monthly: PolicyItem<MonthlyMethod>;
  hourly: PolicyItem<HourlyMethod>;
  shift: PolicyItem<ShiftMethod>;
}

export type LateSource = "employeeCard" | "fixedSystem";
export interface LateItem { enabled: boolean; source: LateSource; systemId: string }

export type OvertimeSource = "unset" | "attendance" | "movements";
export type NormalFactorSource = "shift" | "fixed";

export interface TypeSetting { include: boolean }
/** مصدر الحوافز والمكافآت ثابت: الحركات المعتمدة من شاشة «خصومات وإضافات». بنود الكارت لا تدخل إلا لو اختارها المستخدم في allowances.cardLines. */
export type IncentivesSource = "movements";

export interface PayrollSettings {
  version: number;
  updatedAt: string;
  updatedBy: string;
  general: {
    currency: CurrencyCode;
    cycle: PayrollCycle;
    cycleStartDay: number;
    showRunAfterApproval: boolean;
    autoCloseAfterPayment: boolean;
    defaultCalcMethod: DefaultCalcMethod;
    print: { showLogo: boolean; includeInsuranceTaxDetails: boolean };
    notes: string;
  };
  absenceLate: {
    absence: BasisPolicy;
    unpaidLeave: BasisPolicy;
    late: LateItem;
    earlyLeave: LateItem;
  };
  overtime: {
    enabled: boolean;
    /** مصدر واحد فقط للإضافي حتى لا يُحتسب مرتين (من الحضور أو من الحركات المعتمدة). */
    source: OvertimeSource;
    normal: { factorSource: NormalFactorSource; fixedFactor: string };
    restDay: { enabled: boolean; factor: string };
    holiday: { enabled: boolean; factor: string };
  };
  allowances: {
    /** حالات الحركة التي تُحتسب (للإضافات والخصومات معاً). */
    countedStatuses: string[];
    incentivesSource: IncentivesSource;
    /** مفتاحها اسم نوع الحركة كما يُحفظ في الحركات. */
    types: Record<string, TypeSetting>;
    /** بنود «بنود إضافية للراتب» في كارت الموظف التي تدخل في الراتب (مفتاحها معرّف البند الثابت). الافتراضي: لا شيء. */
    cardLines: Record<string, TypeSetting>;
  };
  deductions: {
    /** محجوزة للتوسعة: غير مهيأة لعدم وجود قواعد ومصادر بيانات مكتملة. */
    insurance: { configured: false };
    tax: { configured: false };
    advances: { configured: false };
    types: Record<string, TypeSetting>;
  };
  approval: {
    recalcBeforeApproval: boolean;
    requireConfirmation: boolean;
    recordApprover: boolean;
    /** ثابتان إلزاميان: نسخة ثابتة عند الاعتماد ومنع تعديل المعتمد. */
    snapshotOnApproval: true;
    lockApproved: true;
    /** المسؤول عن كل مرحلة (انظر ResponsibleRole). غير مُلزِم تقنياً حتى يُنفَّذ نظام المستخدمين والصلاحيات. */
    responsibles: {
      review: ResponsibleChoice;
      send: SendResponsibleChoice;
      disburse: ResponsibleChoice;
    };
  };
}

/**
 * المسؤولون عن مراحل دورة الرواتب. «جهات» وظيفية فقط (لا مستخدمين ولا أدوار حقيقية): لا يوجد بعد نظام مستخدمين وصلاحيات،
 * فهذه الإعدادات تُحفظ وتُقرأ وتجهَّز للربط المستقبلي، ولا تمنع أي مستخدم (ومنه admin) من أي إجراء.
 * القيمة الفارغة = لم تُحدَّد بعد (الوضع قبل هذه الإعدادات).
 */
export type ResponsibleRole = "hr" | "finance";
export type ResponsibleChoice = ResponsibleRole | "";
export type SendResponsibleChoice = ResponsibleRole | "sameAsReview" | "";
export type PayrollStage = "review" | "send" | "disburse";

export const RESPONSIBLE_ROLES: readonly { id: ResponsibleRole; label: string }[] = [
  { id: "hr", label: "مسؤول الموارد البشرية" },
  { id: "finance", label: "المدير المالي" },
];
export const SAME_AS_REVIEW_LABEL = "نفس المسؤول المحدد لمراجعة واعتماد الرواتب";
export const RESPONSIBLE_LABEL: Record<ResponsibleRole, string> = { hr: "مسؤول الموارد البشرية", finance: "المدير المالي" };

/** الجهة الفعلية لمرحلة (يحلّ «نفس مسؤول المراجعة» تلقائياً من الإعداد الأول). null = غير محدَّدة. */
export function resolveStageResponsible(settings: Pick<PayrollSettings, "approval">, stage: PayrollStage): ResponsibleRole | null {
  const r = settings.approval.responsibles;
  const pick = (v: string): ResponsibleRole | null => (v === "hr" || v === "finance" ? v : null);
  if (stage === "review") return pick(r?.review ?? "");
  if (stage === "disburse") return pick(r?.disburse ?? "");
  return r?.send === "sameAsReview" ? pick(r.review) : pick(r?.send ?? "");
}

export const PAYROLL_RUN_STATUSES = [
  { id: "draft", label: "مسودة", hint: "رواتب بلا موظفين بعد؛ الاحتساب تجريبي وليس اعتماداً مالياً." },
  { id: "needsReview", label: "يحتاج مراجعة", hint: "محسوب تجريبياً وفيه موظفون يحتاجون مراجعة أو غير مؤهلين؛ يمكن اعتماده استثنائياً بسبب وإقرار." },
  { id: "ready", label: "جاهز للاعتماد", hint: "كل الموظفين مؤهلون وبانتظار التأكيد النهائي." },
  { id: "approved", label: "معتمد", hint: "نسخة ثابتة لا يمكن تعديلها." },
  { id: "approvedExceptional", label: "معتمد استثنائياً", hint: "اعتُمد رغم ملاحظات أو نواقص، مع حفظ السبب والملاحظات؛ نسخة ثابتة لا تُعدَّل." },
  { id: "pendingDisbursement", label: "بانتظار الصرف", hint: "أُرسل للصرف بعد الاعتماد؛ لا يعني أن الرواتب دُفعت." },
  { id: "disbursed", label: "تم الصرف", hint: "سُجّل الصرف الفعلي (تاريخه وطريقته)." },
  { id: "closed", label: "مغلق", hint: "أُغلق بعد الصرف؛ يبقى سجل الاعتماد محفوظاً." },
] as const;

/* ---------- الافتراضي الآمن ---------- */

const offPolicy = (): BasisPolicy => ({
  monthly: { enabled: false, method: "unset" },
  hourly: { enabled: false, method: "unset" },
  shift: { enabled: false, method: "unset" },
});

export function defaultPayrollSettings(): PayrollSettings {
  return {
    version: PAYROLL_SETTINGS_VERSION,
    updatedAt: "",
    updatedBy: "",
    general: {
      currency: "EGP", cycle: "monthly", cycleStartDay: 1,
      showRunAfterApproval: true, autoCloseAfterPayment: false,
      defaultCalcMethod: "policy",
      print: { showLogo: true, includeInsuranceTaxDetails: false },
      notes: "",
    },
    absenceLate: {
      absence: offPolicy(),
      unpaidLeave: offPolicy(),
      late: { enabled: false, source: "employeeCard", systemId: "" },
      earlyLeave: { enabled: false, source: "employeeCard", systemId: "" },
    },
    overtime: {
      enabled: false, source: "unset",
      normal: { factorSource: "shift", fixedFactor: "" },
      restDay: { enabled: false, factor: "" },
      holiday: { enabled: false, factor: "" },
    },
    allowances: { countedStatuses: ["موافقة", "تم بالفعل"], incentivesSource: "movements", types: {}, cardLines: {} },
    deductions: {
      insurance: { configured: false }, tax: { configured: false }, advances: { configured: false },
      types: {},
    },
    approval: { recalcBeforeApproval: true, requireConfirmation: true, recordApprover: true, snapshotOnApproval: true, lockApproved: true, responsibles: { review: "", send: "", disburse: "" } },
  };
}

/* ---------- أدوات ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);

/** تحويل نص معامل (أرقام عربية/لاتينية) إلى رقم؛ NaN إن لم يكن رقماً. */
export function parseFactor(s: string): number {
  const t = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/[,٬\s]/g, "");
  const n = Number(t || NaN);
  return Number.isFinite(n) ? n : NaN;
}

const normPolicyItem = <M extends string>(v: unknown, allowed: readonly M[]): PolicyItem<M | "unset"> => {
  const o = isObj(v) ? v : {};
  const method = oneOf<M | "unset">(o.method, [...allowed, "unset"], "unset");
  // لا تفعيل بلا طريقة محددة.
  return { enabled: method !== "unset" && bool(o.enabled, false), method };
};

const normBasisPolicy = (v: unknown): BasisPolicy => {
  const o = isObj(v) ? v : {};
  return {
    monthly: normPolicyItem(o.monthly, MONTHLY_METHODS.map((m) => m.id)),
    hourly: normPolicyItem(o.hourly, HOURLY_METHODS.map((m) => m.id)),
    shift: normPolicyItem(o.shift, SHIFT_METHODS.map((m) => m.id)),
  };
};

const normLate = (v: unknown): LateItem => {
  const o = isObj(v) ? v : {};
  const source = oneOf<LateSource>(o.source, ["employeeCard", "fixedSystem"], "employeeCard");
  const systemId = str(o.systemId);
  return { enabled: bool(o.enabled, false), source, systemId };
};

const normTypes = (v: unknown): Record<string, TypeSetting> => {
  const out: Record<string, TypeSetting> = {};
  if (!isObj(v)) return out;
  for (const [name, s] of Object.entries(v)) {
    if (name.trim() && isObj(s)) out[name] = { include: bool(s.include, false) };
  }
  return out;
};

/** دمج أي قيمة محفوظة مع الافتراضي: حقول ناقصة أو تالفة تعود للقيمة الآمنة. */
export function normalizePayrollSettings(raw: unknown): PayrollSettings {
  const d = defaultPayrollSettings();
  if (!isObj(raw)) return d;
  const g = isObj(raw.general) ? raw.general : {};
  const pr = isObj(g.print) ? g.print : {};
  const al = isObj(raw.absenceLate) ? raw.absenceLate : {};
  const ov = isObj(raw.overtime) ? raw.overtime : {};
  const ovn = isObj(ov.normal) ? ov.normal : {};
  const ovr = isObj(ov.restDay) ? ov.restDay : {};
  const ovh = isObj(ov.holiday) ? ov.holiday : {};
  const am = isObj(raw.allowances) ? raw.allowances : {};
  const de = isObj(raw.deductions) ? raw.deductions : {};
  const ap = isObj(raw.approval) ? raw.approval : {};
  const rs = isObj(ap.responsibles) ? ap.responsibles : {};

  const day = typeof g.cycleStartDay === "number" && Number.isInteger(g.cycleStartDay) && g.cycleStartDay >= 1 && g.cycleStartDay <= MAX_CYCLE_START_DAY
    ? g.cycleStartDay : d.general.cycleStartDay;
  const statuses = Array.isArray(am.countedStatuses)
    ? MOVEMENT_STATUSES.filter((s) => (am.countedStatuses as unknown[]).includes(s)) as string[]
    : d.allowances.countedStatuses;

  const overtimeSource = oneOf<OvertimeSource>(ov.source, ["unset", "attendance", "movements"], "unset");
  const fixed = str(ovn.fixedFactor);
  const restFactor = str(ovr.factor);
  const holFactor = str(ovh.factor);
  const validFactor = (s: string) => { const n = parseFactor(s); return Number.isFinite(n) && n > 0; };

  return {
    version: PAYROLL_SETTINGS_VERSION,
    updatedAt: str(raw.updatedAt),
    updatedBy: str(raw.updatedBy),
    general: {
      currency: oneOf<CurrencyCode>(g.currency, CURRENCIES.map((c) => c.code), d.general.currency),
      cycle: "monthly",
      cycleStartDay: day,
      showRunAfterApproval: bool(g.showRunAfterApproval, d.general.showRunAfterApproval),
      autoCloseAfterPayment: bool(g.autoCloseAfterPayment, d.general.autoCloseAfterPayment),
      defaultCalcMethod: oneOf<DefaultCalcMethod>(g.defaultCalcMethod, CALC_METHODS.map((m) => m.id), d.general.defaultCalcMethod),
      print: {
        showLogo: bool(pr.showLogo, d.general.print.showLogo),
        includeInsuranceTaxDetails: bool(pr.includeInsuranceTaxDetails, d.general.print.includeInsuranceTaxDetails),
      },
      notes: str(g.notes),
    },
    absenceLate: {
      absence: normBasisPolicy(al.absence),
      unpaidLeave: normBasisPolicy(al.unpaidLeave),
      late: normLate(al.late),
      earlyLeave: normLate(al.earlyLeave),
    },
    overtime: {
      // لا تفعيل بلا مصدر محدد.
      enabled: overtimeSource !== "unset" && bool(ov.enabled, false),
      source: overtimeSource,
      normal: { factorSource: oneOf<NormalFactorSource>(ovn.factorSource, ["shift", "fixed"], "shift"), fixedFactor: fixed },
      restDay: { enabled: validFactor(restFactor) && bool(ovr.enabled, false), factor: restFactor },
      holiday: { enabled: validFactor(holFactor) && bool(ovh.enabled, false), factor: holFactor },
    },
    allowances: {
      countedStatuses: statuses,
      incentivesSource: "movements",
      types: normTypes(am.types),
      // معرّفات البنود المعروفة فقط.
      cardLines: Object.fromEntries(Object.entries(normTypes(am.cardLines)).filter(([id]) => CARD_LINE_OPTIONS.some((o) => o.id === id))),
    },
    deductions: {
      insurance: { configured: false }, tax: { configured: false }, advances: { configured: false },
      types: normTypes(de.types),
    },
    approval: {
      recalcBeforeApproval: bool(ap.recalcBeforeApproval, true),
      requireConfirmation: bool(ap.requireConfirmation, true),
      recordApprover: bool(ap.recordApprover, true),
      snapshotOnApproval: true,
      lockApproved: true,
      responsibles: {
        review: oneOf<ResponsibleChoice>(rs.review, ["", "hr", "finance"], ""),
        send: oneOf<SendResponsibleChoice>(rs.send, ["", "hr", "finance", "sameAsReview"], ""),
        disburse: oneOf<ResponsibleChoice>(rs.disburse, ["", "hr", "finance"], ""),
      },
    },
  };
}

/* ---------- التحقق ---------- */

export type SettingsErrors = Record<string, string>;

/** مفتاح الخطأ = مسار الحقل؛ tab يحدد التبويب الذي يحتوي الخطأ. */
export const ERROR_TAB: Record<string, "general" | "absence" | "overtime" | "allowances" | "deductions" | "approval"> = {
  "general.cycleStartDay": "general",
  "absence.late.systemId": "absence",
  "absence.earlyLeave.systemId": "absence",
  "overtime.source": "overtime",
  "overtime.normal.fixedFactor": "overtime",
  "overtime.restDay.factor": "overtime",
  "overtime.holiday.factor": "overtime",
  "allowances.countedStatuses": "allowances",
};

export function validatePayrollSettings(s: PayrollSettings, knownLateSystemIds?: string[]): SettingsErrors {
  const e: SettingsErrors = {};
  const g = s.general;
  if (!Number.isInteger(g.cycleStartDay) || g.cycleStartDay < 1 || g.cycleStartDay > MAX_CYCLE_START_DAY) {
    e["general.cycleStartDay"] = `يوم بداية الدورة من 1 إلى ${MAX_CYCLE_START_DAY}.`;
  }
  for (const [key, item] of [["late", s.absenceLate.late], ["earlyLeave", s.absenceLate.earlyLeave]] as const) {
    if (!item.enabled || item.source !== "fixedSystem") continue;
    if (!item.systemId) e[`absence.${key}.systemId`] = "اختر نظام التأخير.";
    else if (knownLateSystemIds && !knownLateSystemIds.includes(item.systemId)) e[`absence.${key}.systemId`] = "نظام التأخير المختار لم يعد موجوداً.";
  }
  const o = s.overtime;
  const isPositive = (t: string) => { const n = parseFactor(t); return Number.isFinite(n) && n > 0; };
  if (o.enabled && o.source === "unset") e["overtime.source"] = "حدّد مصدر الإضافي قبل التفعيل.";
  if (o.enabled && o.normal.factorSource === "fixed" && !isPositive(o.normal.fixedFactor)) e["overtime.normal.fixedFactor"] = "أدخل معاملاً أكبر من صفر.";
  if (o.restDay.enabled && !isPositive(o.restDay.factor)) e["overtime.restDay.factor"] = "أدخل معاملاً أكبر من صفر.";
  if (o.holiday.enabled && !isPositive(o.holiday.factor)) e["overtime.holiday.factor"] = "أدخل معاملاً أكبر من صفر.";
  if (s.allowances.countedStatuses.length === 0) e["allowances.countedStatuses"] = "اختر حالة واحدة على الأقل.";
  return e;
}

/* ---------- القراءة والحفظ ---------- */

/** قراءة آمنة: لا تكتب في التخزين، وتعيد الافتراضي الآمن عند الغياب أو التلف. */
export function loadPayrollSettings(): PayrollSettings {
  try {
    const raw = localStorage.getItem(PAYROLL_SETTINGS_KEY);
    if (raw === null) return defaultPayrollSettings();
    return normalizePayrollSettings(JSON.parse(raw));
  } catch {
    return defaultPayrollSettings();
  }
}

export type SaveResult = { ok: true; settings: PayrollSettings } | { ok: false; errors: SettingsErrors; storage?: boolean };

export function savePayrollSettings(draft: PayrollSettings, by: string, knownLateSystemIds?: string[]): SaveResult {
  const clean = normalizePayrollSettings(draft);
  const errors = validatePayrollSettings(clean, knownLateSystemIds);
  if (Object.keys(errors).length) return { ok: false, errors };
  const settings: PayrollSettings = { ...clean, updatedAt: new Date().toISOString(), updatedBy: by };
  try {
    localStorage.setItem(PAYROLL_SETTINGS_KEY, JSON.stringify(settings));
    return { ok: true, settings };
  } catch {
    return { ok: false, errors: {}, storage: true };
  }
}

/* ---------- واجهة القراءة للمحرك لاحقاً (payrollCalc) ---------- */

/** السياسة تُطبَّق فقط إن كانت مفعّلة وبطريقة محددة. */
export const isPolicyActive = (p: PolicyItem<string>): boolean => p.enabled && p.method !== "unset";

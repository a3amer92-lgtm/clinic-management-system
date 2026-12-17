/**
 * أنواع الإجازات (الإعدادات ← الموارد البشرية ← أنواع الإجازات) ومسار الموافقة على طلباتها.
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا يُكتب شيء قبل أن يضغط المستخدم «حفظ».
 * الأنواع ثابتة (لا إضافة ولا حذف)، والمحفوظ هو إعدادات كل نوع فقط.
 */
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";

const STORAGE_KEY = "clinic.hr.leaveTypes.v1";

/** ترتيب العرض مطابق للشاشة المرجعية (من اليمين إلى اليسار، صفاً صفاً). */
export const LEAVE_TYPE_CATALOG = [
  { id: "annual", name: "إجازة سنوية", description: "الرصيد من «نظام الإجازات للموظفين»." },
  { id: "sick", name: "إجازة مرضية", description: "بشهادة طبية. التأمينات تعوّض المؤمن عليه عن الإجازة المرضية الطويلة." },
  { id: "unpaid", name: "إجازة بدون راتب", description: "يُخصم أجر كل يوم منها." },
  { id: "casual", name: "إجازة عارضة", description: "لظرف طارئ؛ في قانون العمل تُحتسب من رصيد الإجازة السنوية." },
  { id: "maternity", name: "إجازة وضع (أمومة)", description: "للموظفة عند الوضع." },
  { id: "other", name: "إجازة أخرى", description: "أي إجازة أخرى توافق عليها الإدارة." },
  { id: "hajj", name: "إجازة حج", description: "مرة في مدة الخدمة عادةً." },
  { id: "marriage", name: "إجازة زواج", description: "إجازة زواج الموظف." },
  { id: "bereavement", name: "إجازة وفاة قريب", description: "وفاة أحد الأقارب." },
  { id: "exams", name: "إجازة امتحانات", description: "أيام امتحانات الموظف الدارس." },
] as const;

export type LeaveTypeId = (typeof LEAVE_TYPE_CATALOG)[number]["id"];

export interface LeaveTypeSetting {
  /** متاحة */
  available: boolean;
  /** true = مدفوعة، false = تُخصم من الراتب */
  paid: boolean;
  /** الأيام في السنة، و null = بلا حد */
  daysPerYear: number | null;
  /** تُحتسب من رصيد الإجازة السنوية */
  deductsAnnual: boolean;
}

export const APPROVERS = [
  { id: "direct-manager", label: "المدير المباشر" },
  { id: "department-head", label: "رئيس القسم" },
  { id: "hr", label: "الموارد البشرية" },
  { id: "general-manager", label: "المدير العام" },
] as const;

export type ApproverId = (typeof APPROVERS)[number]["id"];

export interface LeaveTypesConfig {
  types: Record<LeaveTypeId, LeaveTypeSetting>;
  /** خطوات الموافقة بالترتيب (خطوة واحدة على الأقل). */
  approvalSteps: ApproverId[];
}

export function defaultLeaveTypes(): LeaveTypesConfig {
  const types = {} as Record<LeaveTypeId, LeaveTypeSetting>;
  for (const { id } of LEAVE_TYPE_CATALOG) {
    types[id] = {
      available: id !== "bereavement" && id !== "exams",
      paid: id !== "unpaid",
      daysPerYear: null,
      deductsAnnual: false,
    };
  }
  return { types, approvalSteps: ["direct-manager"] };
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** يضبط القيم المتناقضة: السنوية متاحة ومدفوعة دائماً، وغير المدفوعة لا تُحتسب من الرصيد. */
function normalizeSetting(id: LeaveTypeId, v: unknown, d: LeaveTypeSetting): LeaveTypeSetting {
  if (id === "annual" || !isRec(v)) return d;
  const paid = bool(v.paid, d.paid);
  const days = v.daysPerYear;
  return {
    available: bool(v.available, d.available),
    paid,
    daysPerYear: typeof days === "number" && Number.isInteger(days) && days > 0 && days <= 366 ? days : null,
    deductsAnnual: paid && bool(v.deductsAnnual, d.deductsAnnual),
  };
}

export function normalizeLeaveTypes(input: unknown): LeaveTypesConfig {
  const base = defaultLeaveTypes();
  if (!isRec(input)) return base;
  const saved = isRec(input.types) ? input.types : {};
  for (const { id } of LEAVE_TYPE_CATALOG) base.types[id] = normalizeSetting(id, saved[id], base.types[id]);
  if (Array.isArray(input.approvalSteps)) {
    const steps = [...new Set(input.approvalSteps)].filter((s): s is ApproverId => APPROVERS.some((a) => a.id === s));
    if (steps.length) base.approvalSteps = steps;
  }
  return base;
}

/** قراءة آمنة: عند غياب البيانات أو تلفها تُعرض القيم الافتراضية. */
export function loadLeaveTypes(): LeaveTypesConfig {
  try {
    return normalizeLeaveTypes(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return defaultLeaveTypes();
  }
}

/** يعيد false عند تعذّر التخزين. */
export function saveLeaveTypes(config: LeaveTypesConfig): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeLeaveTypes(config))); return true; } catch { return false; }
}

/** عدد الإجازات المعتمدة من هذا النوع خلال السنة (حسب تاريخ البداية). */
export function approvedCount(
  leaves: readonly { leaveType: string; status: string; from: string }[], typeName: string, year: number,
): number {
  const name = normalizeArabic(typeName);
  return leaves.filter((l) =>
    (l.status === "موافقة" || l.status === "تمت بالفعل") &&
    l.from.startsWith(`${year}-`) && normalizeArabic(l.leaveType) === name).length;
}

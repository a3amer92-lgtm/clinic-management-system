/**
 * صلاحيات طلبات السلف (قرار نهائي):
 *  - أي موظف: تقديم طلب، ومشاهدة طلباته فقط ومتابعتها (حالة، مبلغ معتمد، سبب رفض).
 *  - موظف الموارد البشرية (HR): مشاهدة كل الطلبات، مراجعتها، الموافقة/الرفض، تحديد المبلغ والأقساط، تسجيل الصرف.
 *  - مدير النظام (حساب admin، دور «مدير عام»): كل الصلاحيات بما فيها صلاحيات HR (قرار لاحق يعدّل شرط «HR فقط»).
 *  - لا يُمنح أي دور آخر صلاحية الاعتماد، ولا توجد صلاحية مستقلة للمحاسب.
 *
 * لا يوجد Backend: الفحوص هنا تُطبَّق على مستوى دوال المخزن (advanceRequestsStore) وليس على الأزرار فقط،
 * لكن الإلزام الفعلي متعدد المستخدمين يحتاج خادماً.
 *
 * الهوية: لا ربط حالياً بين حساب الدخول وسجل الموظف. `employeeId` في الممثّل (Actor) هو نقطة الربط المستقبلية؛
 * إن غاب، تختار الواجهة موظفاً مؤقتاً (viewerEmployeeId) ويُعامل كهوية صاحب الطلبات.
 */
import { roleIdOf } from "./contractPermissions";

export interface AdvanceActor {
  username: string;
  name: string;
  role: string;
  /** الموظف المرتبط بالحساب (عند توفّر الربط التلقائي مستقبلاً). */
  employeeId?: string | null;
  /** اختيار مؤقت للموظف صاحب الهوية عند غياب الربط (يُستخدم لغير HR فقط). */
  viewerEmployeeId?: string | null;
}

export const isHr = (role: string): boolean => roleIdOf(role) === "hr";

const ADMIN_ALIASES = new Set(["مدير النظام", "system admin", "administrator", "admin"]);
/** مدير النظام: دور «مدير عام» (حساب admin التجريبي) أو «مدير النظام». */
export const isSystemAdmin = (role: string): boolean => roleIdOf(role) === "general-manager" || ADMIN_ALIASES.has(role.trim().toLowerCase());
/** من يملك صلاحيات المراجعة والاعتماد والصرف: HR ومدير النظام فقط. */
export const hasFullAdvanceAccess = (role: string): boolean => isHr(role) || isSystemAdmin(role);

export interface AdvanceRequestPerms {
  submit: boolean;
  viewAll: boolean;
  review: boolean;
  disburse: boolean;
  /** سجل السلف المعتمدة وإجراءاته (تعديل/سداد/حذف): HR فقط. */
  manageLedger: boolean;
}

export function advanceRequestPermissions(role: string): AdvanceRequestPerms {
  const full = hasFullAdvanceAccess(role);
  return { submit: true, viewAll: full, review: full, disburse: full, manageLedger: full };
}

/** هوية الموظف صاحب الطلبات لغير HR: الربط التلقائي أولاً ثم الاختيار المؤقت. */
export const effectiveEmployeeId = (a: AdvanceActor): string => (a.employeeId || a.viewerEmployeeId || "").trim();

/**
 * صلاحيات شاشة «عقود العاملين».
 *
 * لا يوجد في المشروع نظام صلاحيات حقيقي: المصادقة الحالية مستخدم تجريبي واحد بدور نصي («مدير عام»).
 * لذلك تُشتق الصلاحيات هنا من «سياسة عقود العاملين» (جهات الإنشاء والاعتماد) على أساس دور المستخدم الحالي،
 * وهي فحوص واجهة فقط؛ الإلزام الفعلي متعدد المستخدمين يحتاج Backend.
 *
 * قواعد:
 *  - إنشاء/تعديل/تجديد: الجهات المحددة للإنشاء في السياسة، والمدير العام دائماً.
 *  - اعتماد/إنهاء: الجهات المحددة للاعتماد في السياسة، والمدير العام دائماً.
 *  - إذا كان الاعتماد غير مطلوب في السياسة فمن يملك صلاحية الإنشاء يعتمد وينهي.
 *  - منع الاعتماد الذاتي تحكمه السياسة (preventSelfApproval) ويُطبَّق في approveContract وعند الحفظ.
 */
import { APPROVERS, type ApproverId } from "./leaveTypesStore";
import type { ContractPolicy } from "./contractPolicyStore";

const norm = (v: string) => v.replace(/\s+/g, " ").trim().toLowerCase();

/** أسماء بديلة لأدوار معروفة (المستخدم التجريبي دوره «مدير عام»). */
const ALIASES: Record<string, ApproverId> = {
  "مدير عام": "general-manager",
  "المدير العام": "general-manager",
  "موارد بشرية": "hr",
};

export function roleIdOf(role: string): ApproverId | null {
  const r = norm(role);
  if (ALIASES[role.trim()]) return ALIASES[role.trim()];
  return APPROVERS.find((a) => a.id === r || norm(a.label) === r)?.id ?? null;
}

export interface ContractPerms {
  create: boolean;
  edit: boolean;
  renew: boolean;
  approve: boolean;
  terminate: boolean;
}

export function contractPermissions(policy: ContractPolicy, role: string): ContractPerms {
  const id = roleIdOf(role);
  const gm = id === "general-manager";
  const creator = gm || (id !== null && policy.approval.creators.includes(id));
  const approver = gm || (id !== null && policy.approval.approvers.includes(id)) || (!policy.approval.required && creator);
  return { create: creator, edit: creator, renew: creator, approve: approver, terminate: approver };
}

/**
 * الحالة التي يحفظ بها زر «حفظ واعتماد»:
 *  - approved: السياسة لا تشترط الاعتماد، أو للمستخدم صلاحية الاعتماد وليس ممنوعاً من اعتماد عقده.
 *  - pending: غير ذلك (يُحفظ بانتظار اعتماد جهة مخوّلة).
 */
export function resolveApproveTarget(policy: ContractPolicy, perms: ContractPerms, creatorUsername: string, currentUsername: string): "approved" | "pending" {
  if (!policy.approval.required) return perms.create ? "approved" : "pending";
  if (!perms.approve) return "pending";
  if (policy.approval.preventSelfApproval && creatorUsername === currentUsername) return "pending";
  return "approved";
}

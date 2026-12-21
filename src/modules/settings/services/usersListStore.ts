import { listEmployees } from "../../hr/services/employeeDirectory";
import { loadCardData, saveCardData } from "../../hr/services/employeeCardStore";
import { loadAllProfiles } from "../../hr/services/employeeProfileStore";
import { listMaster, saveMaster, type MasterRecord } from "./masterDataStore";
import { isConfiguredAccount, loginReadiness } from "./userAccountsStore";
import { listGroups, userGroupIds } from "./permissionGroupsStore";

/**
 * بيانات شاشة «قائمة المستخدمين» (الإعدادات ← إدارة المستخدمين).
 *
 * لا يوجد في المشروع جدول مستخدمين مستقل: حسابات الدخول الحقيقية الوحيدة هي «مستخدم الدخول/كلمة السر»
 * المسجَّلان في كارت الموظف. لذلك المستخدم = موظف له «مستخدم دخول» في كارته. لا بيانات جديدة موازية.
 * الحقول التي ليس لها مصدر بعد (صلاحيات الشاشات، أكبر نسبة خصم، آخر دخول) تُعاد فارغة ولا تُختلق.
 */
export interface UserRow {
  employeeId: string;
  /** تاريخ الإنشاء (ISO) — تاريخ إضافة الموظف. */
  createdAt: string;
  name: string;
  username: string;
  /** هل لهذا الحساب كلمة سر محفوظة (لا تُعاد القيمة نفسها أبداً). */
  hasPassword: boolean;
  /** الدور / الصلاحية الوظيفية: دور الحساب في ملف الموظف، وإلا دور الاستقبال في الكارت. */
  role: string;
  loginAllowed: boolean;
  /** أسماء مجموعات الصلاحيات المرتبط بها (لا تخلط مع الصلاحية الوظيفية)؛ null لحساب غير مُعدّ للدخول. */
  groupNames: string[] | null;
  /** أكبر نسبة خصم (نص رقمي) أو "". */
  maxDiscount: string;
  /** آخر دخول فعلي (ISO) أو "". */
  lastLoginAt: string;
}

export function listUsers(): UserRow[] {
  const profiles = loadAllProfiles();
  const groupName = new Map(listGroups().map((g) => [g.id, g.name]));
  const rows: UserRow[] = [];
  for (const e of listEmployees()) {
    const card = loadCardData(e.id);
    const username = (card.loginUser ?? "").trim();
    if (!username) continue;
    rows.push({
      employeeId: e.id,
      createdAt: e.createdAt ?? "",
      name: e.name,
      username,
      hasPassword: !!(card.loginPassword ?? "").length || !!card.userPasswordHash,
      role: (profiles[e.id]?.userRole ?? "").trim() || (card.receptionRole ?? "").trim(),
      loginAllowed: card.loginAllowed !== false,
      groupNames: isConfiguredAccount(card) ? userGroupIds(e.id).map((id) => groupName.get(id) ?? "").filter(Boolean) : null,
      maxDiscount: card.userMaxDiscount ?? "",
      lastLoginAt: card.lastLoginAt ?? "",
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/**
 * يحفظ حالة «دخول للنظام» في كارت الموظف نفسه (آلية الحفظ الحالية).
 * التفعيل لحساب مُعدّ يتطلب فرعاً رئيسياً مفعّلاً وفرعاً مسموحاً مفعّلاً. يعيد null عند النجاح، وإلا رسالة الخطأ.
 */
export function setUserLoginAllowed(employeeId: string, allowed: boolean): string | null {
  const card = loadCardData(employeeId);
  if (allowed && Array.isArray(card.userScreens)) {
    const ready = loginReadiness(card);
    if (!ready.ok) return `لا يمكن تفعيل الدخول: ${ready.error}`;
  }
  return saveCardData(employeeId, { ...card, loginAllowed: allowed }) ? null : "تعذّر حفظ حالة الدخول (مساحة التخزين غير متاحة).";
}

export const listBranchesForUsers = (): MasterRecord[] => listMaster("branches");

/** يغيّر حالة تفعيل الفرع فقط (مستقل تماماً عن دخول المستخدمين). يعيد false عند الفشل. */
export function setBranchActive(branchId: string, active: boolean): boolean {
  const list = listMaster("branches");
  if (!list.some((b) => b.id === branchId)) return false;
  return saveMaster("branches", list.map((b) => (b.id === branchId ? { ...b, active } : b)));
}

/** يطابق نص البحث (اسم/مستخدم/دور) مع تطبيع بسيط للعربية. */
const norm = (s: string) =>
  s.replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase().trim();

export function filterUsers(rows: UserRow[], query: string): UserRow[] {
  const q = norm(query);
  if (!q) return rows;
  return rows.filter((r) => [r.name, r.username, r.role].some((v) => norm(v).includes(q)));
}

import { loadCardData } from "../../hr/services/employeeCardStore";
import { listDepartments } from "./organizationStore";
import { listEmployees } from "../../hr/services/employeeDirectory";
import { loadAllProfiles } from "../../hr/services/employeeProfileStore";

/**
 * البيانات التعريفية (الإعدادات): المحافظات والمناطق والجنسيات.
 * نفس تخزين النظام (localStorage)، والمفاتيح تبدأ بـ clinic. لتدخل في النسخ الاحتياطي. لا بيانات افتراضية.
 */
export type MasterKind = "governorates" | "areas" | "nationalities" | "jobTitles" | "units" | "branches" | "rooms";

export interface MasterRecord {
  id: string;
  code: string;
  name: string;
  active: boolean;
  /** للمناطق فقط: معرّف المحافظة التابعة لها. */
  governorateId?: string;
  /** للمسميات الوظيفية فقط (جدول job_titles). */
  createdAt?: string;
  updatedAt?: string;
}

export type MasterErrors = Record<string, { code?: string; name?: string; governorateId?: string }>;

const keyOf = (kind: MasterKind) => (["jobTitles", "units", "branches", "rooms"].includes(kind) ? `clinic.org.${kind}.v1` : `clinic.master.${kind}.v1`);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** تطبيع لفحص التكرار فقط (نفس قواعد شاشة الأقسام). */
const normKey = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\s+/g, " ").toLowerCase().trim();

export const cleanCode = (s: string) => s.replace(/\s+/g, "");
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
export const newMasterId = () => `md_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function listMaster(kind: MasterKind): MasterRecord[] {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(keyOf(kind)) ?? "[]");
    if (!Array.isArray(p)) return [];
    return p
      .filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string")
      .map((r) => ({
        id: r.id as string, code: str(r.code), name: str(r.name), active: r.active !== false,
        ...(kind === "areas" ? { governorateId: str(r.governorateId) } : {}),
        ...(kind === "jobTitles" ? { createdAt: str(r.createdAt), updatedAt: str(r.updatedAt) } : {}),
      }));
  } catch {
    return [];
  }
}

function write(kind: MasterKind, list: MasterRecord[]): boolean {
  try { localStorage.setItem(keyOf(kind), JSON.stringify(list)); return true; } catch { return false; }
}

/** الكود فريد، والاسم فريد (للمناطق: داخل المحافظة نفسها)، والمنطقة تتبع محافظة موجودة. */
export function validateMaster(kind: MasterKind, list: MasterRecord[]): MasterErrors {
  const errors: MasterErrors = {};
  const put = (id: string, k: "code" | "name" | "governorateId", msg: string) => { errors[id] = { ...errors[id], [k]: msg }; };
  const governorates = new Set(kind === "areas" ? listMaster("governorates").map((g) => g.id) : []);
  const codes = new Map<string, string>(), names = new Map<string, string>();
  for (const r of list) {
    const c = normKey(cleanCode(r.code)), n = normKey(r.name);
    if (!c) put(r.id, "code", "الكود مطلوب.");
    else if (codes.has(c)) { put(r.id, "code", "الكود مكرر."); put(codes.get(c)!, "code", "الكود مكرر."); }
    else codes.set(c, r.id);
    if (kind === "areas" && !governorates.has(r.governorateId ?? "")) put(r.id, "governorateId", "اختر المحافظة.");
    const nameKey = kind === "areas" ? `${r.governorateId}|${n}` : n;
    if (!n) put(r.id, "name", "الاسم مطلوب.");
    else if (names.has(nameKey)) { put(r.id, "name", "الاسم مكرر."); put(names.get(nameKey)!, "name", "الاسم مكرر."); }
    else names.set(nameKey, r.id);
  }
  return errors;
}

/** يتحقق ثم يحفظ؛ لا يُكتب شيء لو في أخطاء. */
export function saveMaster(kind: MasterKind, list: MasterRecord[]): boolean {
  if (Object.keys(validateMaster(kind, list)).length) return false;
  const previous = new Map(listMaster(kind).map((r) => [r.id, r]));
  const now = new Date().toISOString();
  return write(kind, list.map((r) => {
    const next = { ...r, code: cleanCode(r.code), name: cleanName(r.name) };
    if (kind !== "jobTitles") return next;
    const old = previous.get(r.id);
    const same = !!old && old.code === next.code && old.name === next.name && old.active === next.active;
    return { ...next, createdAt: old?.createdAt || now, updatedAt: same ? old.updatedAt : now };
  }));
}

/** عدد الموظفين المرتبطين بالمسمى: بالمعرّف في كارت الموظف، أو بالاسم في البيانات المكتوبة سابقاً. */
function employeesWithTitle(id: string): number {
  const name = normKey(listMaster("jobTitles").find((t) => t.id === id)?.name ?? "");
  const profiles = loadAllProfiles();
  const matches = (v?: string) => !!name && normKey(v ?? "") === name;
  return listEmployees().filter((e) => {
    const card = loadCardData(e.id);
    return (card.jobTitleId ? card.jobTitleId === id : matches(card.jobTitle)) || matches(profiles[e.id]?.jobTitle);
  }).length;
}

/** يعيد رسالة الخطأ، أو null عند نجاح الحذف. */
export function deleteMaster(kind: MasterKind, id: string): string | null {
  if (kind === "governorates") {
    const used = listMaster("areas").filter((a) => a.governorateId === id).length;
    if (used) return `لا يمكن حذف المحافظة لأنها مرتبطة بمناطق مسجلة (${used}). احذف المناطق أو انقلها أولاً.`;
  }
  if (kind === "branches") {
    const used = listDepartments().filter((d) => d.branchId === id).length;
    if (used) return `لا يمكن حذف الفرع لأنه مرتبط بأقسام مسجلة (${used}).`;
  }
  if (kind === "jobTitles") {
    const used = employeesWithTitle(id);
    if (used) return `لا يمكن حذف المسمى الوظيفي لأنه مرتبط بموظفين مسجلين (${used}). غيّر مسماهم أولاً، أو أوقف تفعيل المسمى.`;
  }
  return write(kind, listMaster(kind).filter((r) => r.id !== id)) ? null : "تعذّر الحذف (مساحة التخزين غير متاحة).";
}

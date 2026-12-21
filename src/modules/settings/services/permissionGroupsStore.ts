import { listEmployees } from "../../hr/services/employeeDirectory";
import { loadCardData, readRawCards, saveCardData } from "../../hr/services/employeeCardStore";

/**
 * مجموعات الصلاحيات (الإعدادات ← إدارة المستخدمين ← صلاحيات المستخدمين).
 *  - الكيانات: PermissionGroup (id, name, screens) في clinic.users.permissionGroups.v1.
 *  - علاقة المستخدم بالمجموعات (UserPermissionGroups): `userGroupIds` في كارت الموظف (المفتاح = Employee ID).
 *  - صلاحيات المستخدم = اتحاد شاشات مجموعاته، وتُحسب عند كل طلب من المجموعات الحالية (لا نسخة ثابتة في الحساب).
 *  - الشاشة تُعرَّف بمسارها المبني من معرّفات ملف التنقل (لا اسم العرض).
 * التخزين محلي (localStorage) والفحوص فحوص واجهة؛ الإلزام الحقيقي يحتاج Backend.
 */
const GROUPS_KEY = "clinic.users.permissionGroups.v1";
const AUDIT_KEY = "clinic.users.audit.v1";
const AUDIT_MAX = 500;

export interface PermissionGroup { id: string; name: string; screens: string[]; createdAt: string; updatedAt: string }
export interface AuditEntry { at: string; actor: string; action: string; detail: string }

const str = (v: unknown) => (typeof v === "string" ? v : "");
const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
const normName = (s: string) => cleanName(s).replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase();
const newId = () => `pg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function listGroups(): PermissionGroup[] {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "[]");
    if (!Array.isArray(p)) return [];
    return p.filter((g): g is Record<string, unknown> => !!g && typeof g === "object" && typeof (g as { id?: unknown }).id === "string")
      .map((g) => ({
        id: g.id as string, name: str(g.name),
        screens: Array.isArray(g.screens) ? g.screens.filter((s): s is string => typeof s === "string") : [],
        createdAt: str(g.createdAt), updatedAt: str(g.updatedAt),
      }));
  } catch { return []; }
}

function writeGroups(list: PermissionGroup[]): boolean {
  try { localStorage.setItem(GROUPS_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

/* ---------------- سجل التدقيق ---------------- */
export function listAudit(): AuditEntry[] {
  try { const p: unknown = JSON.parse(localStorage.getItem(AUDIT_KEY) ?? "[]"); return Array.isArray(p) ? (p as AuditEntry[]) : []; } catch { return []; }
}
export function logAudit(actor: string, action: string, detail: string): void {
  try {
    const next = [...listAudit(), { at: new Date().toISOString(), actor, action, detail }].slice(-AUDIT_MAX);
    localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
  } catch { /* التخزين غير متاح: السجل best-effort */ }
}

/* ---------------- المجموعات ---------------- */
type R<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

function nameError(name: string, exceptId?: string): string | null {
  const n = cleanName(name);
  if (!n) return "أدخل اسم المجموعة.";
  if (listGroups().some((g) => g.id !== exceptId && normName(g.name) === normName(n))) return "اسم المجموعة مستخدم بالفعل.";
  return null;
}

export function createGroup(name: string, actor: string): R<{ group: PermissionGroup }> {
  const bad = nameError(name);
  if (bad) return { ok: false, error: bad };
  const now = new Date().toISOString();
  const group: PermissionGroup = { id: newId(), name: cleanName(name), screens: [], createdAt: now, updatedAt: now };
  if (!writeGroups([...listGroups(), group])) return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
  logAudit(actor, "group.create", group.name);
  return { ok: true, group };
}

export function renameGroup(id: string, name: string, actor: string): string | null {
  const list = listGroups();
  const g = list.find((x) => x.id === id);
  if (!g) return "المجموعة غير موجودة.";
  const bad = nameError(name, id);
  if (bad) return bad;
  const next = cleanName(name);
  if (!writeGroups(list.map((x) => (x.id === id ? { ...x, name: next, updatedAt: new Date().toISOString() } : x)))) return "تعذّر الحفظ.";
  logAudit(actor, "group.rename", `${g.name} → ${next}`);
  return null;
}

export function setGroupScreens(id: string, screens: string[], actor: string): string | null {
  const list = listGroups();
  const g = list.find((x) => x.id === id);
  if (!g) return "المجموعة غير موجودة.";
  const unique = [...new Set(screens)];
  if (!writeGroups(list.map((x) => (x.id === id ? { ...x, screens: unique, updatedAt: new Date().toISOString() } : x)))) return "تعذّر الحفظ.";
  logAudit(actor, "group.screens", `${g.name}: ${unique.length} شاشة`);
  return null;
}

/* ---------------- علاقة المستخدم بالمجموعات ---------------- */
const cardOf = (employeeId: string) => readRawCards()[employeeId] as Record<string, unknown> | undefined;
const idsOf = (c: Record<string, unknown> | undefined): string[] => (Array.isArray(c?.userGroupIds) ? (c!.userGroupIds as unknown[]).filter((x): x is string => typeof x === "string") : []);
const hasAccount = (c: Record<string, unknown> | undefined) => !!str(c?.loginUser).trim();

export interface GroupMember { employeeId: string; name: string; username: string; groupNames: string[] }

/** معرّفات المجموعات الفعلية للموظف (تُهمل أي معرّف لمجموعة محذوفة). */
export function userGroupIds(employeeId: string): string[] {
  const live = new Set(listGroups().map((g) => g.id));
  return idsOf(cardOf(employeeId)).filter((id) => live.has(id));
}

export function groupMembers(groupId: string): GroupMember[] {
  const groups = new Map(listGroups().map((g) => [g.id, g.name]));
  const raw = readRawCards();
  const out: GroupMember[] = [];
  for (const e of listEmployees()) {
    const c = raw[e.id] as Record<string, unknown> | undefined;
    if (!hasAccount(c) || !idsOf(c).includes(groupId)) continue;
    out.push({ employeeId: e.id, name: e.name, username: str(c?.loginUser), groupNames: idsOf(c).map((id) => groups.get(id)).filter((n): n is string => !!n) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** عدد المستخدمين لكل مجموعة (محسوب من العلاقات الحالية). */
export function memberCounts(): Record<string, number> {
  const raw = readRawCards();
  const emp = new Set(listEmployees().map((e) => e.id));
  const counts: Record<string, number> = {};
  for (const [id, c] of Object.entries(raw)) {
    const card = c as Record<string, unknown>;
    if (!emp.has(id) || !hasAccount(card)) continue;
    for (const gid of new Set(idsOf(card))) counts[gid] = (counts[gid] ?? 0) + 1;
  }
  return counts;
}

/** مستخدمون لهم حساب دخول (مرشحون للإضافة لمجموعة). */
export function listAccountHolders(): { employeeId: string; name: string; username: string }[] {
  const raw = readRawCards();
  return listEmployees().filter((e) => hasAccount(raw[e.id] as Record<string, unknown>))
    .map((e) => ({ employeeId: e.id, name: e.name, username: str((raw[e.id] as Record<string, unknown>).loginUser) }));
}

/** يستبدل مجموعات المستخدم (بعد التحقق من وجودها وعدم تكرارها). */
export function setUserGroups(employeeId: string, groupIds: string[], actor: string): string | null {
  const c = cardOf(employeeId);
  if (!hasAccount(c)) return "المستخدم ليس له حساب دخول.";
  const names = new Map(listGroups().map((g) => [g.id, g.name]));
  const next = [...new Set(groupIds)];
  if (next.some((id) => !names.has(id))) return "إحدى المجموعات غير موجودة.";
  const before = userGroupIds(employeeId);
  if (!saveCardData(employeeId, { ...loadCardData(employeeId), userGroupIds: next })) return "تعذّر الحفظ.";
  const emp = listEmployees().find((e) => e.id === employeeId)?.name ?? employeeId;
  for (const id of next.filter((x) => !before.includes(x))) logAudit(actor, "group.addUser", `${emp} ← ${names.get(id)}`);
  for (const id of before.filter((x) => !next.includes(x))) logAudit(actor, "group.removeUser", `${emp} ✕ ${names.get(id)}`);
  return null;
}

export function addUserToGroup(employeeId: string, groupId: string, actor: string): string | null {
  if (userGroupIds(employeeId).includes(groupId)) return "المستخدم موجود في المجموعة بالفعل.";
  return setUserGroups(employeeId, [...userGroupIds(employeeId), groupId], actor);
}

export function removeUserFromGroup(employeeId: string, groupId: string, actor: string): string | null {
  return setUserGroups(employeeId, userGroupIds(employeeId).filter((id) => id !== groupId), actor);
}

/**
 * حذف مجموعة: يُمنع إن كان لها مستخدمون ما لم يُؤكَّد فصلهم (detachUsers).
 * لا تُحذف حسابات المستخدمين أو الموظفين أبداً؛ يُفصلون عن المجموعة فقط.
 */
export function deleteGroup(id: string, opts: { detachUsers: boolean }, actor: string): string | null {
  const list = listGroups();
  const g = list.find((x) => x.id === id);
  if (!g) return "المجموعة غير موجودة.";
  const members = groupMembers(id);
  if (members.length && !opts.detachUsers) return `المجموعة مرتبطة بـ ${members.length} مستخدم. أكّد فصلهم عنها قبل الحذف.`;
  for (const m of members) {
    const err = removeUserFromGroup(m.employeeId, id, actor);
    if (err) return err;
  }
  if (!writeGroups(list.filter((x) => x.id !== id))) return "تعذّر الحذف.";
  logAudit(actor, "group.delete", `${g.name} (فُصل ${members.length} مستخدم)`);
  return null;
}

/** صلاحيات المستخدم الفعلية = اتحاد شاشات مجموعاته الحالية، دون تكرار. */
export function effectiveScreens(employeeId: string): string[] {
  const mine = new Set(userGroupIds(employeeId));
  const out = new Set<string>();
  for (const g of listGroups()) if (mine.has(g.id)) for (const s of g.screens) out.add(s);
  return [...out];
}

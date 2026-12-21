import { deleteEmployee, listEmployees } from "../../hr/services/employeeDirectory";
import { emptyCardData, loadCardData, readRawCards, saveCardData } from "../../hr/services/employeeCardStore";
import { createEmployeeWithCard, nextCardCode } from "../../hr/services/employeeLinks";
import { loadProfile, saveProfile } from "../../hr/services/employeeProfileStore";
import type { EmployeeCardData } from "../../hr/types/employeeCard";
import { listMaster } from "./masterDataStore";
import { listDepartments } from "./organizationStore";
import { effectiveScreens, listGroups, logAudit } from "./permissionGroupsStore";

/**
 * إنشاء حسابات المستخدمين والدخول بها.
 * الحساب يُخزَّن في كارت الموظف نفسه (مفتاح الربط = Employee ID)، ولا يوجد جدول مستخدمين موازٍ.
 * الصلاحيات تأتي من مجموعات الصلاحيات (permissionGroupsStore) وتُحسب عند كل طلب.
 * كل الفحوص هنا فحوص واجهة فقط (لا Backend): التجزئة محلية والجلسة في المتصفح.
 */

/** أسماء محجوزة لحسابات النظام التجريبية (admin / hr) في AuthContext. */
export const RESERVED_USERNAMES = ["admin", "hr"];

const EMP_KEY = "clinic.hr.employees.v1";
const CARDS_KEY = "clinic.hr.employeeCards.v1";
const PROFILES_KEY = "clinic.hr.employeeProfiles.v1";
const GROUPS_KEY = "clinic.users.permissionGroups.v1";
const AUDIT_KEY = "clinic.users.audit.v1";

const norm = (s: string) => s.trim().toLowerCase();
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/* ---------------- تجزئة كلمة السر (PBKDF2-SHA256 + salt عشوائي) ---------------- */
const ITERATIONS = 100_000;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, salt, hash] = stored.split("$");
  if (alg !== "pbkdf2" || !iter || !salt || !hash) return false;
  const got = await derive(password, unb64(salt), Number(iter));
  const want = unb64(hash);
  return got.length === want.length && got.every((b, i) => b === want[i]);
}

const NO_CRYPTO = "تجزئة كلمات السر تتطلب اتصالاً آمناً (HTTPS أو localhost). افتح النظام من عنوان آمن.";
const cryptoAvailable = () => !!globalThis.crypto?.subtle;

/* ---------------- أنواع الإنشاء ---------------- */
export interface AccountSettings {
  username: string;
  password: string;
  confirm: string;
  role: string;
  maxDiscount: string;
  /** مجموعات الصلاحيات (الصلاحيات تُحسب منها، لا تُنسخ للحساب). */
  groupIds: string[];
  branchIds: string[];
  mainBranchId: string;
}

export type CreateUserInput = AccountSettings & (
  | { mode: "existing"; employeeId: string }
  | { mode: "new"; first: string; second: string; third: string; zkCode: string; departmentId: string; jobTitleId: string; hireDate: string }
);

export type CreateUserResult =
  | { ok: true; employeeId: string; loginEnabled: boolean; note: string }
  | { ok: false; error: string };

/** حساب مُعدّ للدخول (أُنشئ/ضُبط من إدارة المستخدمين). كروت HR القديمة بمجرد «مستخدم دخول» غير مُعدّة. */
export const isConfiguredAccount = (c: Pick<EmployeeCardData, "userGroupIds" | "userScreens">) =>
  Array.isArray(c.userGroupIds) || Array.isArray(c.userScreens);

/** من يملك اسم الدخول هذا؟ (معرّف موظف، أو "reserved" لحسابات النظام). */
export function usernameOwner(username: string, exceptEmployeeId?: string): string | null {
  const u = norm(username);
  if (!u) return null;
  if (RESERVED_USERNAMES.includes(u)) return "reserved";
  for (const [id, c] of Object.entries(readRawCards())) {
    if (id !== exceptEmployeeId && norm(String((c as Record<string, unknown>)?.loginUser ?? "")) === u) return id;
  }
  return null;
}

/** الموظفون الذين ليس لهم حساب دخول بعد. */
export function listEmployeesWithoutAccount() {
  const raw = readRawCards();
  return listEmployees().filter((e) => !String((raw[e.id] as Record<string, unknown> | undefined)?.loginUser ?? "").trim());
}

/** هل يستوفي الحساب شروط الدخول: فرع رئيسي مفعّل ضمن الفروع المسموحة، وفرع مسموح مفعّل واحد على الأقل؟ */
export function loginReadiness(card: Pick<EmployeeCardData, "userMainBranchId" | "userBranchIds">): { ok: true } | { ok: false; error: string } {
  const active = new Set(listMaster("branches").filter((b) => b.active).map((b) => b.id));
  const allowed = card.userBranchIds ?? [];
  if (!card.userMainBranchId) return { ok: false, error: "لم يُحدَّد الفرع الرئيسي للمستخدم." };
  if (!active.has(card.userMainBranchId)) return { ok: false, error: "الفرع الرئيسي للمستخدم غير مفعّل." };
  if (!allowed.includes(card.userMainBranchId)) return { ok: false, error: "الفرع الرئيسي يجب أن يكون ضمن الفروع المسموحة." };
  if (!allowed.some((id) => active.has(id))) return { ok: false, error: "لا يوجد فرع مفعّل مسموح للمستخدم." };
  return { ok: true };
}

function validateAccount(a: AccountSettings, exceptEmployeeId?: string): string | null {
  const username = a.username.trim();
  if (!username) return "أدخل كلمة الدخول (Username).";
  if (/\s/.test(username)) return "كلمة الدخول لا تحتوي مسافات.";
  if (usernameOwner(username, exceptEmployeeId)) return "كلمة الدخول مستخدمة بالفعل.";
  if (a.password.length < 4) return "كلمة السر لا تقل عن 4 أحرف.";
  if (a.password !== a.confirm) return "كلمة السر وتأكيدها غير متطابقتين.";
  const d = a.maxDiscount.trim() === "" ? 0 : Number(a.maxDiscount);
  if (!Number.isFinite(d) || d < 0 || d > 100) return "أكبر نسبة خصم من 0 إلى 100.";
  const branches = new Set(listMaster("branches").map((b) => b.id));
  if (a.branchIds.some((id) => !branches.has(id)) || (a.mainBranchId && !branches.has(a.mainBranchId))) return "أحد الفروع المحددة غير موجود.";
  const groups = new Set(listGroups().map((g) => g.id));
  if (a.groupIds.some((id) => !groups.has(id))) return "إحدى مجموعات الصلاحيات غير موجودة.";
  return null;
}

function accountFields(a: AccountSettings, hash: string): Partial<EmployeeCardData> {
  const ready = loginReadiness({ userMainBranchId: a.mainBranchId, userBranchIds: a.branchIds });
  return {
    loginUser: a.username.trim(), loginPassword: "", userPasswordHash: hash,
    userGroupIds: [...new Set(a.groupIds)], userMaxDiscount: String(a.maxDiscount.trim() === "" ? 0 : Number(a.maxDiscount)),
    userBranchIds: [...new Set(a.branchIds)], userMainBranchId: a.mainBranchId,
    loginAllowed: ready.ok,
  };
}

/**
 * ينشئ المستخدم كوحدة واحدة: كل الفحوص أولاً، ثم الكتابة، وعند أي فشل تُستعاد مفاتيح التخزين المعنية
 * (الموظفون، الكروت، ملفات الموظفين، المجموعات، السجل) كما كانت فلا تبقى سجلات يتيمة.
 */
export async function createUserAccount(input: CreateUserInput, actor = "admin"): Promise<CreateUserResult> {
  if (!cryptoAvailable()) return { ok: false, error: NO_CRYPTO };
  const snapshot = [EMP_KEY, CARDS_KEY, PROFILES_KEY, GROUPS_KEY, AUDIT_KEY].map((k) => [k, localStorage.getItem(k)] as const);
  const rollback = () => { for (const [k, v] of snapshot) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* التخزين غير متاح */ } } };
  try {
    const result = await run(input, actor);
    if (!result.ok) rollback();
    return result;
  } catch {
    rollback();
    return { ok: false, error: "تعذّر إنشاء المستخدم، وتم التراجع عن كل التغييرات." };
  }
}

async function run(input: CreateUserInput, actor: string): Promise<CreateUserResult> {
  const role = clean(input.role);
  if (input.mode === "existing") {
    const emp = listEmployees().find((e) => e.id === input.employeeId);
    if (!emp) return { ok: false, error: "اختر موظفاً موجوداً." };
    const card = loadCardData(emp.id);
    if ((card.loginUser ?? "").trim()) return { ok: false, error: `للموظف «${emp.name}» حساب دخول بالفعل.` };
    const bad = validateAccount(input, emp.id);
    if (bad) return { ok: false, error: bad };
    const hash = await hashPassword(input.password);
    const hadCard = Object.prototype.hasOwnProperty.call(readRawCards(), emp.id);
    const next: EmployeeCardData = { ...card, ...accountFields(input, hash) };
    if (!hadCard) Object.assign(next, { code: nextCardCode(), name: emp.name, cardIncomplete: true });
    if (!saveCardData(emp.id, next)) return { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة)." };
    if (!saveProfile(emp.id, { ...loadProfile(emp.id), username: next.loginUser, userRole: role })) return { ok: false, error: "تعذّر حفظ دور المستخدم." };
    return done(emp.id, next, actor, emp.name);
  }

  const name = [input.first, input.second, input.third].map(clean);
  if (name.some((n) => !n)) return { ok: false, error: "أدخل الاسم الأول والثاني والثالث." };
  const fullName = name.join(" ");
  const zkCode = input.zkCode.trim();
  if (!zkCode) return { ok: false, error: "أدخل كود الموظف في جهاز البصمة." };
  const dept = listDepartments().find((d) => d.id === input.departmentId && d.active);
  if (!dept) return { ok: false, error: "اختر القسم." };
  const title = listMaster("jobTitles").find((t) => t.id === input.jobTitleId && t.active);
  if (!title) return { ok: false, error: "اختر المسمى الوظيفي." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.hireDate)) return { ok: false, error: "أدخل تاريخ التعيين." };
  const bad = validateAccount(input);
  if (bad) return { ok: false, error: bad };
  const dup = listEmployees().find((e) => clean(e.name) === fullName);
  if (dup) return { ok: false, error: `يوجد موظف بنفس الاسم («${dup.name}»). اختره من «موظف موجود» بدل تكرار سجله.` };

  const hash = await hashPassword(input.password);
  const card: EmployeeCardData = {
    ...emptyCardData(), ...accountFields(input, hash),
    code: nextCardCode(), name: fullName, section: dept.name, sectionId: dept.id,
    jobTitle: title.name, jobTitleId: title.id, workStart: input.hireDate, cardIncomplete: true,
  } as EmployeeCardData;
  const r = createEmployeeWithCard({ name: fullName, zkCode }, card);
  if (!r.ok) return { ok: false, error: r.error };
  if (!saveProfile(r.employee.id, { ...loadProfile(r.employee.id), username: card.loginUser, userRole: role })) {
    deleteEmployee(r.employee.id);
    return { ok: false, error: "تعذّر حفظ دور المستخدم." };
  }
  return done(r.employee.id, card, actor, fullName);
}

function done(employeeId: string, card: EmployeeCardData, actor: string, name: string): CreateUserResult {
  const ready = loginReadiness(card);
  logAudit(actor, "user.create", `${name} (${card.loginUser}) — ${(card.userGroupIds ?? []).length} مجموعة`);
  return {
    ok: true, employeeId, loginEnabled: ready.ok,
    note: ready.ok ? "تم إنشاء المستخدم وتفعيل الدخول." : `تم إنشاء المستخدم دون تفعيل الدخول: ${ready.error}`,
  };
}

/* ---------------- الوصول الفعلي (يُعاد حسابه عند كل تنقل) ---------------- */

export interface Access {
  screens: string[]; maxDiscount: number; branchIds: string[]; mainBranchId: string;
}
export type AccessResult = ({ ok: true } & Access) | { ok: false; error: string };

/**
 * صلاحيات حساب مقيّد الآن: الحساب موجود ومُعدّ ومسموح له بالدخول وفرعه صالح،
 * والشاشات = اتحاد مجموعاته الحالية. سحب الوصول (تعطيل الحساب، إزالة مجموعة، تعطيل الفرع) ينعكس فوراً عند التنقل التالي.
 */
export function getAccess(employeeId: string): AccessResult {
  const emp = listEmployees().find((e) => e.id === employeeId);
  if (!emp) return { ok: false, error: "الحساب غير موجود." };
  const card = loadCardData(employeeId);
  if (!(card.loginUser ?? "").trim() || !isConfiguredAccount(card)) return { ok: false, error: "الحساب غير مُعدّ للدخول." };
  if (card.loginAllowed === false) return { ok: false, error: "هذا الحساب غير مسموح له بالدخول للنظام." };
  if (card.active === false) return { ok: false, error: "حساب الموظف موقوف." };
  const ready = loginReadiness(card);
  if (!ready.ok) return ready;
  return {
    ok: true, screens: effectiveScreens(employeeId), maxDiscount: Number(card.userMaxDiscount ?? 0) || 0,
    branchIds: card.userBranchIds ?? [], mainBranchId: card.userMainBranchId ?? "",
  };
}

/** هل يستطيع الحساب العمل على هذا الفرع؟ (مرتبط به + مفعّل على مستوى النظام). */
export function canAccessBranch(access: Pick<Access, "branchIds">, branchId: string): boolean {
  return access.branchIds.includes(branchId) && listMaster("branches").some((b) => b.id === branchId && b.active);
}

/** هل يسمح حساب مقيّد بهذا المسار؟ (المسار نفسه أو أي مسار تحته). */
export function screenAllowed(pathname: string, screens: readonly string[]): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/" || p === "/workspace") return true;
  return screens.some((s) => p === s || p.startsWith(`${s}/`));
}

/* ---------------- تسجيل الدخول ---------------- */

export interface AccountSession { username: string; name: string; role: string; employeeId: string; maxDiscount: number; branchIds: string[]; mainBranchId: string }
export type AccountLogin = { ok: true; session: AccountSession } | { ok: false; error: string };

/** الدخول بحساب كارت موظف مُعدّ. الحسابات القديمة بكلمة سر نصية تُرقّى لتجزئة عند أول دخول ناجح. */
export async function loginWithAccount(username: string, password: string, nowIso = new Date().toISOString()): Promise<AccountLogin> {
  const u = norm(username);
  const bad: AccountLogin = { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  if (!u) return bad;
  const raw = readRawCards();
  const id = Object.keys(raw).find((k) => norm(String((raw[k] as Record<string, unknown>)?.loginUser ?? "")) === u);
  const emp = id ? listEmployees().find((e) => e.id === id) : undefined;
  if (!id || !emp) return bad;
  const card = loadCardData(id);
  if (!isConfiguredAccount(card)) return bad;
  if (!cryptoAvailable()) return { ok: false, error: NO_CRYPTO };
  // كلمة سر نصية غير فارغة (أُعيد ضبطها من الكارت) لها الأسبقية على أي تجزئة قديمة.
  const plain = card.loginPassword ?? "";
  const matched = plain ? plain === password : card.userPasswordHash ? await verifyPassword(password, card.userPasswordHash) : false;
  if (!matched) { logAudit(emp.name, "login.fail", `${card.loginUser}: كلمة مرور خاطئة`); return bad; }
  const access = getAccess(id);
  if (!access.ok) { logAudit(emp.name, "login.denied", `${card.loginUser}: ${access.error}`); return { ok: false, error: access.error }; }
  const upgraded = plain ? { loginPassword: "", userPasswordHash: await hashPassword(password) } : {};
  saveCardData(id, { ...card, ...upgraded, lastLoginAt: nowIso });
  logAudit(emp.name, "login.ok", String(card.loginUser));
  return {
    ok: true,
    session: { username: card.loginUser, name: emp.name, employeeId: id, role: loadProfile(id).userRole || "مستخدم", maxDiscount: access.maxDiscount, branchIds: access.branchIds, mainBranchId: access.mainBranchId },
  };
}

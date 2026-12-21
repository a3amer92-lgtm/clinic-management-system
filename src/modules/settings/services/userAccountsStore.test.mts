import assert from "node:assert/strict";

const mem = new Map<string, string>();
const fail = { key: "" }; // يحاكي امتلاء التخزين لمفتاح معيّن
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => { if (k === fail.key) throw new Error("quota"); mem.set(k, v); },
    removeItem: (k: string) => void mem.delete(k),
  },
});
const { listEmployees } = await import("../../hr/services/employeeDirectory.ts");
const { loadCardData, saveCardData, emptyCardData, hasCardData } = await import("../../hr/services/employeeCardStore.ts");
const A = await import("./userAccountsStore.ts");
const G = await import("./permissionGroupsStore.ts");
const { filterModules } = await import("../../../shared/utils/screenPaths.ts");

const EMP = "clinic.hr.employees.v1", CARDS = "clinic.hr.employeeCards.v1", PROF = "clinic.hr.employeeProfiles.v1";
const snap = () => [mem.get(EMP), mem.get(CARDS), mem.get(PROF), mem.get("clinic.users.permissionGroups.v1")].join("|");
const put = (k: string, v: unknown) => void mem.set(k, JSON.stringify(v));
const ok = <T extends { ok: boolean }>(r: T) => { assert.equal(r.ok, true); return r as Extract<T, { ok: true }>; };

put("clinic.org.branches.v1", [
  { id: "b1", code: "1", name: "الرئيسي", active: true },
  { id: "b2", code: "2", name: "فرع ٢", active: true },
  { id: "b3", code: "3", name: "فرع ٣", active: false },
]);
put("clinic.org.departments.v1", [{ id: "d1", code: "1", name: "الاستقبال", branchId: "b1", active: true }]);
put("clinic.org.jobTitles.v1", [{ id: "t1", code: "1", name: "موظف استقبال", active: true }]);
put(EMP, [
  { id: "emp_a", name: "أحمد علي حسن", zkCode: "11", createdAt: "" },
  { id: "emp_b", name: "منى سعيد فؤاد", zkCode: "12", createdAt: "" },
]);
saveCardData("emp_b", { ...emptyCardData(), code: "7", name: "منى سعيد فؤاد", mobile: "0100" });

// المجموعات: HR (شاشات HR فقط) والاستقبال والحسابات
const hr = ok(G.createGroup("موظفي HR", "admin")).group;
const rec = ok(G.createGroup("الاستقبال", "admin")).group;
const acc = ok(G.createGroup("الحسابات", "admin")).group;
assert.equal(G.createGroup(" موظفي  HR ", "admin").ok, false); // اسم مكرر
assert.equal(G.setGroupScreens(hr.id, ["/hr/employees", "/hr/card", "/hr/attendance", "/hr/leaves"], "admin"), null);
assert.equal(G.setGroupScreens(rec.id, ["/reception/clinic", "/reception/ops"], "admin"), null);
assert.equal(G.setGroupScreens(acc.id, ["/accounts/general", "/hr/leaves"], "admin"), null);

const acct = (o = {}) => ({ username: "ahmed", password: "pw1234", confirm: "pw1234", role: "مدير", maxDiscount: "10", groupIds: [hr.id], branchIds: ["b1", "b2"], mainBranchId: "b1", ...o });

// 1) موظف موجود بلا كارت: لا موظف جديد، ويُنشأ كارت مرتبط بمعرّفه
let r = await A.createUserAccount({ ...acct(), mode: "existing", employeeId: "emp_a" });
assert.equal(r.ok && r.loginEnabled, true);
assert.equal(listEmployees().length, 2);
assert.equal(hasCardData("emp_a"), true);
assert.equal(loadCardData("emp_a").loginUser, "ahmed");
assert.equal(loadCardData("emp_a").cardIncomplete, true);
// كلمة السر مُجزَّأة ولا تُخزَّن نصاً
assert.equal(loadCardData("emp_a").loginPassword, "");
assert.match(loadCardData("emp_a").userPasswordHash ?? "", /^pbkdf2\$/);
assert.equal(mem.get(CARDS)!.includes("pw1234"), false);

// 2) موظف موجود بكارت: يُستخدم كارته نفسه دون استبدال
r = await A.createUserAccount({ ...acct({ username: "mona", groupIds: [rec.id] }), mode: "existing", employeeId: "emp_b" });
assert.equal(r.ok, true);
assert.equal(loadCardData("emp_b").mobile, "0100");
assert.equal(loadCardData("emp_b").code, "7");
assert.equal(listEmployees().length, 2);

// 3) حساب ثانٍ لنفس الموظف مرفوض
let before = snap();
r = await A.createUserAccount({ ...acct({ username: "other" }), mode: "existing", employeeId: "emp_a" });
assert.equal(r.ok, false);
assert.equal(snap(), before);

// 4) تكرار اسم الدخول، اسم محجوز، تأكيد خاطئ، ومجموعة غير موجودة: مرفوضة
const newEmp = { mode: "new" as const, first: "سارة", second: "محمد", third: "إبراهيم", zkCode: "20", departmentId: "d1", jobTitleId: "t1", hireDate: "2026-12-01" };
before = snap();
assert.equal((await A.createUserAccount({ ...acct({ username: "AHMED" }), ...newEmp })).ok, false);
assert.equal((await A.createUserAccount({ ...acct({ username: "Admin" }), ...newEmp })).ok, false);
assert.equal((await A.createUserAccount({ ...acct({ confirm: "x" }), ...newEmp })).ok, false);
assert.equal((await A.createUserAccount({ ...acct({ username: "x1", groupIds: ["nope"] }), ...newEmp })).ok, false);
assert.equal(snap(), before);

// 5) فشل أثناء الإنشاء: تراجع كامل بلا موظف أو كارت يتيم
fail.key = PROF;
r = await A.createUserAccount({ ...acct({ username: "sara", groupIds: [rec.id] }), ...newEmp });
fail.key = "";
assert.equal(r.ok, false);
assert.equal(snap(), before);
assert.equal(listEmployees().length, 2);

// 6) موظف جديد: سجل HR + كارت بنفس المعرّف + دور المستخدم + مجموعة
r = await A.createUserAccount({ ...acct({ username: "sara", groupIds: [rec.id] }), ...newEmp });
assert.equal(r.ok, true);
const sara = listEmployees().find((e) => e.name === "سارة محمد إبراهيم")!;
const sc = loadCardData(sara.id);
assert.deepEqual([sc.loginUser, sc.section, sc.jobTitle, sc.workStart, sc.cardIncomplete], ["sara", "الاستقبال", "موظف استقبال", "2026-12-01", true]);
assert.equal(JSON.parse(mem.get(PROF)!)[sara.id].userRole, "مدير");
assert.equal((await A.createUserAccount({ ...acct({ username: "sara2" }), ...newEmp, zkCode: "21" })).ok, false); // اسم مكرر

// 7) الصلاحيات = اتحاد المجموعات (بلا تكرار)، ولا تتداخل بين المجموعات
assert.deepEqual(G.effectiveScreens("emp_a").sort(), ["/hr/attendance", "/hr/card", "/hr/employees", "/hr/leaves"]);
assert.deepEqual(G.effectiveScreens(sara.id).sort(), ["/reception/clinic", "/reception/ops"]);
assert.equal(G.addUserToGroup("emp_a", acc.id, "admin"), null);
assert.equal(G.addUserToGroup("emp_a", acc.id, "admin") !== null, true); // لا تكرار داخل المجموعة
assert.deepEqual(G.effectiveScreens("emp_a").sort(), ["/accounts/general", "/hr/attendance", "/hr/card", "/hr/employees", "/hr/leaves"]);

// 8) تعديل مجموعة ينعكس فوراً على مستخدميها دون لمس الحسابات
G.setGroupScreens(hr.id, ["/hr/employees"], "admin");
assert.deepEqual(G.effectiveScreens("emp_a").sort(), ["/accounts/general", "/hr/employees", "/hr/leaves"]);

// 9) إزالة مستخدم من مجموعة تفقده شاشاتها فقط
assert.equal(G.removeUserFromGroup("emp_a", acc.id, "admin"), null);
assert.deepEqual(G.effectiveScreens("emp_a"), ["/hr/employees"]);
assert.deepEqual(G.memberCounts(), { [hr.id]: 1, [rec.id]: 2 });

// 10) حذف مجموعة لها مستخدمون: يُمنع دون تأكيد، ومعه يُفصلون دون حذف حساباتهم
assert.equal(G.deleteGroup(rec.id, { detachUsers: false }, "admin") !== null, true);
assert.equal(G.deleteGroup(rec.id, { detachUsers: true }, "admin"), null);
assert.equal(listEmployees().length, 3);
assert.equal(loadCardData("emp_b").loginUser, "mona");
assert.deepEqual(G.effectiveScreens("emp_b"), []);
assert.deepEqual(G.userGroupIds(sara.id), []);

// 11) الدخول: كلمة السر المُجزَّأة، وتسجيل آخر دخول، وسجل التدقيق
const l = await A.loginWithAccount("Ahmed", "pw1234", "2026-12-21T10:00:00.000Z");
assert.equal(l.ok, true);
assert.equal(loadCardData("emp_a").lastLoginAt, "2026-12-21T10:00:00.000Z");
assert.equal((await A.loginWithAccount("ahmed", "bad")).ok, false);
const actions = G.listAudit().map((a) => a.action);
for (const a of ["group.create", "group.screens", "group.addUser", "group.removeUser", "group.delete", "user.create", "login.ok", "login.fail"]) assert.ok(actions.includes(a), a);

// 12) الوصول يُعاد حسابه: تعطيل الدخول أو الفرع الرئيسي يسحبه فوراً
let acc1 = A.getAccess("emp_a");
assert.equal(acc1.ok && acc1.screens.join(), "/hr/employees");
saveCardData("emp_a", { ...loadCardData("emp_a"), loginAllowed: false });
assert.equal(A.getAccess("emp_a").ok, false);
assert.equal((await A.loginWithAccount("ahmed", "pw1234")).ok, false);
saveCardData("emp_a", { ...loadCardData("emp_a"), loginAllowed: true, userMainBranchId: "b3", userBranchIds: ["b3"] });
assert.equal(A.getAccess("emp_a").ok, false);
saveCardData("emp_a", { ...loadCardData("emp_a"), userMainBranchId: "b1", userBranchIds: ["b1"] });
acc1 = A.getAccess("emp_a");
assert.equal(acc1.ok, true);
if (acc1.ok) { assert.equal(A.canAccessBranch(acc1, "b1"), true); assert.equal(A.canAccessBranch(acc1, "b2"), false); assert.equal(A.canAccessBranch(acc1, "b3"), false); }

// 13) بلا فرع رئيسي: يُنشأ الحساب دون تفعيل الدخول
r = await A.createUserAccount({ ...acct({ username: "nobranch", branchIds: [], mainBranchId: "" }), mode: "new", first: "نور", second: "علي", third: "كمال", zkCode: "30", departmentId: "d1", jobTitleId: "t1", hireDate: "2026-12-02" });
assert.equal(r.ok && r.loginEnabled, false);
assert.equal((await A.loginWithAccount("nobranch", "pw1234")).ok, false);

// 14) حساب قديم في الكارت (غير مُعدّ) لا يدخل، وكلمة سر نصية لحساب مُعدّ تُرقّى لتجزئة عند أول دخول
saveCardData("emp_b", { ...emptyCardData(), loginUser: "legacy", loginPassword: "x" });
assert.equal((await A.loginWithAccount("legacy", "x")).ok, false);
saveCardData("emp_b", { ...loadCardData("emp_b"), userGroupIds: [], userMainBranchId: "b1", userBranchIds: ["b1"], loginAllowed: true });
assert.equal((await A.loginWithAccount("legacy", "x")).ok, true);
assert.equal(loadCardData("emp_b").loginPassword, "");
assert.match(loadCardData("emp_b").userPasswordHash ?? "", /^pbkdf2\$/);
assert.equal((await A.loginWithAccount("legacy", "x")).ok, true);

// 15) منع فتح شاشة غير مصرح بها (المسار نفسه وما تحته فقط)
assert.equal(A.screenAllowed("/hr/employees/42", ["/hr/employees"]), true);
assert.equal(A.screenAllowed("/hr/leaves", ["/hr/employees"]), false);
assert.equal(A.screenAllowed("/workspace", []), true);

// 16) فلترة القوائم بنفس المسارات
const mods = [
  { id: "hr", label: "HR", icon: null, screens: [{ id: "employees", label: "الموظفون" }, { id: "leaves", label: "الإجازات" }] },
  { id: "reception", label: "ر", icon: null, screens: [{ id: "clinic", label: "ع" }] },
  { id: "dashboard", label: "د", icon: null, screens: [] },
] as unknown as Parameters<typeof filterModules>[0];
const f = filterModules(mods, ["/hr/employees"]);
assert.deepEqual(f.map((m) => [m.id, m.screens.map((s) => s.id)]), [["hr", ["employees"]]]);
assert.deepEqual(filterModules(mods, ["/dashboard"]).map((m) => m.id), ["dashboard"]);
console.log("OK");

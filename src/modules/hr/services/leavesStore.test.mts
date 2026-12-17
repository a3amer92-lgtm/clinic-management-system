import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.leaves.v1";
const { listLeaves, filterLeaves, convertApprovedLeavesToDone, saveLeave, inclusiveDays, leaveConsumesBalance, previousBalanceAfter } = await import("./leavesStore.ts");

const rec = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  id, requestDate: "2026-12-03", enteredBy: "10", employeeId: "e1", leaveType: "أجازة من الرصيد", from: "2026-12-05", to: "2026-12-10",
  days: 6, balanceBefore: 30, balanceAfter: 24, officialHoliday: "", shift: "الصباحية", reason: "", status, decidedBy: "10", comment: "", ...over,
});
const F = { leaveType: "", official: "", status: "", section: "", unit: "", decidedBy: "", employeeId: "", from: "", to: "" };
const org = (id: string) => ({ e1: { section: "التمريض", unit: "العناية" }, e2: { section: "الإدارة", unit: "الاستقبال" } }[id] ?? { section: "", unit: "" });

// قراءة آمنة وبلا بيانات تلقائية
mem.clear(); assert.deepEqual(listLeaves(), []);
mem.set(KEY, "bad"); assert.deepEqual(listLeaves(), []);
mem.set(KEY, JSON.stringify([rec("1", "طلب"), rec("2", "حالة غريبة"), null, rec("3", "تمت بالفعل")]));
assert.deepEqual(listLeaves().map((l) => l.id), ["1", "3"]);
// القيم تُعرض كما هي (لا حساب للأيام أو الأرصدة)
mem.set(KEY, JSON.stringify([rec("1", "طلب", { days: "7", balanceBefore: 10, balanceAfter: 99 })]));
const one = listLeaves()[0]; assert.equal(one.days, 7); assert.equal(one.balanceAfter, 99);

// التصفية
const data = [
  rec("a", "طلب", { employeeId: "e1", leaveType: "إجازة رسمية", officialHoliday: "عيد", requestDate: "2026-12-01", decidedBy: "10" }),
  rec("b", "رفض", { employeeId: "e2", requestDate: "2026-12-05", decidedBy: "11" }),
  rec("c", "موافقة", { employeeId: "e1", requestDate: "2026-12-10", decidedBy: "10" }),
];
mem.set(KEY, JSON.stringify(data));
const all = listLeaves();
const ids = (f: Partial<typeof F>) => filterLeaves(all, { ...F, ...f }, org).map((l) => l.id);
assert.deepEqual(ids({}), ["a", "b", "c"]);
assert.deepEqual(ids({ leaveType: "إجازة رسمية" }), ["a"]);
assert.deepEqual(ids({ official: "عيد" }), ["a"]);
assert.deepEqual(ids({ status: "رفض" }), ["b"]);
assert.deepEqual(ids({ decidedBy: "11" }), ["b"]);
assert.deepEqual(ids({ employeeId: "e1" }), ["a", "c"]);
assert.deepEqual(ids({ section: "الإدارة" }), ["b"]);
assert.deepEqual(ids({ unit: "العناية" }), ["a", "c"]);
assert.deepEqual(ids({ section: "التمريض", unit: "الاستقبال" }), []);
assert.deepEqual(ids({ from: "2026-12-02", to: "2026-12-10" }), ["b", "c"]); // الحدود شاملة

// التحويل: «موافقة» ضمن المعرّفات فقط، دون المساس بأي شيء آخر
const raw = [rec("1", "موافقة"), rec("2", "موافقة"), rec("3", "طلب"), rec("4", "حالة غريبة"), null, rec("5", "موافقة", { extra: "keep", balanceAfter: 77 })];
mem.set(KEY, JSON.stringify(raw));
assert.equal(convertApprovedLeavesToDone(new Set(["1", "5", "3", "4"])), 2);
const after = JSON.parse(mem.get(KEY)!);
assert.equal(after.length, raw.length);
assert.deepEqual(after.map((r: any) => r && r.status), ["تمت بالفعل", "موافقة", "طلب", "حالة غريبة", null, "تمت بالفعل"]);
assert.equal(after[5].extra, "keep"); assert.equal(after[5].balanceAfter, 77); assert.equal(after[0].balanceBefore, 30);
assert.equal(convertApprovedLeavesToDone(new Set()), 0);
mem.delete(KEY); assert.equal(convertApprovedLeavesToDone(new Set(["x"])), 0); assert.equal(mem.has(KEY), false);

/* ====== إضافة/تعديل الإجازات وحساب الأيام والأرصدة ====== */
assert.equal(inclusiveDays("2026-12-01", "2026-12-03"), 3);
assert.equal(inclusiveDays("2026-12-05", "2026-12-05"), 1);
assert.equal(inclusiveDays("2026-12-30", "2027-01-02"), 4);   // عبر نهاية السنة
assert.equal(inclusiveDays("2026-12-05", "2026-12-01"), 0);   // نهاية قبل البداية
assert.equal(inclusiveDays("", "2026-12-01"), 0);
assert.equal(leaveConsumesBalance("أجازة من الرصيد", "طلب"), true);
assert.equal(leaveConsumesBalance("أجازة من الرصيد", "تمت بالفعل"), true);
assert.equal(leaveConsumesBalance("أجازة من الرصيد", "إلغاء"), false);
assert.equal(leaveConsumesBalance("أجازة من الرصيد", "رفض"), false);
assert.equal(leaveConsumesBalance("أجازة بالخصم", "طلب"), false);
assert.equal(leaveConsumesBalance("نوع غير معروف", "طلب"), false);

const L = (id: string, emp: string, from: string, to: string, over: Record<string, unknown> = {}) => ({
  id, requestDate: "2026-12-03", enteredBy: "admin", employeeId: emp, leaveType: "أجازة من الرصيد", from, to, days: 999,
  balanceBefore: 21, balanceAfter: 0, officialHoliday: "", shift: "الصباحية", reason: "", status: "موافقة", decidedBy: "admin", comment: "", ...over,
}) as any;
const stored = () => JSON.parse(mem.get(KEY)!);

mem.clear();
// 1) أول طلب: الأيام تُحسب من التاريخين (يُتجاهل 999)، والرصيد الافتتاحي كما أُدخل
let r: any = saveLeave(L("a", "e1", "2026-12-01", "2026-12-03"));
assert.equal(r.ok, true); assert.equal(r.saved.days, 3); assert.equal(r.saved.balanceBefore, 21); assert.equal(r.saved.balanceAfter, 18);
// 2) طلب ثانٍ لنفس الموظف: «قبل» يُشتق من السابق ولا يُقبل المرسل (999)
r = saveLeave(L("b", "e1", "2026-12-10", "2026-12-11", { balanceBefore: 999 }));
assert.equal(r.saved.balanceBefore, 18); assert.equal(r.saved.balanceAfter, 16);
assert.equal(previousBalanceAfter("e1"), 16);
// 3) موظف آخر مستقل تماماً
r = saveLeave(L("c", "e2", "2026-12-01", "2026-12-01", { balanceBefore: 30 }));
assert.equal(r.saved.balanceBefore, 30); assert.equal(r.saved.balanceAfter, 29);
// 4) حفظ نفس النموذج مرتين (نفس id) لا يكرر السجل ولا يخصم مرتين
const before = stored().length;
saveLeave(L("b", "e1", "2026-12-10", "2026-12-11")); saveLeave(L("b", "e1", "2026-12-10", "2026-12-11"));
assert.equal(stored().length, before);
assert.deepEqual(stored().filter((x: any) => x.employeeId === "e1").map((x: any) => [x.balanceBefore, x.balanceAfter]), [[21, 18], [18, 16]]);
// 5) تقليص أيام الطلب الأول (3 → 1): يُعاد حساب اللاحق دون خصم مزدوج
r = saveLeave(L("a", "e1", "2026-12-01", "2026-12-01"));
assert.equal(r.saved.balanceAfter, 20);
assert.deepEqual(stored().filter((x: any) => x.employeeId === "e1").map((x: any) => [x.balanceBefore, x.balanceAfter]), [[21, 20], [20, 18]]);
// 6) إلغاء الطلب الأول يسترجع رصيده مرة واحدة، ثم إعادة تفعيله تخصم مرة واحدة فقط
saveLeave(L("a", "e1", "2026-12-01", "2026-12-01", { status: "إلغاء" }));
assert.deepEqual(stored().filter((x: any) => x.employeeId === "e1").map((x: any) => [x.balanceBefore, x.balanceAfter]), [[21, 21], [21, 19]]);
saveLeave(L("a", "e1", "2026-12-01", "2026-12-01", { status: "موافقة" }));
assert.deepEqual(stored().filter((x: any) => x.employeeId === "e1").map((x: any) => [x.balanceBefore, x.balanceAfter]), [[21, 20], [20, 18]]);
// 7) نوع «بالخصم» لا يمس الرصيد
r = saveLeave(L("d", "e1", "2026-12-20", "2026-12-24", { leaveType: "أجازة بالخصم" }));
assert.equal(r.saved.days, 5); assert.equal(r.saved.balanceBefore, 18); assert.equal(r.saved.balanceAfter, 18);
// 8) نقل طلب لموظف آخر يُعيد حساب الموظفين معاً
saveLeave(L("a", "e2", "2026-12-02", "2026-12-02"));
assert.deepEqual(stored().filter((x: any) => x.employeeId === "e1").map((x: any) => [x.id, x.balanceBefore, x.balanceAfter]), [["b", 21, 19], ["d", 19, 19]]);
// 9) سجلات غير مفهومة تبقى كما هي، ولا يُحذف أي سجل
mem.set(KEY, JSON.stringify([null, { junk: true }, L("z", "e9", "2026-12-01", "2026-12-02", { balanceBefore: 10, balanceAfter: 8, days: 2, status: "موافقة" })]));
r = saveLeave(L("y", "e9", "2026-12-05", "2026-12-05"));
const s9 = stored(); assert.equal(s9.length, 4); assert.equal(s9[0], null); assert.deepEqual(s9[1], { junk: true });
assert.equal(r.saved.balanceBefore, 8); assert.equal(r.saved.balanceAfter, 7); // z: 10 − 2 = 8 ثم y: 8 − 1 = 7
// الطلب قبل الاعتماد يعرض الرصيد المتوقع ولا يخصمه
mem.clear();
saveLeave(L("p", "e5", "2026-12-01", "2026-12-02", { status: "طلب" }));
assert.equal(stored()[0].balanceAfter, 19); assert.equal(previousBalanceAfter("e5"), 21);
// 10) فشل التخزين يُبلَّغ عنه
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal((saveLeave(L("q", "e1", "2026-12-01", "2026-12-01")) as any).ok, false);
console.log("leavesStore: all tests passed");

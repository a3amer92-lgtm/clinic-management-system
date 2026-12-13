import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.leaveSystems.v1";
const { listLeaveSystems, saveLeaveSystems, newLeaveSystem, emptyBalance } = await import("./leaveSystemsStore.ts");

// لا توجد بيانات تلقائية، والبيانات التالفة لا تكسر القراءة
mem.clear(); assert.deepEqual(listLeaveSystems(), []);
mem.set(KEY, "bad json"); assert.deepEqual(listLeaveSystems(), []);
mem.set(KEY, JSON.stringify({ a: 1 })); assert.deepEqual(listLeaveSystems(), []);

// عناصر فاسدة تُتجاهل، والحقول الناقصة تأخذ قيماً آمنة
mem.set(KEY, JSON.stringify([null, 5, { name: "بلا id" }, { id: "x", name: "نظام", code: 10, balance: null }]));
const l = listLeaveSystems();
assert.equal(l.length, 1);
assert.deepEqual(l[0], { id: "x", active: true, code: "10", renewable: false, name: "نظام", notes: "", balance: emptyBalance() });

// الصف الجديد فعّال افتراضياً وبإعدادات رصيد فارغة
const n = newLeaveSystem("n1");
assert.equal(n.active, true); assert.equal(n.renewable, false); assert.deepEqual(n.balance, emptyBalance());

// حفظ وقراءة بلا فقد أو تغيير في القيم (الأيام والتواريخ كما أُدخلت)
const sys = [
  { ...newLeaveSystem("a"), code: "10", name: "21 يوم سنويا", notes: "ملاحظة", renewable: true,
    balance: { active: true, day: "1", month: "1", lastRun: "2024-01-01", balanceDays: "21" } },
  { ...newLeaveSystem("b"), active: false, code: "33", name: "موظف جديد" },
];
assert.equal(saveLeaveSystems(sys), true);
assert.deepEqual(listLeaveSystems(), sys);

// فشل التخزين يُبلَّغ عنه ولا يرمي استثناء
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal(saveLeaveSystems(sys), false);
console.log("leaveSystemsStore: all tests passed");

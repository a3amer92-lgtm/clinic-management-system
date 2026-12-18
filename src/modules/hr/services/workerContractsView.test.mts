import assert from "node:assert/strict";

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
const policyStore = await import("./contractPolicyStore.ts");
const m = await import("./workerContractsView.ts");

const policy = policyStore.defaultPolicy();
const today = "2026-12-18";

// المدة المتبقية والحالات
assert.equal(m.remainingDays("2026-12-31", today), 13);
assert.equal(m.remainingDays("2026-12-18", today), 0);
assert.equal(m.remainingDays("2026-12-01", today), -17);
assert.equal(m.remainingDays(null, today), null, "غير محدد المدة بلا مدة متبقية");
assert.equal(m.contractStatus({ endDate: null, state: "approved", renewed: false }, today, 30), "active");
assert.equal(m.contractStatus({ endDate: "2026-12-31", state: "approved", renewed: false }, today, 30), "expiring");
assert.equal(m.contractStatus({ endDate: "2027-06-01", state: "approved", renewed: false }, today, 30), "active");
assert.equal(m.contractStatus({ endDate: "2026-12-17", state: "approved", renewed: false }, today, 30), "expired");
assert.equal(m.contractStatus({ endDate: "2026-12-18", state: "approved", renewed: false }, today, 30), "expiring", "ينتهي اليوم ما زال ساري المفعول");

// حدّ «قريب الانتهاء» من السياسة
assert.equal(m.expiringThresholdDays(policy), Math.max(...policy.alerts.daysBefore));
const off = structuredClone(policy);
off.alerts.enabled = false;
assert.equal(m.expiringThresholdDays(off), m.DEFAULT_EXPIRING_DAYS);

// تواريخ عبر حدود الشهر والسنة
assert.equal(m.shiftIsoDays("2026-12-31", 1), "2027-01-01");
assert.equal(m.shiftIsoDays("2026-03-01", -1), "2026-02-28");
assert.equal(m.slashDate("2026-12-31"), "2026/12/31");

// صفوف من عقود محفوظة (لا بيانات تجريبية)
const mk = (i: number, o: Partial<import("./workerContractsStore.ts").WorkerContract> = {}): import("./workerContractsStore.ts").WorkerContract => ({
  id: `c${i}`, contractNumber: `2026-${String(i).padStart(4, "0")}`, state: "approved", revision: 1,
  employeeId: `e${i}`, employeeName: `موظف ${i}`, employeeCode: String(100 + i), department: i % 2 ? "التمريض" : "الاستقبال", jobTitle: "ممرضة", classification: i % 2 ? "فني" : "إداري",
  typeId: "fixed", typeName: "عقد محدد المدة", open: false, startDate: "2026-01-01", endDate: "2027-06-01", probationDays: 90,
  baseSalary: 1000, allowances: [], benefits: [], clauses: [], notes: "", policyVersion: 1,
  renewedFromId: null, renewedToId: null, termination: null,
  createdAt: "", createdBy: "u", updatedAt: "", updatedBy: "u", approvedAt: null, approvedBy: null, ...o,
});
const contracts = [
  mk(1), // ساري
  mk(2, { endDate: "2026-12-31" }), // قريب الانتهاء
  mk(3, { endDate: "2026-12-17" }), // منتهي
  mk(4, { typeId: "permanent", typeName: "عقد غير محدد المدة", open: true, endDate: null }), // ساري بلا نهاية
  mk(5, { state: "draft" }),
  mk(6, { state: "pending" }),
  mk(7, { state: "terminated", termination: { date: "2026-06-30", reason: "استقالة", by: "u", at: "" } }),
  mk(8, { renewedToId: "c1" }),
];
const rows = contracts.map(m.toRow);
const st = (i: number) => m.contractStatus(rows[i], today, m.expiringThresholdDays(policy));
assert.deepEqual(rows.map((_, i) => st(i)), ["active", "expiring", "expired", "active", "draft", "pending", "terminated", "renewed"]);
assert.equal(m.displayRemainingDays(rows[1], today), 13);
assert.equal(m.displayRemainingDays(rows[2], today), null, "المنتهي لا مدة متبقية له");
assert.equal(m.displayRemainingDays(rows[3], today), null, "غير محدد المدة بلا مدة متبقية");
assert.equal(m.displayRemainingDays(rows[4], today), null, "المسودة بلا مدة متبقية");
assert.equal(m.displayRemainingDays(rows[6], today), null, "المنهي بلا مدة متبقية");
assert.ok(rows.every((r) => !("isDemo" in r)));
assert.equal(rows[3].endDate, null);
assert.equal(rows[6].terminatedOn, "2026-06-30");

// الفلاتر
const f = (p: Partial<typeof m.EMPTY_FILTERS>) => m.filterContracts(rows, { ...m.EMPTY_FILTERS, ...p });
assert.equal(f({}).length, rows.length);
assert.equal(f({ search: "موظف 1" }).length, 1);
assert.equal(f({ search: rows[0].contractNumber }).length, 1);
assert.equal(f({ search: rows[1].employeeCode }).length, 1);
assert.ok(f({ department: "التمريض" }).every((r) => r.department === "التمريض"));
assert.ok(f({ typeId: "permanent" }).every((r) => r.open));
assert.equal(f({ classification: "فني" }).length, rows.filter((r) => r.classification === "فني").length);
// النطاق الزمني: تقاطع المدة مع النطاق؛ غير محدد المدة يظل ظاهراً؛ المنهي يُحسب بتاريخ إنهائه الفعلي
const inRange = f({ from: "2026-12-18", to: "2026-12-31" });
assert.ok(inRange.some((r) => r.open));
assert.ok(inRange.every((r) => r.id !== "c7"), "منهي قبل النطاق فلا يظهر");
assert.ok(inRange.every((r) => r.id !== "c3"), "منتهي قبل النطاق فلا يظهر");
assert.equal(f({ to: "1990-01-01" }).length, 0);

// ترقيم الصفحات
assert.deepEqual(m.pageWindow(124, 1, 10), { page: 1, pages: 13, start: 0, end: 10 });
assert.deepEqual(m.pageWindow(124, 13, 10), { page: 13, pages: 13, start: 120, end: 124 });
assert.equal(m.pageWindow(124, 99, 10).page, 13, "رقم صفحة أكبر من الأخير يُقيَّد");
assert.deepEqual(m.pageWindow(0, 1, 10), { page: 1, pages: 1, start: 0, end: 0 });
assert.deepEqual(m.pageButtons(1, 3), [1, 2, 3]);
assert.deepEqual(m.pageButtons(1, 13), [1, 2, null, 13]);
assert.deepEqual(m.pageButtons(7, 13), [1, null, 6, 7, 8, null, 13]);

// حالات الأزرار
assert.deepEqual(m.actionState(null, null), { history: false, end: false, renew: false });
assert.deepEqual(m.actionState(rows[0], "active"), { history: true, end: true, renew: true });
assert.deepEqual(m.actionState(rows[2], "expired"), { history: true, end: false, renew: true });
assert.equal(m.actionState(rows[3], "active").renew, false, "غير محدد المدة لا يُجدَّد");
assert.deepEqual(m.actionState(rows[4], "draft"), { history: true, end: false, renew: false });
assert.deepEqual(m.actionState(rows[5], "pending"), { history: true, end: false, renew: false });
assert.deepEqual(m.actionState(rows[6], "terminated"), { history: true, end: false, renew: false });
assert.deepEqual(m.actionState(rows[7], "renewed"), { history: true, end: false, renew: false }, "المُجدَّد لا يُجدَّد ولا يُنهى مرة أخرى");

assert.equal(mem.size, 0, "طبقة العرض لا تكتب في التخزين");
console.log("workerContractsView: ok");

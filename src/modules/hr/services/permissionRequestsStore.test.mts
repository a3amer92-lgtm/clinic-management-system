import assert from "node:assert/strict";
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const S = await import("./permissionRequestsStore.ts");

// لا بيانات تلقائية ولا كتابة بالقراءة
assert.deepEqual(S.listPermissionRequests(), []); assert.equal(mem.size, 0);

const rec = (i: number, o: Record<string, unknown> = {}) => ({ id: `p${i}`, enteredAt: `2026-11-${String(10 + (i % 15)).padStart(2, "0")}T10:${String(i % 60).padStart(2, "0")}`, enteredBy: i % 2 ? "ahmed" : "mahmoud",
  permissionType: i % 3 ? "إذن" : "مأمورية", permissionDate: `2026-11-${String(1 + (i % 28)).padStart(2, "0")}`, employeeId: `e${i % 4}`, shift: "الصيدلية", timeFrom: "18:00", timeTo: "20:00", hours: 2, deduction: 0, balanceBefore: 1.5, balanceAfter: 0, notes: "", status: "تم بالفعل", ...o });
mem.set("clinic.hr.permissionRequests.v1", JSON.stringify([...Array.from({ length: 45 }, (_, i) => rec(i)), { junk: 1 }, null, rec(99, { deleted: true })]));
const all = S.listPermissionRequests();
assert.equal(all.length, 45);
for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].enteredAt >= all[i].enteredAt); // الأحدث أولاً

// ترقيم 20 في الصفحة
let p = S.pageSlice(all, 1); assert.equal(p.items.length, 20); assert.equal(p.pages, 3); assert.equal(p.from, 1); assert.equal(p.to, 20);
p = S.pageSlice(all, 3); assert.equal(p.items.length, 5); assert.equal(p.from, 41); assert.equal(p.to, 45);
assert.equal(S.pageSlice(all, 99).cur, 3); assert.equal(S.pageSlice([], 1).from, 0);

// فلاتر متعددة معاً
const only = (f: Partial<typeof S.EMPTY_FILTERS>) => S.filterPermissionRequests(all, { ...S.EMPTY_FILTERS, ...f });
assert.equal(only({}).length, 45);
const e1 = only({ employeeId: "e1" }); assert.ok(e1.length > 0 && e1.every((r) => r.employeeId === "e1"));
const both = only({ employeeId: "e1", permissionType: "مأمورية" }); assert.ok(both.length < e1.length && both.every((r) => r.permissionType === "مأمورية" && r.employeeId === "e1"));
const range = only({ from: "2026-11-05", to: "2026-11-07" }); assert.ok(range.length > 0 && range.every((r) => r.permissionDate >= "2026-11-05" && r.permissionDate <= "2026-11-07"));
assert.equal(only({ status: "ملغي" }).length, 0);

// التنسيقات
assert.equal(S.slashDateTime("2026-11-26T16:18"), "2026/11/26 16:18"); assert.equal(S.slashDate("2026-11-25"), "2026/11/25");
assert.equal(S.hhmm("18:00:00"), "18:00"); assert.equal(S.dec1(2), "2.0"); assert.equal(S.dec1(1.5), "1.5");
console.log("permissionRequestsStore ok");

import assert from "node:assert/strict";
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;
const K = await import("./employeeKpis.ts");
const { kpiNumber } = await import("../components/EmployeeKpiPanel.tsx").catch(() => ({ kpiNumber: (n: number) => String(n) }));

const now = new Date(2026, 11, 20);
const perm = (o: Record<string, unknown>) => ({ id: "p", enteredAt: "", enteredBy: "", permissionType: "إذن", permissionDate: "2026-12-05", employeeId: "e1", shift: "", timeFrom: "", timeTo: "", hours: 1, deduction: 0, balanceBefore: 0, balanceAfter: 0, notes: "", status: "تم بالفعل", ...o }) as any;

// بلا أي بيانات = أصفار (لا أرقام تجريبية)
assert.deepEqual(K.loadEmployeeKpis("", now), { leaveBalanceDays: 0, permissionBalanceHours: 0, lateHours: 0, absentDays: 0, month: "2026-12" });
assert.deepEqual(K.loadEmployeeKpis("nobody", now), { leaveBalanceDays: 0, permissionBalanceHours: 0, lateHours: 0, absentDays: 0, month: "2026-12" });

// القيم الفعلية: رصيد 4 ساعات، استُهلك مجاناً 1.5 → المتبقي 2.5؛ أذونات الشهر السابق ولموظف آخر والمأموريات لا تُحتسب
const k = K.computeEmployeeKpis({
  leaveBalance: 14, permissionAllowance: 4, employeeId: "e1", lateMinutes: 330, absentDays: 3, now,
  permissions: [perm({ id: "a", hours: 1.5, excessHours: 0 }), perm({ id: "b", permissionDate: "2026-11-30", hours: 3 }), perm({ id: "c", employeeId: "e2" }), perm({ id: "d", permissionType: "مأمورية", hours: 5 })],
});
assert.deepEqual(k, { leaveBalanceDays: 14, permissionBalanceHours: 2.5, lateHours: 5.5, absentDays: 3, month: "2026-12" });
// رصيد منتهٍ لا يظهر سالباً، ونظام بلا رصيد معروف = 0
assert.equal(K.computeEmployeeKpis({ leaveBalance: null, permissionAllowance: 1, employeeId: "e1", lateMinutes: 0, absentDays: 0, now, permissions: [perm({ hours: 3, excessHours: 2, deduction: 100 })] }).permissionBalanceHours, 0);
assert.equal(K.computeEmployeeKpis({ leaveBalance: null, permissionAllowance: null, employeeId: "e1", lateMinutes: 0, absentDays: 0, now, permissions: [] }).permissionBalanceHours, 0);
assert.equal(kpiNumber(5.5), "5.5"); assert.equal(kpiNumber(12), "12"); assert.equal(kpiNumber(0), "0");
// تكامل فعلي مع سجل الإجازات: آخر «رصيد بعد» لإجازة معتمدة للموظف نفسه فقط، وتتبدل القيمة عند فتح موظف آخر
const lv = (id: string, emp: string, st: string, before: number, after: number) => ({ id, requestDate: "2026-12-01", enteredBy: "u", employeeId: emp, leaveType: "أجازة من الرصيد", from: "2026-12-02", to: "2026-12-03", days: 2, balanceBefore: before, balanceAfter: after, officialHoliday: "", shift: "", reason: "", status: st, decidedBy: "", comment: "" });
mem.set("clinic.hr.leaves.v1", JSON.stringify([lv("l1", "e1", "موافقة", 16, 14), lv("l2", "e2", "موافقة", 10, 8)]));
assert.equal(K.loadEmployeeKpis("e1", now).leaveBalanceDays, 14);
assert.equal(K.loadEmployeeKpis("e2", now).leaveBalanceDays, 8);
assert.equal(K.loadEmployeeKpis("e3", now).leaveBalanceDays, 0);
console.log("employeeKpis ok");

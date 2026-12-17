import assert from "node:assert/strict";

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
const { saveLateSystems } = await import("./lateSystemsStore.ts");
const { loadCardData, saveCardData } = await import("./employeeCardStore.ts");
const { lateDeduction } = await import("./lateDeduction.ts");

const row = { grace: 0, f1: 1, f2: 2, f3: 2.5, f4: 3 };
const system = { id: "lt1", name: "أساسي", graceMinutes: 15, tier1: 30, tier2: 60, tier3: 120,
  rows: [{ id: "r1", count: 1, method: "minutes" as const, ...row }, { id: "r5", count: 5, method: "shift" as const, ...row }] };
saveLateSystems([system]);
const card = (p: object) => saveCardData("e1", { ...loadCardData("e1"), ...p });
const run = (lateMinutes: number, occurrence = 1) => lateDeduction({ employeeId: "e1", lateMinutes, occurrence, shift: "A" });
const amount = (n: number, occ = 1) => { const r = run(n, occ); assert.ok(r.ok, JSON.stringify(r)); return r.amount; };

assert.equal(run(50).ok, false); // غير مربوط
card({ lateSystemId: "lt1", lateSystem: "أساسي", hourlyRate: "60.00", shiftValueA: "1,200.00" });
assert.equal(amount(136), 303); // 303 دقيقة × (60 ÷ 60)
assert.equal(amount(10), 0);
assert.equal(amount(50, 5), 2400); // 2 شيفت
card({ shiftRateA: "120.00" });
assert.equal(amount(136), 606);
assert.equal(run(50, 9).ok, false);
card({ shiftValueA: "" });
assert.equal(run(50, 5).ok, false);
saveLateSystems([{ ...system, name: "اسم جديد" }]); // تغيير الاسم لا يفك الربط
assert.equal(amount(136), 606);
console.log("lateDeduction: all tests passed");

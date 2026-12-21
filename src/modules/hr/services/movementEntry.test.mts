import assert from "node:assert/strict";
const { unitPrice, defaultUnitType } = await import("./movementEntry.ts");
const { movementTotal } = await import("./movementsStore.ts");

const card = { hourlyRate: "25.00", shiftA: "نظام ليلي ", shiftB: "نظام صباحي", shiftC: "", shiftValueA: "200.00", shiftValueB: "1,200.00", shiftValueC: "" };
const day = (n: number, shiftName: string) => ({ day: n, shiftName, checkIn: "", checkOut: "", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 });
const systems = [
  { id: "n", name: "نظام ليلي", approved: true, autoDirection: false, days: [day(5, "السهر")] },
  { id: "m", name: "نظام صباحي", approved: true, autoDirection: false, days: [day(5, "الصباحية")] },
];
const emp = { id: "e", name: "م", zkCode: "1", createdAt: "", shiftAssignments: [{ shiftId: "n", days: [5] }] };
const price = (u: "hour" | "shift", shift = "السهر", c = card) => unitPrice(u, c, emp, systems as any, shift, "2026-12-17"); // الخميس = 5

assert.deepEqual(price("hour"), { ok: true, value: 25 });
assert.deepEqual(price("shift"), { ok: true, value: 200 });
assert.deepEqual(price("shift", "الصباحية"), { ok: true, value: 1200 });
assert.equal(price("shift", "غير معروف").ok, false); // قيمتان مختلفتان: لا تخمين
assert.equal(price("shift", "غير معروف", { ...card, shiftValueB: "200" }).ok, true);
assert.equal(price("hour", "السهر", { ...card, hourlyRate: "" }).ok, false);
assert.equal(price("shift", "السهر", { ...card, shiftValueA: "0" }).ok, false);
assert.equal(movementTotal(25, 3), 75);
assert.equal(movementTotal(200, 2), 400);
assert.equal(defaultUnitType("addition"), "hour");
assert.equal(defaultUnitType("deduction"), "shift");
console.log("movementEntry: all tests passed");

import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { openingBalanceFor } = await import("./leaveOpeningBalance.ts");
const { saveLeaveSystems, newLeaveSystem } = await import("./leaveSystemsStore.ts");
const { saveCardData, loadCardData } = await import("./employeeCardStore.ts");

// رصيد الإجازة السنوية يأتي من «رصيد النظام» للنظام المسجَّل في كارت الموظف
saveCardData("e1", { ...loadCardData("e1"), leaveSystem: "21 يوم سنويا" });
const system = { ...newLeaveSystem("a"), name: "21 يوم سنويا", annualDays: "21" };
saveLeaveSystems([system]);
assert.equal(openingBalanceFor("e1"), 21);
saveLeaveSystems([{ ...system, annualDays: "30" }]);
assert.equal(openingBalanceFor("e1"), 30);
assert.equal(openingBalanceFor("e2"), null);
console.log("leaveOpeningBalance: all tests passed");

/**
 * المرحلة الخامسة: دورة «كارت الموظف ← الحركات ← احتساب الرواتب».
 * الحالة المرجعية: راتب 15,000 + بدل إجازة رسمية 250 + عجز مستهلكات 10 + حركات ديسمبر 2026.
 */
import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import type { EmployeeCardData } from "../types/employeeCard.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { createPayrollItem, emptyPayrollItemInput, listPayrollItems, type PayrollItemDef } from "./payrollItemsStore.ts";
import type { HrMovement } from "./movementsStore.ts";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const NOW = new Date(2026, 11, 19, 10, 0, 0);
const shift: HrShiftSystem = {
  id: "sh1", name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })),
};
const emp = (id: string, zk: string): HrEmployee => ({ id, name: `موظف ${id}`, zkCode: zk, createdAt: "", shiftAssignments: [{ shiftId: "sh1", days: [0, 1, 2, 3, 4, 5, 6] }] });
const punches = (empId: string, zk: string): AttendanceRecord[] => {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 31; d++) for (const t of ["09:00:00", "17:00:00"])
    out.push({ key: `${zk}|${d}|${t}`, zkCode: zk, recordTime: `2026-12-${String(d).padStart(2, "0")}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: empId, employeeName: null, note: "", isDemo: false });
  return out;
};
const setLine = (c: EmployeeCardData, id: string, amount: string): EmployeeCardData => ({ ...c, lines: c.lines.map((l) => (l.id === id ? { ...l, checked: true, amount } : l)) });
const baseCard = (): EmployeeCardData => ({ ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "15,000.00", monthlyWorkDays: "30" });
const mkItem = (name: string, kind: "earning" | "deduction"): PayrollItemDef => {
  const r = createPayrollItem({ ...emptyPayrollItemInput(), name, kind, calcMethod: "fromEmployeeCard", value: "" });
  assert.ok(r.ok, JSON.stringify(r)); return r.ok ? r.item : (undefined as never);
};
const mv = (id: string, item: PayrollItemDef, total: number, status = "تم بالفعل", employeeId = "e1", date = "2026-12-19"): HrMovement =>
  ({ id, employeeId, employeeName: "x", type: item.name, kind: item.kind === "deduction" ? "deduction" : "addition", itemId: item.id, itemCode: item.code, eventDate: date, total, status, shift: "", enteredAt: "2026-12-19T10:00:00" }) as unknown as HrMovement;

function run(cards: Record<string, EmployeeCardData>, movements: HrMovement[] = [], settings = defaultPayrollSettings()) {
  const employees = Object.keys(cards).map((id, i) => emp(id, String(101 + i)));
  const src: PayrollSources = {
    employees, cards, salarySystems: [{ id: "sal_m", code: "1", name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" }],
    shifts: [shift], records: employees.flatMap((e) => punches(e.id, e.zkCode)), movements, movementTypes: [],
    leaves: [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings, payItems: listPayrollItems(),
  };
  return buildPayroll(src, 2026, 12, NOW).employees;
}
const nums = (r: { totalEarnings: number; totalDeductions: number; net: number }) => [r.totalEarnings, r.totalDeductions, r.net];

const shortage = mkItem("عجز مستهلكات", "deduction");
const custody = mkItem("عهدة", "deduction");
const bonusAdd = mkItem("مكافأة تشغيل", "earning");
const incentive = listPayrollItems().find((i) => i.id === "line.incentives")!;
const officialId = "line.officialLeaveAllowance";
const withShortage = (c: EmployeeCardData): EmployeeCardData => ({ ...c, itemValues: { ...(c.itemValues ?? {}), [shortage.id]: { checked: true, amount: "10" } } });

// 1) راتب أساسي فقط
{ const r = run({ e1: baseCard() })[0]; assert.deepEqual(nums(r), [15000, 0, 15000]); }
// 2) + بدل إجازة رسمية 250 (يدخل دون أي ضبط يدوي في الإعدادات)
{ const r = run({ e1: setLine(baseCard(), officialId, "250") })[0]; assert.deepEqual(nums(r), [15250, 0, 15250]); }
// 2ب) البدل غير المختار في الكارت (checked=false) أو المستبعد صراحةً في الإعدادات لا يدخل
{
  const c = { ...baseCard(), lines: setLine(baseCard(), officialId, "250").lines.map((l) => (l.id === officialId ? { ...l, checked: false } : l)) };
  assert.equal(run({ e1: c })[0].totalEarnings, 15000);
  const s = defaultPayrollSettings(); s.allowances.cardLines[officialId] = { include: false };
  assert.equal(run({ e1: setLine(baseCard(), officialId, "250") }, [], s)[0].totalEarnings, 15000);
}
// 3) + عجز مستهلكات 10 → الحالة المرجعية
{ const r = run({ e1: withShortage(setLine(baseCard(), officialId, "250")) })[0]; assert.deepEqual(nums(r), [15250, 10, 15240]); }
// 4) حركة إضافة معتمدة (حوافز 62.50)
{ const r = run({ e1: baseCard() }, [mv("m1", incentive, 62.5)])[0]; assert.deepEqual(nums(r), [15062.5, 0, 15062.5]); }
// 5) حركة خصم معتمدة (عهدة 125)
{ const r = run({ e1: baseCard() }, [mv("m2", custody, 125)])[0]; assert.deepEqual(nums(r), [15000, 125, 14875]); }
// 6) إضافات وخصومات متعددة: الكارت + حركتان
{
  const r = run({ e1: withShortage(setLine(baseCard(), officialId, "250")) }, [mv("m1", incentive, 62.5), mv("m2", custody, 125), mv("m3", bonusAdd, 100)])[0];
  assert.deepEqual(nums(r), [15250 + 62.5 + 100, 10 + 125, 15250 + 162.5 - 135]);
}
// 7) المعتمد مقابل طلب/ملغاة/مرفوضة + شهر آخر
{
  const ms = [mv("a", incentive, 50, "طلب"), mv("b", incentive, 60, "إلغاء"), mv("c", custody, 70, "موافقة"), mv("d", incentive, 80, "تم بالفعل", "e1", "2026-11-30")];
  const r = run({ e1: baseCard() }, ms)[0];
  assert.deepEqual(nums(r), [15000, 70, 14930]);
}
// 8–10) الإجماليات تساوي مجموع البنود المعروضة
{
  const r = run({ e1: withShortage(setLine(baseCard(), officialId, "250")) }, [mv("m1", incentive, 62.5), mv("m2", custody, 125)])[0];
  const sum = (g: string) => r.lines.filter((l) => l.group === g).reduce((a, l) => a + l.amount, 0);
  assert.equal(r.totalEarnings, sum("earning")); assert.equal(r.totalDeductions, sum("deduction"));
  assert.equal(r.net, r.totalEarnings - r.totalDeductions);
  assert.deepEqual(nums(r), [15312.5, 135, 15177.5]);
}
// 11) إعادة الاحتساب/إعادة الفتح لا تكرّر شيئاً، وتكرار نفس الحركة (نفس المعرّف) لا يُحتسب مرتين
{
  const cards = { e1: withShortage(setLine(baseCard(), officialId, "250")) };
  const ms = [mv("m1", incentive, 62.5), mv("m1", incentive, 62.5), mv("m2", custody, 125)];
  const a = run(cards, ms)[0], b = run(cards, ms)[0];
  assert.deepEqual(nums(a), nums(b)); assert.deepEqual(nums(a), [15312.5, 135, 15177.5]);
  assert.equal(a.lines.filter((l) => l.label === "بدل اجازة رسمية").length, 1);
}
// 12) موظف آخر لا يتأثر، والربط بمعرّف الموظف لا بالاسم
{
  const cards = { e1: withShortage(setLine(baseCard(), officialId, "250")), e2: baseCard() };
  const ms = [mv("m1", incentive, 62.5, "تم بالفعل", "e1"), mv("m9", custody, 999, "تم بالفعل", "e3")];
  const rs = run(cards, ms);
  assert.deepEqual(nums(rs[0]), [15312.5, 10, 15302.5]);
  assert.deepEqual(nums(rs[1]), [15000, 0, 15000]);
}
console.log("payrollCardMovements: OK");

import assert from "node:assert/strict";
import type { HrShiftDay, HrShiftSystem } from "../types/index.ts";
import { computeSalaryFields, parseAmount, shiftHours, hourlyFromSalary } from "./salaryCalc.ts";

const day = (d: number, i: string, o: string, next = false): HrShiftDay =>
  ({ day: d, shiftName: "x", checkIn: i, checkOut: o, checkOutNextDay: next, autoOvertime: false, overtimeFactor: 1 });
const sys = (name: string, days: HrShiftDay[]): HrShiftSystem => ({ id: name, name, approved: true, autoDirection: false, days });
const week = (i: string, o: string, next = false) => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, i, o, next));

const base = {
  salaryAmount: "6,000.00", monthlyWorkDays: "30", dailyWorkHours: "8", shiftA: "", shiftB: "", shiftC: "",
  hourlyRate: "", shiftValueA: "", shiftValueB: "", shiftValueC: "", shiftRateA: "", shiftRateB: "", shiftRateC: "",
};

// ساعات الشيفت
assert.equal(shiftHours(sys("a", week("09:00", "17:00"))), 8);
assert.equal(shiftHours(sys("n", week("20:00", "06:00", true))), 10);
assert.equal(shiftHours(sys("n2", week("22:00", "06:00"))), 8); // يعبر منتصف الليل
assert.equal(shiftHours(sys("e", week("", ""))), null);
assert.equal(shiftHours(undefined), null);
// الأكثر تكراراً
assert.equal(shiftHours(sys("m", [day(0, "09:00", "13:00"), day(1, "09:00", "17:00"), day(2, "09:00", "17:00")])), 8);

// الساعة = المرتب / (أيام × ساعات)
assert.equal(hourlyFromSalary(6000, 30, 8), 25);
assert.equal(hourlyFromSalary(6000, 0, 8), null);
assert.equal(parseAmount("٦٬٠٠٠٫٥٠"), 6000.5);

// الحساب: شيفت مسجّل 12 ساعة، وشيفت غير مسجّل يتبع ساعات اليوم، وشيفت بلا اسم لا يُلمس
const systems = [sys("ليلي", week("19:00", "07:00", true))];
const p = computeSalaryFields({ ...base, shiftA: "ليلي", shiftB: "غير مسجل" }, systems)!;
assert.equal(p.hourlyRate, "25.00");
assert.equal(p.shiftRateA, "25.00");
assert.equal(p.shiftValueA, "300.00");
assert.equal(p.shiftValueB, "200.00");
assert.equal(p.shiftValueC, undefined);

// تغيّر المرتب / الساعات يعيد الحساب
assert.equal(computeSalaryFields({ ...base, salaryAmount: "9000", shiftA: "ليلي" }, systems)!.shiftValueA, "450.00");
assert.equal(computeSalaryFields({ ...base, dailyWorkHours: "10", shiftA: "ليلي" }, systems)!.hourlyRate, "20.00");

// مدخلات غير صالحة: لا تغيير
assert.equal(computeSalaryFields({ ...base, salaryAmount: "" }, systems), null);
assert.equal(computeSalaryFields({ ...base, salaryAmount: "abc" }, systems), null);
assert.equal(computeSalaryFields({ ...base, monthlyWorkDays: "0" }, systems), null);
assert.equal(computeSalaryFields({ ...base, dailyWorkHours: "" }, systems), null);
// مرتب صفر = قيم صفرية
assert.equal(computeSalaryFields({ ...base, salaryAmount: "0.00", shiftA: "ليلي" }, systems)!.shiftValueA, "0.00");

console.log("salaryCalc ok");

// ربط «المرتب» ببند «مرتب أساسى» في بنود إضافية للراتب
{
  const { withBasicSalaryLine, syncBasicLineOnLoad, BASIC_SALARY_LINE_ID } = await import("./salaryCalc.ts");
  const lines = [{ id: BASIC_SALARY_LINE_ID, amount: "0.00" }, { id: "line.shift1", amount: "5.00" }];
  assert.deepEqual(withBasicSalaryLine(lines, "5,000.00"), [{ id: BASIC_SALARY_LINE_ID, amount: "5,000.00" }, { id: "line.shift1", amount: "5.00" }]);
  assert.equal(syncBasicLineOnLoad(lines, "4,500.00")[0].amount, "4,500.00");
  assert.equal(syncBasicLineOnLoad(lines, "4,500.00")[1].amount, "5.00");
  assert.equal(syncBasicLineOnLoad(lines, "0.00"), lines);
  const kept = [{ id: BASIC_SALARY_LINE_ID, amount: "3,000.00" }];
  assert.equal(syncBasicLineOnLoad(kept, "4,500.00"), kept, "قيمة قديمة غير صفرية لا تُستبدل");
}

// عرض المبلغ المكتوب: بلا فاصل آلاف وبلا أصفار عشرية زائدة
{
  const { fmtPlain } = await import("./salaryCalc.ts");
  assert.equal(fmtPlain(20000), "20000");
  assert.equal(fmtPlain(parseAmount("20,000.00")), "20000");
  assert.equal(fmtPlain(parseAmount("٢٠٠٠٠")), "20000");
  assert.equal(fmtPlain(1250.5), "1250.5");
  assert.equal(fmtPlain(83.3333), "83.33");
  assert.equal(fmtPlain(0), "0");
}

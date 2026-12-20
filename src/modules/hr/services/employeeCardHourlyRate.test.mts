import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { minuteFromHourly, computeSalaryFields } = await import("./salaryCalc.ts");
const { emptyCardData, loadCardData, saveCardData } = await import("./employeeCardStore.ts");
const { unitPrice } = await import("./movementEntry.ts");

// قيمة الدقيقة = قيمة الساعة ÷ 60 (عرض فقط، منزلتان عشريتان)
assert.equal(minuteFromHourly("60"), "1.00");
assert.equal(minuteFromHourly("60.00"), "1.00");
assert.equal(minuteFromHourly("1,200.00"), "20.00");
assert.equal(minuteFromHourly("٦٠"), "1.00");          // أرقام عربية
assert.equal(minuteFromHourly("25"), "0.42");
assert.equal(minuteFromHourly("0"), "0.00");
assert.equal(minuteFromHourly(""), null);
assert.equal(minuteFromHourly("  "), null);
assert.equal(minuteFromHourly("abc"), null);

// الحفظ والاسترجاع: قيمة الساعة تعود كما حُفظت، وقيمة الدقيقة لا تُخزَّن إطلاقاً
mem.clear();
const card = { ...emptyCardData(), salaryBasis: "hours" as const, hourlyRate: "60.00" };
assert.equal(saveCardData("emp_h", card), true);
const raw = JSON.parse(mem.get("clinic.hr.employeeCards.v1")!).emp_h as Record<string, unknown>;
assert.equal(raw.hourlyRate, "60.00");
assert.equal(Object.keys(raw).some((k) => /minute/i.test(k)), false);
const back = loadCardData("emp_h");
assert.equal(back.hourlyRate, "60.00");
assert.equal(minuteFromHourly(back.hourlyRate), "1.00");

// تغيير قيمة الساعة وإعادة الحفظ
saveCardData("emp_h", { ...back, hourlyRate: "90.00" });
assert.equal(loadCardData("emp_h").hourlyRate, "90.00");
assert.equal(minuteFromHourly(loadCardData("emp_h").hourlyRate), "1.50");

// محرك الحركات يقرأ نفس الحقل (hourlyRate) بلا مصدر ثانٍ
assert.deepEqual(unitPrice("hour", loadCardData("emp_h"), undefined, [], "", "2026-12-17"), { ok: true, value: 90 });

// الأنظمة الأخرى: الحساب التلقائي من المرتب كما هو (لا يتأثر بالتعديل)
const patch = computeSalaryFields({
  ...emptyCardData(), salaryAmount: "6000", monthlyWorkDays: "30", dailyWorkHours: "8",
}, []);
assert.equal(patch?.hourlyRate, "25.00");

console.log("employeeCardHourlyRate: all tests passed");

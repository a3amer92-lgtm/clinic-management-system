/**
 * المرحلة الثانية (ب): ربط تعريفات «بنود المرتبات» بكارت الموظف ومحرك الاحتساب ومسير الرواتب.
 * يغطي الحالات الستة عشر المطلوبة. الشهر المختبَر: نوفمبر 2026 (راتب شهري 6000 بلا غياب).
 */
import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import type { EmployeeCardData } from "../types/employeeCard.ts";
import { emptyCardData, loadCardData, saveCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { createPayrollItem, emptyPayrollItemInput, listPayrollItems, setPayrollItemActive, updatePayrollItem, activeItemsFor, itemAppliesTo } from "./payrollItemsStore.ts";
import { approvePayrollRun, getApprovedRun } from "./payrollRunsStore.ts";
import { payslipHtml } from "./payrollPrint.ts";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const NOW = new Date(2026, 11, 18, 10, 0, 0);
const shift: HrShiftSystem = {
  id: "sh1", name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })),
};
const emp = (id: string, zk: string): HrEmployee => ({ id, name: `موظف ${id}`, zkCode: zk, createdAt: "", shiftAssignments: [{ shiftId: "sh1", days: [0, 1, 2, 3, 4, 5, 6] }] });
function punches(empId: string, zk: string): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 30; d++) for (const t of ["09:00:00", "17:00:00"]) {
    out.push({ key: `${zk}|${d}|${t}`, zkCode: zk, recordTime: `2026-11-${String(d).padStart(2, "0")}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: empId, employeeName: null, note: "", isDemo: false });
  }
  return out;
}
const baseCard = (extra: Partial<EmployeeCardData> = {}): EmployeeCardData => ({ ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "6,000.00", monthlyWorkDays: "30", ...extra });

function sources(cards: Record<string, EmployeeCardData>): PayrollSources {
  const employees = Object.keys(cards).map((id, i) => emp(id, String(101 + i)));
  return {
    employees, cards,
    salarySystems: [{ id: "sal_m", code: "1", name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" }],
    shifts: [shift], records: employees.flatMap((e) => punches(e.id, e.zkCode)), movements: [], movementTypes: [],
    leaves: [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings: defaultPayrollSettings(),
    payItems: listPayrollItems(),
  };
}
const calc = (cards: Record<string, EmployeeCardData>) => buildPayroll(sources(cards), 2026, 11, NOW).employees;
const one = (card: EmployeeCardData) => calc({ e1: card })[0];
const make = (p: Partial<ReturnType<typeof emptyPayrollItemInput>>) => {
  const r = createPayrollItem({ ...emptyPayrollItemInput(), name: "بند", value: "500", ...p });
  assert.ok(r.ok, JSON.stringify(r));
  return r.ok ? r.item : (undefined as never);
};
const reset = () => mem.clear();

// خط الأساس: لا بنود معرَّفة → الصافي = الراتب الأساسي
reset();
assert.equal(one(baseCard()).net, 6000);
assert.equal(one(baseCard()).lines.filter((l) => l.category === "payItem").length, 0);

// 1) استحقاق بمبلغ ثابت → يضاف للمستحقات
reset();
{
  const it = make({ name: "بدل سكن", kind: "earning", calcMethod: "fixed", value: "500" });
  const r = one(baseCard());
  const l = r.lines.find((x) => x.item?.id === it.id)!;
  assert.equal(l.group, "earning"); assert.equal(l.amount, 500);
  assert.equal(r.totalEarnings, 6500); assert.equal(r.totalDeductions, 0); assert.equal(r.net, 6500);
  assert.equal(r.status, "eligible", JSON.stringify(r.issues));
}

// 2) استقطاع بمبلغ ثابت → يضاف للاستقطاعات، والنوع من التعريف لا من الاسم
reset();
{
  // اسم «بدل» لكن نوعه استقطاع: يجب أن يُعامل كاستقطاع
  const it = make({ name: "بدل خصم تجريبي", kind: "deduction", calcMethod: "fixed", value: "200" });
  const r = one(baseCard());
  const l = r.lines.find((x) => x.item?.id === it.id)!;
  assert.equal(l.group, "deduction");
  assert.equal(r.totalDeductions, 200); assert.equal(r.totalEarnings, 6000); assert.equal(r.net, 5800);
}

// 3) نسبة من الراتب: لا أساس حساب معتمد في التعريف → لا مبلغ افتراضي، «تحتاج إعداداً»، والصافي لا يتغير
reset();
{
  const it = make({ name: "نسبة", kind: "earning", calcMethod: "percentOfSalary", value: "10" });
  const r = one(baseCard());
  assert.equal(r.lines.some((l) => l.item?.id === it.id), false);
  assert.equal(r.net, 6000);
  assert.ok(r.unavailableItems?.some((u) => u.id === it.id && /تحتاج إعداداً/.test(u.reason)));
  assert.equal(r.status, "review");
  assert.ok(r.issues.some((i) => i.category === "payItem"));
}

// 4) مبلغ من كارت الموظف: يُحتسب من قيمة الكارت؛ غير المُدخل لا يتحول إلى صفر ولا يمنع الاعتماد؛ المدخل غير الصالح يحتاج مراجعة
reset();
{
  const it = make({ name: "عمولة", kind: "earning", calcMethod: "fromEmployeeCard", value: "" });
  const withVal = one(baseCard({ itemValues: { [it.id]: { amount: "750.00", checked: true } } }));
  assert.equal(withVal.lines.find((l) => l.item?.id === it.id)?.amount, 750);
  assert.equal(withVal.net, 6750);
  const missing = one(baseCard());
  assert.equal(missing.lines.some((l) => l.item?.id === it.id), false);
  assert.ok(missing.unavailableItems?.some((u) => u.id === it.id), "يظهر كغير متاح بسببه");
  assert.equal(missing.status, "eligible");
  assert.equal(missing.net, 6000);
  const bad = one(baseCard({ itemValues: { [it.id]: { amount: "abc", checked: true } } }));
  assert.equal(bad.status, "review");
  assert.equal(bad.net, 6000);
  // استبعاد صريح من الكارت (إلغاء التفعيل)
  const off = one(baseCard({ itemValues: { [it.id]: { amount: "750", checked: false } } }));
  assert.equal(off.net, 6000);
}

// 5) بند لجميع الموظفين  6) بند لموظفين محددين  7) موظف خارج النطاق
reset();
{
  make({ name: "للجميع", calcMethod: "fixed", value: "100" });
  make({ name: "لـ e1 فقط", calcMethod: "fixed", value: "40", scope: { mode: "employees", ids: ["e1"] } });
  make({ name: "قسم أ", calcMethod: "fixed", value: "30", scope: { mode: "departments", ids: ["d1"] } });
  make({ name: "مسمى س", calcMethod: "fixed", value: "20", scope: { mode: "jobTitles", ids: ["j1"] } });
  const [a, b, c] = calc({ e1: baseCard({ sectionId: "d1" }), e2: baseCard(), e3: baseCard({ jobTitleId: "j1" }) });
  assert.equal(a.net, 6000 + 100 + 40 + 30);      // الجميع + e1 + قسم d1
  assert.equal(b.net, 6000 + 100);                // خارج كل النطاقات الخاصة
  assert.equal(c.net, 6000 + 100 + 20);           // المسمى j1
  assert.equal(b.lines.some((l) => l.label === "لـ e1 فقط"), false);
  const who = { employeeId: "e2", sectionId: "", jobTitleId: "" };
  assert.equal(itemAppliesTo(listPayrollItems().find((i) => i.name === "قسم أ")!, who), false);
  assert.equal(activeItemsFor(listPayrollItems(), who).filter((i) => !i.legacy).length, 1);
}

// 8) بند غير فعال لا يُحتسب، وقيمه التاريخية في الكارت لا تُحذف
reset();
{
  const it = make({ name: "مؤقت", calcMethod: "fromEmployeeCard", value: "" });
  const card = baseCard({ itemValues: { [it.id]: { amount: "300", checked: true } } });
  assert.equal(one(card).net, 6300);
  assert.ok(setPayrollItemActive(it.id, false).ok);
  assert.equal(one(card).net, 6000);
  assert.equal(listPayrollItems().find((i) => i.id === it.id)?.active, false);
  assert.equal(card.itemValues?.[it.id]?.amount, "300");
  // الحفظ والتحميل لا يفقدان القيمة رغم التعطيل
  assert.ok(saveCardData("e1", card));
  assert.equal(loadCardData("e1").itemValues?.[it.id]?.amount, "300");
}

// 9) منع الاحتساب المكرر
reset();
{
  const it = make({ name: "بدل", calcMethod: "fixed", value: "100" });
  const src = sources({ e1: baseCard() });
  src.payItems = [...src.payItems!, { ...it }]; // التعريف نفسه مكرراً (تالف)
  const r = buildPayroll(src, 2026, 11, NOW).employees[0];
  assert.equal(r.lines.filter((l) => l.item?.id === it.id).length, 1);
  assert.equal(r.net, 6100);
  // الراتب الأساسي مرة واحدة فقط، والبنود الأساسية القديمة (مرتب أساسى/ورديات/اوفرتايم/حوافز/مكافأت) لا تدخل بلا اختيار في إعدادات الرواتب
  const withLegacy = one(baseCard({ lines: baseCard().lines.map((l) => ({ ...l, amount: "999.00", checked: true })) }));
  assert.equal(withLegacy.lines.filter((l) => l.category === "basic").length, 1);
  // المرحلة 5: «بدل اجازة رسمية» استحقاق ثابت يدخل تلقائياً (999)؛ وباقي البنود القديمة لها مصادرها الخاصة فلا تدخل.
  assert.equal(withLegacy.net, 6100 + 999);
  assert.deepEqual(withLegacy.lines.filter((l) => l.category === "allowance").map((l) => l.label), ["بدل اجازة رسمية"]);
  // بند أساسي مختار في الإعدادات لكن تعريفه معطّل: لا يُحتسب
  const s2 = sources({ e1: baseCard({ lines: baseCard().lines.map((l) => ({ ...l, amount: "50.00" })) }) });
  s2.settings.allowances.cardLines["line.incentives"] = { include: true } as never;
  const on = buildPayroll(s2, 2026, 11, NOW).employees[0];
  assert.equal(on.lines.some((l) => l.label === "حوافز"), true);
  setPayrollItemActive("line.incentives", false);
  const s3 = sources({ e1: s2.cards.e1 }); s3.settings = s2.settings;
  const off = buildPayroll(s3, 2026, 11, NOW).employees[0];
  assert.equal(off.lines.some((l) => l.label === "حوافز"), false);
}

// 10-12) الإجماليات والصافي مع أكثر من بند
reset();
{
  make({ name: "استحقاق 1", kind: "earning", calcMethod: "fixed", value: "250.50" });
  make({ name: "استحقاق 2", kind: "earning", calcMethod: "fixed", value: "100" });
  make({ name: "استقطاع 1", kind: "deduction", calcMethod: "fixed", value: "75.25" });
  const r = one(baseCard());
  assert.equal(r.totalEarnings, 6350.5);
  assert.equal(r.totalDeductions, 75.25);
  assert.equal(r.net, 6275.25);
  assert.equal(r.net, (r.totalEarnings ?? 0) - (r.totalDeductions ?? 0));
}

// 13) عرض التفاصيل داخل قسيمة الراتب (النوع والمبلغ وغير المتاح مع سببه)
reset();
{
  make({ name: "بدل سكن", kind: "earning", calcMethod: "fixed", value: "500" });
  make({ name: "قسط", kind: "deduction", calcMethod: "fixed", value: "120" });
  make({ name: "نسبة معلقة", kind: "earning", calcMethod: "percentOfSalary", value: "5" });
  const r = one(baseCard());
  const html = payslipHtml(r, { year: 2026, month: 11, settings: defaultPayrollSettings(), approved: false, printedAt: NOW } as never);
  assert.ok(html.includes("بدل سكن") && html.includes("قسط"));
  assert.ok(html.includes("استحقاق") && html.includes("استقطاع"));
  assert.ok(html.includes("نسبة معلقة") && html.includes("تحتاج إعداداً"));
}

// 14) حماية المسيرات المعتمدة: تعديل/تعطيل التعريف أو الكارت لاحقاً لا يغيّر المسير
reset();
{
  const it = make({ name: "بدل سكن", kind: "earning", calcMethod: "fixed", value: "500" });
  const res = buildPayroll(sources({ e1: baseCard() }), 2026, 11, NOW);
  assert.equal(res.employees[0].status, "eligible");
  const ap = approvePayrollRun({ year: 2026, month: 11, employees: res.employees, settings: res.settings, approver: "u", now: NOW });
  assert.ok(ap.ok, JSON.stringify(ap));
  const before = JSON.stringify(getApprovedRun(2026, 11)!.employees);
  assert.ok(updatePayrollItem(it.id, { ...emptyPayrollItemInput(), name: "بدل سكن", kind: "deduction", calcMethod: "fixed", value: "9999" }).ok);
  setPayrollItemActive(it.id, false);
  assert.equal(JSON.stringify(getApprovedRun(2026, 11)!.employees), before);
  const run = getApprovedRun(2026, 11)!.employees[0];
  const l = run.lines.find((x) => x.item?.id === it.id)!;
  assert.deepEqual([l.item?.name, l.item?.kind, l.item?.calcMethod, l.item?.value, l.item?.scope.mode, l.item?.amount], ["بدل سكن", "earning", "fixed", "500", "all", 500]);
  assert.equal(run.net, 6500);
}

// 15) الحفاظ على بيانات البنود القديمة في الكروت (المبالغ والمعرّفات)
reset();
{
  const c = baseCard();
  c.lines = c.lines.map((l, i) => ({ ...l, amount: `${(i + 1) * 10}.00` }));
  assert.ok(saveCardData("e1", c));
  const back = loadCardData("e1");
  assert.deepEqual(back.lines.map((l) => [l.id, l.amount]), c.lines.map((l) => [l.id, l.amount]));
  assert.equal(back.lines.length, 11);
  assert.equal(back.itemValues, undefined, "لا يُنشأ حقل جديد في الكروت القديمة");
}

// 16) لا ضرائب ولا تأمينات بلا سياسة معتمدة: الخصائص محفوظة فقط
reset();
{
  make({ name: "خاضع", kind: "earning", calcMethod: "fixed", value: "1000", taxable: true, employeeInsurancePct: "11", hospitalInsurancePct: "18.75" });
  const r = one(baseCard());
  assert.equal(r.net, 7000, "لا خصم ضريبة/تأمين افتراضي");
  assert.equal(r.totalDeductions, 0);
  assert.ok(r.notConfigured.includes("الضرائب") && r.notConfigured.includes("التأمينات الاجتماعية"));
}

console.log("payrollItemsPayroll: ok");

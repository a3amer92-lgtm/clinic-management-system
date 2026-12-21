/** تعديل شاشة بنود إضافية للرواتب: خصائص ديناميكية + ربط النطاق بنظام المرتب (بمعرّفه) + ظهور البند في الكارت. */
import assert from "node:assert/strict";
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
};
const S = await import("./payrollItemsStore.ts");
const { emptyCardData, loadCardData, saveCardData } = await import("./employeeCardStore.ts");
const { defaultPayrollSettings } = await import("./payrollSettingsStore.ts");
const { defaultLeaveTypes } = await import("./leaveTypesStore.ts");
const { buildPayroll } = await import("./payrollData.ts");
const reset = () => mem.clear();
const inp = (p: any = {}) => ({ ...S.emptyPayrollItemInput(), name: "بدل انتقال", value: "300", ...p });
const mk = (p: any = {}) => { const r = S.createPayrollItem(inp(p)); assert.ok(r.ok, JSON.stringify(r)); return (r as any).item as import("./payrollItemsStore.ts").PayrollItemDef; };
const reload = (id: string) => S.listPayrollItems().find((i) => i.id === id)!;

// 1-3) استحقاق/استقطاع وتغيير النوع (بما فيها البند الأساسي)، ويبقى بعد إعادة القراءة
reset();
{
  const a = mk({ name: "أ", kind: "earning" }); const b = mk({ name: "ب", kind: "deduction" });
  assert.equal(reload(a.id).kind, "earning"); assert.equal(reload(b.id).kind, "deduction");
  assert.ok(S.updatePayrollItem(a.id, inp({ name: "أ", kind: "deduction" })).ok);
  assert.equal(reload(a.id).kind, "deduction");
  const legacy = S.listPayrollItems().find((i) => i.legacy)!;
  assert.equal(legacy.kind, "earning");
  assert.ok(S.updatePayrollItem(legacy.id, S.inputFromItem({ ...legacy, kind: "deduction" })).ok);
  const after = reload(legacy.id);
  assert.equal(after.kind, "deduction"); assert.equal(after.id, legacy.id, "المعرّف القديم ثابت"); assert.equal(after.name, legacy.name);
}

// 4) كل Checkbox مستقل عن الآخر ويُحفظ
reset();
{
  const it = mk({ name: "ج" });
  for (const f of ["taxable", "variableSalary", "addAndDeduct"] as const) {
    const others = (["taxable", "variableSalary", "addAndDeduct"] as const).filter((x) => x !== f);
    const before = others.map((o) => reload(it.id)[o]);
    assert.ok(S.setPayrollItemFlag(it.id, f, true).ok);
    assert.equal(reload(it.id)[f], true);
    assert.deepEqual(others.map((o) => reload(it.id)[o]), before, "لا تتغير خاصية أخرى");
    assert.ok(S.setPayrollItemFlag(it.id, f, false).ok);
    assert.equal(reload(it.id)[f], false);
  }
  assert.ok(S.setPayrollItemFlag(it.id, "variableSalary", true).ok);
  assert.ok(S.setPayrollItemActive(it.id, false).ok);
  const r = reload(it.id);
  assert.deepEqual([r.active, r.variableSalary, r.taxable, r.addAndDeduct, r.kind], [false, true, false, false, "earning"]);
  assert.deepEqual(S.inputFromItem(r).scope, { mode: "all", ids: [] });
}

// 5-6) نسب التأمينات: مستقلة، عشرية، 0..100، وغير المحددة تبقى null وتُعرض «-»
reset();
{
  const it = mk({ name: "د", employeeInsurancePct: "11", hospitalInsurancePct: "18.75" });
  assert.equal(S.formatPct(reload(it.id).employeeInsurancePct), "11.00%");
  assert.equal(S.formatPct(reload(it.id).hospitalInsurancePct), "18.75%");
  const none = mk({ name: "هـ" });
  assert.equal(reload(none.id).employeeInsurancePct, null);
  assert.equal(S.formatPct(null), "-");
  assert.ok(S.validatePayrollItemInput(S.listPayrollItems(), inp({ name: "و", employeeInsurancePct: "101" })).employeeInsurancePct);
  assert.ok(S.validatePayrollItemInput(S.listPayrollItems(), inp({ name: "و", hospitalInsurancePct: "-1" })).hospitalInsurancePct);
  assert.equal(S.validatePayrollItemInput(S.listPayrollItems(), inp({ name: "و", employeeInsurancePct: "0", hospitalInsurancePct: "100" })).employeeInsurancePct, undefined);
}

// 7-13) النطاق بنظام المرتب (بالمعرّف) وظهوره/اختفاؤه
reset();
{
  const one = mk({ name: "بنظام واحد", scope: { mode: "salarySystems", ids: ["sal_a"] } });
  const two = mk({ name: "بنظامين", scope: { mode: "salarySystems", ids: ["sal_a", "sal_b"] } });
  const all = mk({ name: "للجميع" });
  assert.ok(S.validatePayrollItemInput(S.listPayrollItems(), inp({ name: "فارغ", scope: { mode: "salarySystems", ids: [] } })).scope, "لا بد من نظام");
  const names = (sys: string) => S.activeItemsFor(S.listPayrollItems(), { employeeId: "e", sectionId: "", jobTitleId: "", salarySystemId: sys }).filter((i) => !i.legacy).map((i) => i.name).sort();
  assert.deepEqual(names("sal_a"), ["بنظام واحد", "بنظامين", "للجميع"].sort());
  assert.deepEqual(names("sal_b"), ["بنظامين", "للجميع"].sort());
  assert.deepEqual(names("sal_c"), ["للجميع"]);     // خارج النطاق
  assert.deepEqual(names(""), ["للجميع"]);          // موظف بلا نظام
  // تغيير نظام الموظف يغيّر ما يظهر له
  assert.notDeepEqual(names("sal_a"), names("sal_c"));
  // الاسم النصي لا يُستخدم: المعرّف فقط
  assert.equal(S.itemAppliesTo(one, { employeeId: "e", sectionId: "", jobTitleId: "", salarySystemId: "اساسى وتأخير" }), false);
  // تحديث نطاق البند يحدّث الظهور
  assert.ok(S.updatePayrollItem(one.id, inp({ name: "بنظام واحد", scope: { mode: "salarySystems", ids: ["sal_c"] } })).ok);
  assert.deepEqual(names("sal_a").includes("بنظام واحد"), false);
  assert.deepEqual(names("sal_c").includes("بنظام واحد"), true);
  // تعطيل البند لا يُظهره
  assert.ok(S.setPayrollItemActive(all.id, false).ok);
  assert.equal(names("sal_c").includes("للجميع"), false);
  void two;
}

// 14) بقاء القيم بعد «تحديث الصفحة» (إعادة القراءة من التخزين) + 15) القيم القديمة في الكروت
reset();
{
  const it = mk({ name: "ز", kind: "deduction", taxable: true, variableSalary: true, addAndDeduct: true, employeeInsurancePct: "5.5", hospitalInsurancePct: "7", scope: { mode: "salarySystems", ids: ["sal_a"] } });
  const raw = mem.get(S.PAYROLL_ITEMS_KEY)!;
  mem.clear(); mem.set(S.PAYROLL_ITEMS_KEY, raw);
  const r = reload(it.id);
  assert.deepEqual([r.kind, r.taxable, r.variableSalary, r.addAndDeduct, r.employeeInsurancePct, r.hospitalInsurancePct, r.scope], ["deduction", true, true, true, "5.5", "7", { mode: "salarySystems", ids: ["sal_a"] }]);
  const f = S.inputFromItem(r);
  assert.deepEqual([f.kind, f.taxable, f.employeeInsurancePct, f.scope.ids], ["deduction", true, "5.5", ["sal_a"]]);
  // قيم الكارت القديمة (مبالغ البنود الأساسية وقيم البنود المعرَّفة) لا تضيع عند تغيير النطاق/التعطيل
  const c = emptyCardData(); c.salarySystemId = "sal_z";
  c.lines = c.lines.map((l, i) => ({ ...l, amount: `${i + 1}.00` }));
  c.itemValues = { [it.id]: { amount: "123", checked: true } };
  assert.ok(saveCardData("e1", c));
  S.updatePayrollItem(it.id, inp({ name: "ز", kind: "earning", scope: { mode: "salarySystems", ids: ["sal_other"] } }));
  S.setPayrollItemActive(it.id, false);
  const back = loadCardData("e1");
  assert.equal(back.itemValues?.[it.id]?.amount, "123");
  assert.deepEqual(back.lines.map((l) => l.amount), c.lines.map((l) => l.amount));
}

// الاحتساب: بند أساسي نوعه استقطاع يذهب للاستقطاعات (لا يُفترض استحقاقاً)
reset();
{
  const legacy = S.listPayrollItems().find((i) => i.id === "line.incentives")!;
  assert.ok(S.updatePayrollItem(legacy.id, S.inputFromItem({ ...legacy, kind: "deduction" })).ok);
  const card = { ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "6,000.00", monthlyWorkDays: "30" };
  card.lines = card.lines.map((l) => (l.id === "line.incentives" ? { ...l, amount: "100.00", checked: true } : l));
  const settings = defaultPayrollSettings(); settings.allowances.cardLines["line.incentives"] = { include: true } as never;
  const shift = { id: "sh", name: "ص", approved: true, autoDirection: false, days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "ص", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })) };
  const res = buildPayroll({
    employees: [{ id: "e1", name: "م", zkCode: "1", createdAt: "", shiftAssignments: [{ shiftId: "sh", days: [0, 1, 2, 3, 4, 5, 6] }] }], cards: { e1: card },
    salarySystems: [{ id: "sal_m", code: "1", name: "اساسى", active: true, createdAt: "", updatedAt: "" }], shifts: [shift as any], records: [], movements: [], movementTypes: [],
    leaves: [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings, payItems: S.listPayrollItems(),
  }, 2026, 11, new Date(2026, 11, 18));
  const r = res.employees[0];
  assert.equal(r.totalDeductions, 100); assert.equal(r.totalEarnings, 6000); assert.equal(r.net, 5900);
}
console.log("payrollItemsDynamic: ok");

// ب) اختيار موظفي البند داخل الجدول: الكل / نظام / أكثر من نظام، وحفظها بمعرّفات الأنظمة
reset();
{
  const a = S.scopeToggleSystem(S.scopeAll(), "sys1", true);
  assert.deepEqual(a, { mode: "salarySystems", ids: ["sys1"] });
  const b = S.scopeToggleSystem(a, "sys2", true);
  assert.deepEqual(b.ids, ["sys1", "sys2"]);
  assert.deepEqual(S.scopeToggleSystem(b, "sys1", false), { mode: "salarySystems", ids: ["sys2"] });
  // نطاق قديم (قسم) يُستبدل عند اختيار نظام
  assert.deepEqual(S.scopeToggleSystem({ mode: "departments", ids: ["d1"] }, "sys1", true), { mode: "salarySystems", ids: ["sys1"] });
  // إلغاء آخر نظام يترك النطاق فارغاً فيرفضه التحقق (لا يتحول صامتاً إلى «الجميع»)
  const empty = S.scopeToggleSystem(a, "sys1", false);
  const item = mk({ name: "بند نطاق" });
  const res = S.updatePayrollItem(item.id, { ...S.inputFromItem(item), scope: empty });
  assert.ok(!res.ok && (res as any).errors.scope);
  // حفظ أكثر من نظام وبقاؤه بعد إعادة القراءة
  assert.ok(S.updatePayrollItem(item.id, { ...S.inputFromItem(item), scope: b }).ok);
  assert.deepEqual(reload(item.id).scope, { mode: "salarySystems", ids: ["sys1", "sys2"] });
  assert.ok(S.updatePayrollItem(item.id, { ...S.inputFromItem(reload(item.id)), scope: S.scopeAll() }).ok);
  assert.deepEqual(reload(item.id).scope, { mode: "all", ids: [] });
  // بند جديد بلا طريقة احتساب ثابتة (fromEmployeeCard) يُحفظ دون مبلغ، ونسبتا التأمينات مستقلتان
  const n = S.createPayrollItem({ ...S.emptyPayrollItemInput(), name: "بند صف جديد", calcMethod: "fromEmployeeCard", employeeInsurancePct: "11", hospitalInsurancePct: "18.75" });
  assert.ok(n.ok, JSON.stringify(n));
  assert.equal(reload((n as any).item.id).employeeInsurancePct, "11");
  assert.equal(reload((n as any).item.id).hospitalInsurancePct, "18.75");
}
console.log("inline scope tests ok");

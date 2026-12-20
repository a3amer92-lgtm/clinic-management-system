import assert from "node:assert/strict";

const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
(globalThis as any).localStorage = storage;

const S = await import("./payrollItemsStore.ts");
const { CARD_LINE_OPTIONS } = await import("./employeeCardStore.ts");
const { PAYROLL_SETTINGS_KEY, defaultPayrollSettings, savePayrollSettings } = await import("./payrollSettingsStore.ts");
const { PAYROLL_RUNS_KEY } = await import("./payrollRunsStore.ts");
const { parseDemoBackup } = await import("../../settings/services/demoBackup.ts");

const KEY = S.PAYROLL_ITEMS_KEY;
const input = (p: Partial<ReturnType<typeof S.emptyPayrollItemInput>> = {}) => ({ ...S.emptyPayrollItemInput(), name: "بدل سكن", value: "500", ...p });
const reset = () => mem.clear();

/* ---------- المفاتيح ---------- */
assert.equal(KEY, "clinic.hr.payrollItems.v1");
assert.ok(KEY.startsWith("clinic."), "يدخل في النسخ الاحتياطي");
assert.equal(S.EMPLOYEE_CARDS_KEY, "clinic.hr.employeeCards.v1");
// ثابت كروت الموظفين المنسوخ يطابق ما في employeeCardStore فعلاً
{
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./employeeCardStore.ts", import.meta.url), "utf8");
  assert.ok(src.includes(`STORAGE_KEY = "${S.EMPLOYEE_CARDS_KEY}"`));
}

/* ---------- الترحيل: البنود القديمة ---------- */
reset();
{
  const d = S.loadPayrollItems();
  assert.equal(mem.has(KEY), false, "القراءة لا تكتب");
  assert.equal(d.items.length, CARD_LINE_OPTIONS.length);
  assert.equal(d.migrated, false);
  // المعرّفات القديمة محفوظة كما هي، بلا تكرار، وبأكواد تسلسلية من 101
  assert.deepEqual(d.items.map((i) => i.id), CARD_LINE_OPTIONS.map((o) => o.id));
  assert.ok(d.items.some((i) => i.id === "line.basicSalary" && i.name === "مرتب أساسى"));
  assert.deepEqual(d.items.map((i) => i.code), CARD_LINE_OPTIONS.map((_, i) => 101 + i));
  assert.equal(d.nextCode, 101 + CARD_LINE_OPTIONS.length);
  assert.ok(d.items.every((i) => i.legacy && i.kind === "earning" && i.calcMethod === "fromEmployeeCard" && i.active));
  // القيم غير المعروفة لا تصبح صفراً
  assert.ok(d.items.every((i) => i.value === null && i.employeeInsurancePct === null && i.hospitalInsurancePct === null));
  assert.equal(S.formatPct(null), "-");
  assert.equal(S.formatPct("5"), "5.00%");
  assert.equal(S.loadPayrollItems().items[0].id, d.items[0].id, "قراءة ثانية بنفس النتيجة");
}

// لا إعادة ترحيل: بعد أول حفظ تُثبَّت القائمة، ولا يتكرر أي بند قديم عند القراءات التالية
reset();
{
  const r = S.createPayrollItem(input());
  assert.ok(r.ok);
  const raw = JSON.parse(mem.get(KEY)!);
  assert.equal(raw.migrated, true);
  for (let i = 0; i < 3; i++) assert.equal(S.listPayrollItems().length, CARD_LINE_OPTIONS.length + 1);
  assert.equal(S.listPayrollItems().filter((i) => i.id === "line.basicSalary").length, 1);
  // بند أساسي مكرر في التخزين (تالف) يُدمج في واحد
  raw.items.push({ ...raw.items[0] });
  mem.set(KEY, JSON.stringify(raw));
  assert.equal(S.listPayrollItems().filter((i) => i.id === raw.items[0].id).length, 1);
}

// ترحيل لا يمس كروت الموظفين ولا إعدادات الرواتب
reset();
{
  const cards = JSON.stringify({ e1: { lines: [{ id: "line.basicSalary", reason: "مرتب أساسى", amount: "4500.00", checked: true }] } });
  mem.set(S.EMPLOYEE_CARDS_KEY, cards);
  const settings = defaultPayrollSettings();
  assert.ok(savePayrollSettings(settings, "t").ok);
  const settingsBefore = mem.get(PAYROLL_SETTINGS_KEY);
  S.createPayrollItem(input());
  S.setPayrollItemActive("line.basicSalary", false);
  assert.equal(mem.get(S.EMPLOYEE_CARDS_KEY), cards, "كروت الموظفين كما هي حرفياً");
  assert.equal(mem.get(PAYROLL_SETTINGS_KEY), settingsBefore, "إعدادات الرواتب كما هي حرفياً");
  // وحفظ إعدادات الرواتب لا يمس التعريفات
  const itemsBefore = mem.get(KEY);
  assert.ok(savePayrollSettings({ ...settings, general: { ...settings.general, notes: "x" } }, "t").ok);
  assert.equal(mem.get(KEY), itemsBefore);
}

/* ---------- إضافة بند ---------- */
reset();
{
  const base = S.listPayrollItems().length;
  const r = S.createPayrollItem(input({ name: "  بدل   سكن ", taxable: true, employeeInsurancePct: "٥", hospitalInsurancePct: "3.5", scope: { mode: "employees", ids: ["e1", "e1", "e2"] } }));
  assert.ok(r.ok); if (!r.ok) throw 0;
  const it = r.item;
  assert.equal(it.name, "بدل سكن");
  assert.equal(it.code, 101 + CARD_LINE_OPTIONS.length);
  assert.ok(it.id.startsWith("pi_"));
  assert.equal(it.kind, "earning"); assert.equal(it.calcMethod, "fixed"); assert.equal(it.value, "500");
  assert.equal(it.taxable, true); assert.equal(it.employeeInsurancePct, "5"); assert.equal(it.hospitalInsurancePct, "3.5");
  assert.deepEqual(it.scope, { mode: "employees", ids: ["e1", "e2"] }, "تكرار المعرّفات يُزال");
  assert.equal(it.legacy, false);
  assert.equal(S.listPayrollItems().length, base + 1);
  // أكواد تسلسلية
  const r2 = S.createPayrollItem(input({ name: "بدل مواصلات", kind: "deduction" }));
  assert.ok(r2.ok && r2.item.code === it.code + 1);
}

// الحقول تتبع طريقة الاحتساب: القيمة غير المستخدمة لا تُحفظ
reset();
{
  const card = S.createPayrollItem(input({ name: "بند كارت", calcMethod: "fromEmployeeCard", value: "999" }));
  assert.ok(card.ok && card.item.value === null);
  const pct = S.createPayrollItem(input({ name: "نسبة", calcMethod: "percentOfSalary", value: "12.5" }));
  assert.ok(pct.ok && pct.item.value === "12.5");
}

/* ---------- التحقق ---------- */
reset();
{
  const items = S.listPayrollItems();
  const errs = (p: object) => S.validatePayrollItemInput(items, input(p));
  assert.ok(errs({ name: "   " }).name);
  assert.ok(errs({ value: "" }).value);
  assert.ok(errs({ value: "abc" }).value);
  assert.ok(errs({ value: "-5" }).value);
  assert.ok(errs({ calcMethod: "percentOfSalary", value: "101" }).value);
  assert.equal(errs({ calcMethod: "percentOfSalary", value: "100" }).value, undefined);
  assert.equal(errs({ calcMethod: "fromEmployeeCard", value: "" }).value, undefined);
  assert.ok(errs({ employeeInsurancePct: "150" }).employeeInsurancePct);
  assert.ok(errs({ hospitalInsurancePct: "x" }).hospitalInsurancePct);
  assert.equal(errs({ employeeInsurancePct: "" }).employeeInsurancePct, undefined, "اختياري");
  assert.ok(errs({ scope: { mode: "departments", ids: [] } }).scope);
  assert.ok(errs({ scope: { mode: "employees", ids: [] } }).scope);
  assert.equal(errs({ scope: { mode: "all", ids: [] } }).scope, undefined);
  assert.deepEqual(errs({}), {});
  // لا حفظ عند وجود خطأ
  const bad = S.createPayrollItem(input({ name: "" }));
  assert.ok(!bad.ok && bad.errors.name);
  assert.equal(mem.has(KEY), false);
}

// تكرار الاسم (مطبَّع) ممنوع في نفس النوع، ومسموح في نوع آخر، وتعديل البند نفسه لا يعدّ تكراراً
reset();
{
  const a = S.createPayrollItem(input({ name: "بدل سكن" }));
  assert.ok(a.ok); if (!a.ok) throw 0;
  const dup = S.createPayrollItem(input({ name: "بَدَل  سكن" }));
  assert.ok(!dup.ok && dup.errors.name);
  assert.ok(S.createPayrollItem(input({ name: "بدل سكن", kind: "deduction" })).ok);
  assert.ok(S.updatePayrollItem(a.item.id, input({ name: "بدل سكن", value: "700" })).ok);
  // الاسم القديم لبند أساسي محجوز لنفس النوع
  assert.ok(!S.createPayrollItem(input({ name: "مرتب أساسى" })).ok);
}

/* ---------- الأكواد: لا تتكرر ولا تُعاد بعد الحذف ---------- */
reset();
{
  const a = S.createPayrollItem(input({ name: "أ" })); const b = S.createPayrollItem(input({ name: "ب" }));
  assert.ok(a.ok && b.ok); if (!a.ok || !b.ok) throw 0;
  assert.ok(S.deletePayrollItem(b.item.id).ok);
  const c = S.createPayrollItem(input({ name: "ج" }));
  assert.ok(c.ok && c.item.code === b.item.code + 1, "كود المحذوف لا يُعاد");
  const codes = S.listPayrollItems().map((i) => i.code);
  assert.equal(new Set(codes).size, codes.length);
  // أكواد مكررة في تخزين تالف تُصلَح بلا تكرار
  const raw = JSON.parse(mem.get(KEY)!);
  raw.items[raw.items.length - 1].code = raw.items[0].code;
  mem.set(KEY, JSON.stringify(raw));
  const fixed = S.listPayrollItems().map((i) => i.code);
  assert.equal(new Set(fixed).size, fixed.length);
}

/* ---------- تعديل ---------- */
reset();
{
  const r = S.createPayrollItem(input({ name: "مكافأة" }));
  assert.ok(r.ok); if (!r.ok) throw 0;
  const u = S.updatePayrollItem(r.item.id, input({ name: "مكافأة سنوية", kind: "deduction", calcMethod: "percentOfSalary", value: "10", variableSalary: true, addAndDeduct: true, active: false, scope: { mode: "jobTitles", ids: ["t1"] } }));
  assert.ok(u.ok); if (!u.ok) throw 0;
  assert.equal(u.item.id, r.item.id); assert.equal(u.item.code, r.item.code); assert.equal(u.item.createdAt, r.item.createdAt);
  assert.equal(u.item.name, "مكافأة سنوية"); assert.equal(u.item.kind, "deduction"); assert.equal(u.item.value, "10");
  assert.equal(u.item.active, false); assert.equal(u.item.variableSalary, true); assert.equal(u.item.addAndDeduct, true);
  assert.deepEqual(u.item.scope, { mode: "jobTitles", ids: ["t1"] });
  assert.deepEqual(S.listPayrollItems().find((i) => i.id === r.item.id), u.item);
  assert.ok(!S.updatePayrollItem("nope", input()).ok);
  assert.ok((S.updatePayrollItem("nope", input()) as any).notFound);
}

// البند الأساسي: الاسم/الطريقة مقفلان، والنوع وغيره قابل للتعديل
reset();
{
  const u = S.updatePayrollItem("line.basicSalary", input({ name: "اسم آخر", kind: "deduction", calcMethod: "fixed", value: "9", taxable: true, employeeInsurancePct: "11", scope: { mode: "departments", ids: ["d1"] } }));
  assert.ok(u.ok); if (!u.ok) throw 0;
  assert.equal(u.item.name, "مرتب أساسى"); assert.equal(u.item.kind, "deduction");
  assert.equal(u.item.calcMethod, "fromEmployeeCard"); assert.equal(u.item.value, null);
  assert.equal(u.item.taxable, true); assert.equal(u.item.employeeInsurancePct, "11");
  assert.equal(u.item.id, "line.basicSalary");
}

/* ---------- تعطيل ---------- */
reset();
{
  const r = S.createPayrollItem(input());
  assert.ok(r.ok); if (!r.ok) throw 0;
  const off = S.setPayrollItemActive(r.item.id, false);
  assert.ok(off.ok && off.item.active === false);
  assert.equal(S.listPayrollItems().find((i) => i.id === r.item.id)!.active, false);
  const same = S.listPayrollItems().find((i) => i.id === r.item.id)!;
  assert.equal(same.value, "500"); assert.equal(same.name, "بدل سكن");
  assert.ok(S.setPayrollItemActive(r.item.id, true).ok);
  // تعطيل بند أساسي لا يكتب في كارت الموظف
  assert.ok(S.setPayrollItemActive("line.bonuses", false).ok);
}

/* ---------- الحذف ---------- */
reset();
{
  const r = S.createPayrollItem(input({ name: "بند مؤقت" }));
  assert.ok(r.ok); if (!r.ok) throw 0;
  assert.deepEqual(S.getPayrollItemUsage(r.item), { used: false, reasons: [] });
  const del = S.deletePayrollItem(r.item.id);
  assert.ok(del.ok);
  assert.equal(S.listPayrollItems().some((i) => i.id === r.item.id), false);
  assert.equal(S.deletePayrollItem(r.item.id).ok, false);
  assert.equal((S.deletePayrollItem(r.item.id) as any).reason, "notFound");
}

// منع حذف البند المستخدم + اقتراح التعطيل
reset();
{
  // 1) بند أساسي (جزء من بنية الكارت)
  const d1 = S.deletePayrollItem("line.basicSalary");
  assert.ok(!d1.ok && d1.reason === "used" && d1.suggestDisable === true && d1.usage.reasons.length > 0);
  assert.ok(S.listPayrollItems().some((i) => i.id === "line.basicSalary"));
  S.setPayrollItemActive("line.basicSalary", false);
  const d1b = S.deletePayrollItem("line.basicSalary");
  assert.ok(!d1b.ok && d1b.reason === "used" && d1b.suggestDisable === false, "المعطَّل بالفعل: لا اقتراح تعطيل");

  // 2) بند جديد موجود في كارت موظف
  const r = S.createPayrollItem(input({ name: "بند مستخدم" }));
  assert.ok(r.ok); if (!r.ok) throw 0;
  mem.set(S.EMPLOYEE_CARDS_KEY, JSON.stringify({ e1: { lines: [{ id: r.item.id, reason: "x", amount: "10", checked: true }] }, e2: { archivedLines: [{ id: r.item.id }] }, e3: {} }));
  const u = S.getPayrollItemUsage(r.item);
  assert.equal(u.used, true); assert.ok(u.reasons.some((x) => x.includes("2")));
  const d2 = S.deletePayrollItem(r.item.id);
  assert.ok(!d2.ok && d2.reason === "used");
  assert.ok(S.listPayrollItems().some((i) => i.id === r.item.id), "لم يُحذف");
  mem.delete(S.EMPLOYEE_CARDS_KEY);

  // 3) بند مذكور في مسير محفوظ
  mem.set(PAYROLL_RUNS_KEY, JSON.stringify([{ id: "run1", snapshot: { lines: [{ ref: r.item.id }] } }]));
  const d3 = S.deletePayrollItem(r.item.id);
  assert.ok(!d3.ok && d3.reason === "used" && (d3 as any).usage.reasons.some((x: string) => x.includes("مسير")));
  mem.delete(PAYROLL_RUNS_KEY);

  // 4) بعد زوال الاستخدام يُحذف
  assert.ok(S.deletePayrollItem(r.item.id).ok);
}

/* ---------- الحفظ والاسترجاع بعد تحديث الصفحة ---------- */
reset();
{
  const r = S.createPayrollItem(input({ name: "بدل مواصلات", taxable: true, employeeInsurancePct: "3", scope: { mode: "departments", ids: ["d9"] } }));
  assert.ok(r.ok); if (!r.ok) throw 0;
  S.setPayrollItemActive("line.bonuses", false);
  // «تحديث الصفحة»: استيراد جديد للوحدة يقرأ من نفس التخزين
  const fresh = await import(`./payrollItemsStore.ts?reload=${Date.now()}`);
  const list = fresh.listPayrollItems();
  assert.deepEqual(list.find((i: any) => i.id === r.item.id), r.item);
  assert.equal(list.find((i: any) => i.id === "line.bonuses").active, false);
  assert.equal(list.length, CARD_LINE_OPTIONS.length + 1);
}

/* ---------- تخزين تالف / فشل الكتابة ---------- */
reset();
{
  for (const bad of ["not json", "null", "[]", '"x"', JSON.stringify({ items: "x" }), JSON.stringify({ items: [null, 5, { id: "", code: 1 }, { id: "a", code: 0, name: "x" }, { id: "b", code: 7, name: "" }] })]) {
    mem.set(KEY, bad);
    const d = S.loadPayrollItems();
    assert.equal(d.items.length, CARD_LINE_OPTIONS.length, `تالف: ${bad}`);
  }
  // قيم غريبة داخل بند سليم لا تتحول إلى أصفار
  mem.set(KEY, JSON.stringify({ migrated: true, nextCode: 500, items: [{ id: "pi_x", code: 300, name: "س", kind: "weird", calcMethod: "weird", value: "oops", employeeInsurancePct: "bad", scope: { mode: "x", ids: [1, "a"] } }] }));
  const it = S.listPayrollItems().find((i) => i.id === "pi_x")!;
  assert.equal(it.kind, "earning"); assert.equal(it.calcMethod, "fromEmployeeCard");
  assert.equal(it.value, null); assert.equal(it.employeeInsurancePct, null);
  assert.deepEqual(it.scope, { mode: "all", ids: [] });
  assert.ok(S.loadPayrollItems().nextCode >= 500);
}
reset();
{
  const orig = storage.setItem;
  storage.setItem = () => { throw new Error("quota"); };
  const r = S.createPayrollItem(input());
  assert.ok(!r.ok && r.storage === true);
  assert.equal(S.setPayrollItemActive("line.bonuses", false).ok, false);
  assert.equal((S.deletePayrollItem("line.bonuses") as any).ok, false);
  storage.setItem = orig;
  assert.equal(mem.has(KEY), false);
}

/* ---------- البحث ---------- */
{
  const a = { name: "بدل سكن", code: 102 };
  assert.ok(S.matchesItemSearch(a, ""));
  assert.ok(S.matchesItemSearch(a, "سكن"));
  assert.ok(S.matchesItemSearch(a, "102"));
  assert.ok(S.matchesItemSearch(a, "١٠٢"), "أرقام عربية");
  assert.ok(S.matchesItemSearch(a, "بدل  سكن"));
  assert.ok(!S.matchesItemSearch(a, "ضرائب"));
  assert.ok(!S.matchesItemSearch(a, "999"));
}

/* ---------- النسخ الاحتياطي ---------- */
{
  const good = { app: "clinic-management-system", version: "1", createdAt: new Date().toISOString(), data: { [KEY]: { version: 1, migrated: true, nextCode: 112, items: [] } } };
  assert.ok(parseDemoBackup(good));
  assert.throws(() => parseDemoBackup({ ...good, data: { [KEY]: [] } }), /غير صالحة/);
  // التصدير/الاستعادة في BackupSettingsPage يعتمد على البادئة clinic. وسلامة JSON: دورة كاملة
  reset();
  S.createPayrollItem(input({ name: "للنسخ" }));
  const exported: Record<string, unknown> = {};
  for (const [k, v] of mem) if (k.startsWith("clinic.")) exported[k] = JSON.parse(v);
  assert.ok(KEY in exported);
  const before = S.listPayrollItems();
  reset();
  for (const [k, v] of Object.entries(exported)) mem.set(k, JSON.stringify(v));
  assert.deepEqual(S.listPayrollItems(), before);
  // استعادة نسخة قديمة بلا هذا المفتاح: البنود القديمة فقط، بلا فقد ولا تكرار
  reset();
  mem.set(S.EMPLOYEE_CARDS_KEY, JSON.stringify({ e1: {} }));
  assert.equal(S.listPayrollItems().length, CARD_LINE_OPTIONS.length);
}

/* ---------- حفظ «موظفي البند» المعلّق دفعة واحدة (التعديل داخل الخلية + زر حفظ الهيدر) ---------- */
reset();
{
  const a = S.createPayrollItem(input({ name: "بند أ" }));
  const b = S.createPayrollItem(input({ name: "بند ب" }));
  assert.ok(a.ok && b.ok);
  const before = mem.get(KEY);
  // لا تغييرات: لا كتابة
  assert.deepEqual(S.applyPayrollItemScopes({}), { ok: true, count: 0 });
  assert.equal(mem.get(KEY), before);
  // حفظ ناجح لبندين معاً دون المساس ببقية الخصائص
  const sys = { mode: "salarySystems" as const, ids: ["sys1"] };
  const r = S.applyPayrollItemScopes({ [a.item.id]: sys, [b.item.id]: S.scopeAll() });
  assert.deepEqual(r, { ok: true, count: 2 });
  const A = S.listPayrollItems().find((i) => i.id === a.item.id)!;
  assert.deepEqual(A.scope, sys);
  assert.equal(A.name, "بند أ"); assert.equal(A.value, "500"); assert.equal(A.code, a.item.code);
  // تغيير غير صالح (نظام بلا معرّفات) أو بند مفقود: لا يُحفظ شيء (ذرّي)
  const snapshot = mem.get(KEY);
  const bad = S.applyPayrollItemScopes({ [a.item.id]: S.scopeAll(), [b.item.id]: { mode: "salarySystems", ids: [] } });
  assert.equal(bad.ok, false);
  assert.equal(mem.get(KEY), snapshot);
  const gone = S.applyPayrollItemScopes({ [a.item.id]: S.scopeAll(), nope: S.scopeAll() });
  assert.equal(gone.ok === false && gone.missing?.[0], "nope");
  assert.equal(mem.get(KEY), snapshot);
  // فشل التخزين: يُبلَّغ ولا يضيع شيء
  const realSet = storage.setItem;
  storage.setItem = () => { throw new Error("quota"); };
  const fail = S.applyPayrollItemScopes({ [a.item.id]: S.scopeAll() });
  storage.setItem = realSet;
  assert.equal(fail.ok === false && fail.storage, true);
  assert.equal(mem.get(KEY), snapshot);
}

console.log("payrollItemsStore: all tests passed");

import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const {
  PAYROLL_SETTINGS_KEY, defaultPayrollSettings, loadPayrollSettings, savePayrollSettings,
  normalizePayrollSettings, validatePayrollSettings, parseFactor, isPolicyActive, resolveStageResponsible,
} = await import("./payrollSettingsStore.ts");
const runsStore = await import("./payrollRunsStore.ts");

// الافتراضي: لا تُفعَّل أي سياسة خصم أو إضافي، والقراءة لا تكتب في التخزين
mem.clear();
const d = loadPayrollSettings();
assert.equal(mem.has(PAYROLL_SETTINGS_KEY), false);
for (const p of [d.absenceLate.absence, d.absenceLate.unpaidLeave]) {
  for (const b of [p.monthly, p.hourly, p.shift]) { assert.equal(b.enabled, false); assert.equal(b.method, "unset"); assert.equal(isPolicyActive(b), false); }
}
assert.equal(d.absenceLate.late.enabled, false);
assert.equal(d.absenceLate.earlyLeave.enabled, false);
assert.equal(d.overtime.enabled, false);
assert.equal(d.overtime.source, "unset");
assert.equal(d.deductions.insurance.configured, false);
assert.equal(d.deductions.tax.configured, false);
assert.equal(d.deductions.advances.configured, false);
assert.equal(d.approval.snapshotOnApproval, true);
assert.equal(d.approval.lockApproved, true);
assert.deepEqual(d.allowances.countedStatuses, ["موافقة", "تم بالفعل"]);

// الغياب والإجازة بدون راتب مستقلان
const s1 = defaultPayrollSettings();
s1.absenceLate.absence.monthly = { enabled: true, method: "calendarDays" };
const r1 = savePayrollSettings(s1, "admin");
assert.equal(r1.ok, true);
const back = loadPayrollSettings();
assert.equal(back.absenceLate.absence.monthly.enabled, true);
assert.equal(back.absenceLate.absence.monthly.method, "calendarDays");
assert.equal(back.absenceLate.unpaidLeave.monthly.enabled, false);
assert.equal(back.updatedBy, "admin");
assert.ok(back.updatedAt);

// تفعيل بلا طريقة يُسقَط عند التطبيع (حتى لو كُتب في التخزين يدوياً)
const raw = defaultPayrollSettings();
raw.absenceLate.absence.hourly = { enabled: true, method: "unset" };
raw.overtime = { ...raw.overtime, enabled: true, source: "unset" };
const n = normalizePayrollSettings(raw);
assert.equal(n.absenceLate.absence.hourly.enabled, false);
assert.equal(n.overtime.enabled, false);
assert.equal(normalizePayrollSettings({ absenceLate: { absence: { monthly: { enabled: true, method: "bogus" } } } }).absenceLate.absence.monthly.enabled, false);

// التحقق
const bad = defaultPayrollSettings();
bad.general.cycleStartDay = 31;
bad.overtime = { ...bad.overtime, enabled: true, source: "attendance", normal: { factorSource: "fixed", fixedFactor: "0" } };
bad.overtime.restDay = { enabled: true, factor: "" };
bad.allowances.countedStatuses = [];
bad.absenceLate.late = { enabled: true, source: "fixedSystem", systemId: "" };
const errs = validatePayrollSettings(bad);
for (const k of ["general.cycleStartDay", "overtime.normal.fixedFactor", "overtime.restDay.factor", "allowances.countedStatuses", "absence.late.systemId"]) assert.ok(errs[k], k);
const fail = savePayrollSettings(bad, "admin");
assert.equal(fail.ok, false);
assert.equal(loadPayrollSettings().general.cycleStartDay, 1);   // لم يُحفظ شيء
assert.ok(validatePayrollSettings({ ...defaultPayrollSettings(), absenceLate: { ...defaultPayrollSettings().absenceLate, late: { enabled: true, source: "fixedSystem", systemId: "gone" } } }, ["a"])["absence.late.systemId"]);

// أرقام عربية
assert.equal(parseFactor("١٫٥"), 1.5);
assert.ok(Number.isNaN(parseFactor("abc")));

// أنواع الحركات ومفاتيحها
const t = defaultPayrollSettings();
t.allowances.types = { "حوافز": { include: true } };
t.deductions.types = { "خصم جزاءات": { include: true } };
assert.equal(savePayrollSettings(t, "admin").ok, true);
const tl = loadPayrollSettings();
assert.equal(tl.allowances.types["حوافز"].include, true);
assert.equal(tl.deductions.types["خصم جزاءات"].include, true);

// تالف تماماً → الافتراضي الآمن
mem.set(PAYROLL_SETTINGS_KEY, "not json");
assert.equal(loadPayrollSettings().absenceLate.absence.monthly.enabled, false);
mem.set(PAYROLL_SETTINGS_KEY, JSON.stringify([1, 2]));
assert.equal(loadPayrollSettings().general.currency, "EGP");

// ===== المسؤولون عن دورة الرواتب (الاعتماد والصرف) =====
{
  mem.clear();
  // الافتراضي: غير محدد، ولا يمنع شيئاً
  const d0 = loadPayrollSettings();
  assert.deepEqual(d0.approval.responsibles, { review: "", send: "", disburse: "" });
  assert.equal(resolveStageResponsible(d0, "review"), null);
  assert.equal(resolveStageResponsible(d0, "send"), null);

  // 1) + 4) حفظ واسترجاع مسؤول المراجعة ومسؤول تسجيل الصرف، 5) جهات مختلفة للمراحل
  const a = defaultPayrollSettings();
  a.approval = { ...a.approval, recalcBeforeApproval: false, requireConfirmation: false, recordApprover: false, responsibles: { review: "hr", send: "finance", disburse: "hr" } };
  assert.equal(savePayrollSettings(a, "admin").ok, true);
  const b = loadPayrollSettings();
  assert.deepEqual(b.approval.responsibles, { review: "hr", send: "finance", disburse: "hr" });
  assert.equal(resolveStageResponsible(b, "review"), "hr");
  assert.equal(resolveStageResponsible(b, "send"), "finance");   // 2) مسؤول الإرسال مستقل
  assert.equal(resolveStageResponsible(b, "disburse"), "hr");
  // 6) لم تُفقد الإعدادات الحالية للاعتماد
  assert.equal(b.approval.recalcBeforeApproval, false);
  assert.equal(b.approval.requireConfirmation, false);
  assert.equal(b.approval.recordApprover, false);
  assert.equal(b.approval.snapshotOnApproval, true);
  assert.equal(b.approval.lockApproved, true);

  // 3) «نفس مسؤول المراجعة» يتبع الإعداد الأول تلقائياً عند تغييره
  const c = loadPayrollSettings();
  c.approval.responsibles = { review: "finance", send: "sameAsReview", disburse: "hr" };
  assert.equal(savePayrollSettings(c, "admin").ok, true);
  const c1 = loadPayrollSettings();
  assert.equal(c1.approval.responsibles.send, "sameAsReview");
  assert.equal(resolveStageResponsible(c1, "send"), "finance");
  c1.approval.responsibles.review = "hr";
  savePayrollSettings(c1, "admin");
  assert.equal(resolveStageResponsible(loadPayrollSettings(), "send"), "hr");
  // مرتبط بمسؤول غير محدد = غير محدد (لا اختراع جهة)
  assert.equal(resolveStageResponsible({ approval: { ...c1.approval, responsibles: { review: "", send: "sameAsReview", disburse: "" } } }, "send"), null);

  // قيم تالفة/قديمة: إعدادات محفوظة قبل هذه الميزة (بلا responsibles) وقيم غير معروفة
  const legacy = defaultPayrollSettings() as any;
  delete legacy.approval.responsibles;
  legacy.approval.requireConfirmation = false;
  mem.set(PAYROLL_SETTINGS_KEY, JSON.stringify(legacy));
  const l = loadPayrollSettings();
  assert.deepEqual(l.approval.responsibles, { review: "", send: "", disburse: "" });
  assert.equal(l.approval.requireConfirmation, false);
  const bad = normalizePayrollSettings({ approval: { responsibles: { review: "sameAsReview", send: "bogus", disburse: "sameAsReview" } } });
  assert.deepEqual(bad.approval.responsibles, { review: "", send: "", disburse: "" });   // sameAsReview لا يصح إلا للإرسال

  // 7) + 8) + 9) admin يعمل بكل المراحل رغم أي اختيارات، والمسير القديم لا يتأثر، ولا دورة صرف موازية
  mem.clear();
  const s1 = defaultPayrollSettings();
  const emp = { employeeId: "e1", zkCode: "1", name: "م", department: "", jobTitle: "", nationalId: "", basis: "monthly", basisLabel: "", baseSalary: 100,
    lines: [], totalEarnings: 100, totalDeductions: 0, net: 100, status: "eligible", issues: [], notConfigured: [], notes: [],
    attendance: {}, days: [] } as any;
  const old = runsStore.approvePayrollRun({ year: 2026, month: 10, employees: [emp], settings: s1, approver: "admin" });
  assert.ok(old.ok);
  const frozenOld = JSON.stringify(runsStore.getApprovedRun(2026, 10));
  // ثم تُضبط المسؤوليات على جهات مختلفة (لا علاقة لـ admin بها)
  const s2 = defaultPayrollSettings();
  s2.approval.responsibles = { review: "finance", send: "hr", disburse: "finance" };
  savePayrollSettings(s2, "admin");
  assert.equal(JSON.stringify(runsStore.getApprovedRun(2026, 10)), frozenOld);
  const cur = loadPayrollSettings();
  const n = runsStore.approvePayrollRun({ year: 2026, month: 11, employees: [emp], settings: cur, approver: "admin" });
  assert.ok(n.ok);
  if (n.ok) {
    assert.ok(runsStore.sendRunToDisbursement({ runId: n.run.id, by: "admin" }).ok);
    assert.equal(runsStore.sendRunToDisbursement({ runId: n.run.id, by: "admin" }).ok, false);   // لا إرسال مكرر
    assert.ok(runsStore.recordRunDisbursement({ runId: n.run.id, by: "admin", paidDate: "2026-12-05", method: "cash" }).ok);
    assert.equal(runsStore.recordRunDisbursement({ runId: n.run.id, by: "admin", paidDate: "2026-12-05", method: "cash" }).ok, false);
  }
  assert.equal(runsStore.listPayrollRuns().length, 2);      // مسيران فقط: لا دورة موازية
  assert.equal(JSON.stringify(runsStore.getApprovedRun(2026, 10)), frozenOld);
}

// ===== إعدادات قديمة تحمل حقل السياسة المستقلة المحذوفة: تُقرأ بأمان وتُسقَط عند الحفظ =====
{
  mem.clear();
  const legacy = JSON.parse(JSON.stringify(defaultPayrollSettings()));
  legacy.general.cycleStartDay = 5;
  legacy.absenceLate.absence.monthly = { enabled: true, method: "workingDays" };
  legacy.absenceLate.absenceDayDeduction = "half";
  mem.set(PAYROLL_SETTINGS_KEY, JSON.stringify(legacy));
  const back = loadPayrollSettings();
  assert.equal("absenceDayDeduction" in back.absenceLate, false);
  assert.equal(back.general.cycleStartDay, 5);
  assert.deepEqual(back.absenceLate.absence.monthly, { enabled: true, method: "workingDays" });
  assert.equal(savePayrollSettings(back, "admin").ok, true);
  assert.equal(JSON.parse(mem.get(PAYROLL_SETTINGS_KEY)!).absenceLate.absenceDayDeduction, undefined);
  assert.deepEqual(loadPayrollSettings().absenceLate.absence.monthly, { enabled: true, method: "workingDays" });
}

// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
const sf = savePayrollSettings(defaultPayrollSettings(), "admin");
assert.equal(sf.ok, false);
assert.equal((sf as any).storage, true);

console.log("payrollSettingsStore: ok");

// بنود كارت الموظف المختارة للراتب: الافتراضي لا شيء، والمعرّفات المجهولة تُهمل
{
  assert.deepEqual(defaultPayrollSettings().allowances.cardLines, {});
  const raw = { allowances: { cardLines: { "line.incentives": { include: true }, "line.nope": { include: true }, "line.bonuses": { include: "x" } } } };
  assert.deepEqual(normalizePayrollSettings(raw).allowances.cardLines, { "line.incentives": { include: true }, "line.bonuses": { include: false } });
  assert.deepEqual(normalizePayrollSettings({}).allowances.cardLines, {});
}

// المرحلة الأولى: إزالة تبويبات الإضافي/البدلات/الاستقطاعات من الشاشة لا تحذف بياناتها المحفوظة،
// فحفظ «عام/الغياب/الاعتماد» يُبقي هذه الأقسام كما كانت (لا تُصفَّر ولا تُعاد لقيم افتراضية).
{
  mem.clear();
  (globalThis as any).localStorage.setItem = (k: string, v: string) => void mem.set(k, v); // الاختبار السابق عطّل التخزين عمداً
  const base = defaultPayrollSettings();
  const custom = {
    ...base,
    overtime: { ...base.overtime, source: "attendance" as const, enabled: true },
    allowances: { ...base.allowances, types: { "حافز أداء": { include: true } }, countedStatuses: ["موافقة"] },
    deductions: { ...base.deductions, types: { "جزاء": { include: true } } },
  };
  { const r = savePayrollSettings(custom as any, "t"); assert.ok(r.ok, JSON.stringify((r as any).errors)); }
  // مستخدم يعدّل قسماً ظاهراً فقط (الدورة العامة) ثم يحفظ
  const loaded = loadPayrollSettings();
  const edited = { ...loaded, general: { ...loaded.general, cycleStartDay: 5 } };
  assert.ok(savePayrollSettings(edited as any, "t").ok);
  const after = loadPayrollSettings();
  assert.equal(after.general.cycleStartDay, 5);
  assert.equal(after.overtime.enabled, true);
  assert.equal(after.overtime.source, "attendance");
  assert.equal(after.allowances.types["حافز أداء"]?.include, true);
  assert.deepEqual(after.allowances.countedStatuses, ["موافقة"]);
  assert.equal(after.deductions.types["جزاء"]?.include, true);
}

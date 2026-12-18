import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const {
  PAYROLL_SETTINGS_KEY, defaultPayrollSettings, loadPayrollSettings, savePayrollSettings,
  normalizePayrollSettings, validatePayrollSettings, parseFactor, isPolicyActive,
} = await import("./payrollSettingsStore.ts");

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

// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
const sf = savePayrollSettings(defaultPayrollSettings(), "admin");
assert.equal(sf.ok, false);
assert.equal((sf as any).storage, true);

console.log("payrollSettingsStore: ok");

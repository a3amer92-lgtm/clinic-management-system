import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings, type PayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import type { HrMovement } from "./movementsStore.ts";
import type { HrLeave } from "./leavesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { approvalBlockers, payBasisOf, summarizePayroll } from "./payrollCalc.ts";
import {
  approvePayrollRun, approvePayrollRunExceptionally, closePayrollRun, getApprovedRun, listPayrollRuns, liveRunStatus, PAYROLL_RUNS_KEY,
  recordRunDisbursement, runStatusLabel, sendRunToDisbursement,
} from "./payrollRunsStore.ts";
import { buildPayrollSheets, payrollXlsxBlob } from "./payrollExport.ts";
import { payslipHtml, registerHtml } from "./payrollPrint.ts";

/* ---------- localStorage بسيط للاختبار ---------- */
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

/* ---------- بيانات اختبار: نوفمبر 2026 (شهر منتهٍ) ---------- */
const NOW = new Date(2026, 11, 18, 10, 0, 0);
const SHIFT_ID = "sh1";
const shift: HrShiftSystem = {
  id: SHIFT_ID, name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })),
};
const emp = (id: string, zk: string): HrEmployee => ({ id, name: `موظف ${id}`, zkCode: zk, createdAt: "", shiftAssignments: [{ shiftId: SHIFT_ID, days: [0, 1, 2, 3, 4, 5, 6] }] });

function punches(empId: string, zk: string, absent: number[] = []): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 30; d++) {
    if (absent.includes(d)) continue;
    for (const t of ["09:00:00", "17:00:00"]) {
      const day = String(d).padStart(2, "0");
      out.push({ key: `${zk}|${d}|${t}`, zkCode: zk, recordTime: `2026-11-${day}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: empId, employeeName: null, note: "", isDemo: false });
    }
  }
  return out;
}

const SYS = { monthly: "sal_m", hourly: "sal_h", shift: "sal_s" };
function card(system: string, extra: Record<string, string> = {}) {
  return { ...emptyCardData(), salarySystemId: system, salaryAmount: "6,000.00", hourlyRate: "25.00", monthlyWorkDays: "30", dailyWorkHours: "8", shiftA: "الصباحي", shiftValueA: "200.00", ...extra };
}
const mv = (p: Partial<HrMovement>): HrMovement => ({
  id: "m1", enteredAt: "2026-11-05T10:00", enteredBy: "u", type: "حوافز", eventDate: "2026-11-05", employeeId: "e1", shift: "صباحية",
  unit: 0, quantity: 1, total: 100, status: "موافقة", notes: "", kind: "addition", ...p,
});

function sources(o: { settings?: PayrollSettings; system?: string; cardExtra?: Record<string, string>; absent?: number[]; movements?: HrMovement[]; leaves?: HrLeave[] } = {}): PayrollSources {
  const e = emp("e1", "101");
  return {
    employees: [e], cards: { e1: card(o.system ?? SYS.monthly, o.cardExtra) },
    salarySystems: [
      { id: SYS.monthly, code: "1", name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" },
      { id: SYS.hourly, code: "2", name: "عدد ساعات", active: true, createdAt: "", updatedAt: "" },
      { id: SYS.shift, code: "3", name: "شيفتات وتأخير", active: true, createdAt: "", updatedAt: "" },
    ],
    shifts: [shift], records: punches("e1", "101", o.absent), movements: o.movements ?? [],
    movementTypes: [{ id: "t1", name: "حوافز", kind: "addition" }, { id: "t2", name: "بدل طبيعة عمل", kind: "addition" }, { id: "t3", name: "إضافي", kind: "addition" },
      { id: "t4", name: "مرتب أساسي", kind: "addition" }, { id: "t5", name: "خصم جزاءات", kind: "deduction" }],
    leaves: o.leaves ?? [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings: o.settings ?? defaultPayrollSettings(),
  };
}
const run = (s: PayrollSources) => buildPayroll(s, 2026, 11, NOW).employees[0];
const withSettings = (f: (s: PayrollSettings) => void): PayrollSettings => { const s = defaultPayrollSettings(); f(s); return s; };

// أساس الراتب من اسم النظام
assert.equal(payBasisOf("عدد ساعات"), "hourly");
assert.equal(payBasisOf("شيفتات وتأخير"), "shift");
assert.equal(payBasisOf("اساسى وتأخير"), "monthly");
assert.equal(payBasisOf(null), null);

// 1) الراتب الشهري بلا أي أحداث: الصافي = الراتب الأساسي والموظف مؤهل
{
  const r = run(sources());
  assert.equal(r.basis, "monthly");
  assert.equal(r.baseSalary, 6000);
  assert.equal(r.net, 6000);
  assert.equal(r.status, "eligible", JSON.stringify(r.issues));
  assert.deepEqual(r.notConfigured, ["التأمينات الاجتماعية", "الضرائب", "السلف"]);
}

// 2) خصم الغياب للشهري: على أيام الشهر (3 أيام × 6000/30) وعلى أيام العمل بالكارت (26)
{
  const s = withSettings((x) => { x.absenceLate.absence.monthly = { enabled: true, method: "calendarDays" }; });
  const r = run(sources({ settings: s, absent: [10, 11, 12] }));
  assert.equal(r.attendance.absentDays, 3);
  assert.equal(r.net, 6000 - 3 * 200);
  assert.equal(r.status, "eligible");
  const s2 = withSettings((x) => { x.absenceLate.absence.monthly = { enabled: true, method: "workingDays" }; });
  const r2 = run(sources({ settings: s2, absent: [10], cardExtra: { monthlyWorkDays: "26" } }));
  assert.equal(r2.net, Math.round((6000 - 6000 / 26) * 100) / 100);
}

// 3) الغياب بلا سياسة معتمدة: لا خصم تلقائي ويحتاج مراجعة
{
  const r = run(sources({ absent: [10] }));
  assert.equal(r.net, 6000);
  assert.equal(r.status, "review");
  assert.ok(r.issues.some((i) => i.category === "absence"));
}

// 4) الراتب بالساعة: الساعات الغائبة × قيمة الساعة
{
  const s = withSettings((x) => { x.absenceLate.absence.hourly = { enabled: true, method: "missedHours" }; });
  const r = run(sources({ settings: s, system: SYS.hourly, absent: [10] }));
  assert.equal(r.basis, "hourly");
  assert.equal(r.net, 6000 - 8 * 25);
}

// 5) الراتب بالشيفت: الشيفتات الغائبة × قيمة الشيفت في الكارت
{
  const s = withSettings((x) => { x.absenceLate.absence.shift = { enabled: true, method: "shiftValue" }; });
  const r = run(sources({ settings: s, system: SYS.shift, absent: [10, 11] }));
  assert.equal(r.basis, "shift");
  assert.equal(r.net, 6000 - 2 * 200);
  // قيمة الشيفت غير مسجلة: لا خصم مخترع، ويحتاج مراجعة
  const r2 = run(sources({ settings: s, system: SYS.shift, absent: [10], cardExtra: { shiftValueA: "" } }));
  assert.equal(r2.net, 6000);
  assert.equal(r2.status, "review");
}

// 6) الإجازة بدون راتب بسياستها المستقلة، ولا تُحتسب غياباً أيضاً
{
  const leave: HrLeave = { id: "l1", requestDate: "", enteredBy: "", employeeId: "e1", leaveType: "إجازة بدون راتب", from: "2026-11-05", to: "2026-11-06", days: 2,
    balanceBefore: 0, balanceAfter: 0, officialHoliday: "", shift: "", reason: "", status: "موافقة", decidedBy: "", comment: "" };
  const s = withSettings((x) => { x.absenceLate.unpaidLeave.monthly = { enabled: true, method: "calendarDays" }; });
  const r = run(sources({ settings: s, absent: [5, 6], leaves: [leave] }));
  assert.equal(r.attendance.absentDays, 0);
  assert.equal(r.attendance.unpaidLeaveDays, 2);
  assert.equal(r.net, 6000 - 2 * 200); // خصم واحد فقط
  // سياسة الإجازة غير معتمدة → مراجعة بلا خصم
  const r2 = run(sources({ absent: [5, 6], leaves: [leave] }));
  assert.equal(r2.net, 6000);
  assert.equal(r2.status, "review");
  // إجازة مدفوعة: لا خصم ولا غياب
  const paid = run(sources({ absent: [5, 6], leaves: [{ ...leave, leaveType: "إجازة سنوية" }] }));
  assert.equal(paid.net, 6000);
  assert.equal(paid.status, "eligible", JSON.stringify(paid.issues));
}

// 7) الإضافي من الحركات المعتمدة بمعامل ثابت، ومنع ازدواجه مع مصدر الحضور
{
  const s = withSettings((x) => { x.overtime = { ...x.overtime, enabled: true, source: "movements", normal: { factorSource: "fixed", fixedFactor: "1.5" } }; });
  const r = run(sources({ settings: s, movements: [mv({ id: "o1", type: "إضافي", total: 100 })] }));
  assert.equal(r.net, 6000 + 150);
  const sAtt = withSettings((x) => { x.overtime = { ...x.overtime, enabled: true, source: "attendance", normal: { factorSource: "fixed", fixedFactor: "1.5" } }; });
  const r2 = run(sources({ settings: sAtt, movements: [mv({ id: "o1", type: "إضافي", total: 100 })] }));
  assert.equal(r2.net, 6000);
  assert.ok(r2.notes.some((n) => n.includes("الحضور")));
}

// 8) منع تكرار الحركات + استبعاد غير المعتمدة + عدم احتساب «مرتب أساسي» + نوع غير مُدرج لا يُحتسب بصمت
{
  const s = withSettings((x) => {
    x.allowances.types = { "بدل طبيعة عمل": { include: true } };
    x.deductions.types = { "خصم جزاءات": { include: true } };
  });
  const r = run(sources({ settings: s, movements: [
    mv({ id: "a1", type: "بدل طبيعة عمل", total: 300 }),
    mv({ id: "a1", type: "بدل طبيعة عمل", total: 300 }),                 // مكرر بنفس المعرف
    mv({ id: "a2", type: "بدل طبيعة عمل", total: 999, status: "رفض" }),   // مرفوض
    mv({ id: "a3", type: "بدل طبيعة عمل", total: 999, status: "طلب" }),   // غير معتمد
    mv({ id: "a4", type: "مرتب أساسي", total: 5000 }),                   // لا يتكرر الأساسي
    mv({ id: "d1", type: "خصم جزاءات", kind: "deduction", total: 50 }),
    mv({ id: "a5", type: "بدل طبيعة عمل", total: 700, eventDate: "2026-10-30" }), // خارج الشهر
  ] }));
  assert.equal(r.totalEarnings, 6300);
  assert.equal(r.totalDeductions, 50);
  assert.equal(r.net, 6250); // 6000 + 300 − 50
  assert.equal(r.status, "eligible", JSON.stringify(r.issues));
  assert.ok(r.notes.some((n) => n.includes("مرتب أساسي")));
  // نوع غير مُدرج في الإعدادات → لا يُحتسب ويحتاج مراجعة
  const r2 = run(sources({ movements: [mv({ id: "z", type: "بدل طبيعة عمل", total: 300 })] }));
  assert.equal(r2.net, 6000);
  assert.equal(r2.status, "review");
}

// 9) الحوافز والمكافآت من الحركات المعتمدة فقط (بنود الكارت القديمة لا تدخل)، وتحتاج إدراج النوع في الإعدادات
{
  const oldLine = { id: "line.incentives", reason: "حوافز", amount: "400.00", checked: true };
  const c = { lines: [...emptyCardData().lines.filter((l) => l.id !== "line.incentives"), oldLine] };
  const s = withSettings((x) => { x.allowances.types = { "حوافز": { include: true } }; });
  const r = run({ ...sources({ settings: s, movements: [mv({ id: "h1", type: "حوافز", total: 100 }), mv({ id: "h2", type: "حوافز", total: 50, status: "طلب" })] }), cards: { e1: { ...card(SYS.monthly), ...c } } });
  assert.equal(r.net, 6100);
  assert.equal(r.status, "eligible", JSON.stringify(r.issues));
  const r2 = run(sources({ movements: [mv({ id: "h1", type: "حوافز", total: 100 })] }));
  assert.equal(r2.net, 6000);
  assert.equal(r2.status, "review");
}

// 9ب) بنود «بنود إضافية للراتب» تدخل فقط لو اختارها المستخدم في الإعدادات وكانت مفعّلة في الكارت ومبلغها موجب
{
  const lines = emptyCardData().lines.map((l) =>
    l.id === "line.incentives" ? { ...l, amount: "1,400.50" }
    : l.id === "line.bonuses" ? { ...l, amount: "200.00", checked: false }
    : l.id === "line.overtime" ? { ...l, amount: "75.00" }
    : l);
  const cards = { e1: { ...card(SYS.monthly), lines } };
  const pick = (ids: string[]) => withSettings((x) => { x.allowances.cardLines = Object.fromEntries(ids.map((id) => [id, { include: true }])); });
  // لا اختيار → لا يدخل شيء
  assert.equal(run({ ...sources(), cards }).net, 6000);
  // مختار + مفعّل → يدخل بمبلغه؛ مختار لكنه غير مفعّل في الكارت → لا يدخل؛ غير مختار → لا يدخل
  const r = run({ ...sources({ settings: pick(["line.incentives", "line.bonuses"]) }), cards });
  assert.equal(r.net, 7400.5);
  assert.equal(r.status, "eligible", JSON.stringify(r.issues));
  assert.ok(r.lines.some((l) => l.label === "حوافز" && l.amount === 1400.5 && l.group === "earning"));
  assert.ok(!r.lines.some((l) => l.label === "مكافأت" || l.label === "اوفرتايم"));
}

// 10) بيانات ناقصة: بلا نظام مرتب أو بلا راتب = غير مؤهل وصافيه غير متاح (ليس صفراً)
{
  const r = run(sources({ system: "" }));
  assert.equal(r.status, "ineligible");
  assert.equal(r.net, null);
  const r2 = run(sources({ cardExtra: { salaryAmount: "0.00" } }));
  assert.equal(r2.status, "ineligible");
  assert.equal(r2.baseSalary, null);
  assert.equal(summarizePayroll([r, r2]).calculated, 0);
}

// 11) لا بيانات بصمة = لا غياب مُخترع، لكن يحتاج مراجعة
{
  const s = sources({ settings: withSettings((x) => { x.absenceLate.absence.monthly = { enabled: true, method: "calendarDays" }; }) });
  s.records = [];
  const r = run(s);
  assert.equal(r.attendance.absentDays, 0);
  assert.equal(r.net, 6000);
  assert.equal(r.status, "review");
}

// 12) Snapshot المسير المعتمد: ثابت بعد تعديل البيانات، ولا اعتماد مكرر، ولا اعتماد بنتائج غير مكتملة
{
  mem.clear();
  const s = sources();
  const res = buildPayroll(s, 2026, 11, NOW);
  assert.deepEqual(approvalBlockers(res.employees), []);
  const ok = approvePayrollRun({ year: 2026, month: 11, employees: res.employees, settings: res.settings, approver: "مدير", now: NOW });
  assert.ok(ok.ok);
  const frozenNet = res.employees[0].net;
  // تعديل كارت الموظف وحركة لاحقاً، ثم إعادة الاحتساب: المسير الجديد يتغير والمعتمد لا
  s.cards.e1 = card(SYS.monthly, { salaryAmount: "9,000.00" });
  const changed = buildPayroll(s, 2026, 11, NOW).employees[0];
  assert.equal(changed.net, 9000);
  res.employees[0].net = 1; // حتى تعديل كائن الشاشة لا يمس المحفوظ
  const stored = getApprovedRun(2026, 11)!;
  assert.equal(stored.employees[0].net, frozenNet);
  assert.equal(stored.employees[0].net, 6000);
  assert.equal(stored.approvedBy, "مدير");
  assert.equal(stored.totals.net, 6000);
  assert.equal(listPayrollRuns().length, 1);
  assert.ok(mem.has(PAYROLL_RUNS_KEY));
  // لا اعتماد ثانٍ لنفس الشهر
  const dup = approvePayrollRun({ year: 2026, month: 11, employees: changed ? [changed] : [], settings: res.settings, approver: "x" });
  assert.equal(dup.ok, false);
  assert.equal(listPayrollRuns().length, 1);
  assert.equal(getApprovedRun(2026, 11)!.employees[0].net, 6000);
  // نتائج غير مكتملة لا تُعتمد
  const bad = buildPayroll(sources({ system: "" }), 2026, 10, NOW);
  const refused = approvePayrollRun({ year: 2026, month: 10, employees: bad.employees, settings: bad.settings, approver: "x" });
  assert.equal(refused.ok, false);
  assert.equal(getApprovedRun(2026, 10), null);
}

// 13) التصدير والطباعة: XLSX حقيقي (ملف zip) والقيم غير المتاحة نص لا صفر
{
  const res = buildPayroll(sources({ cardExtra: { salaryAmount: "0.00" } }), 2026, 11, NOW);
  const meta = { year: 2026, month: 11, settings: res.settings, approved: false };
  const sheets = buildPayrollSheets(res.employees, meta);
  assert.equal(sheets.length, 2);
  assert.equal((sheets[0].data[3][8] as { value: string }).value, "غير متاح");
  const blob = await payrollXlsxBlob(res.employees, meta);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  assert.ok(bytes.length > 1000);
  const html = payslipHtml(res.employees[0], meta);
  assert.ok(html.includes("غير متاح") && html.includes("غير مُعدّة") === false);
  assert.ok(registerHtml(res.employees, meta).includes("غير مُعدّة"));
}

/* ====================== الاعتماد الاستثنائي والصرف ====================== */
{
  const withId = (e: ReturnType<typeof run>, id: string): typeof e => ({ ...JSON.parse(JSON.stringify(e)), employeeId: id, name: `موظف ${id}`, zkCode: id });
  const okEmp = () => withId(run(sources()), "a");                                   // مؤهل: 6000
  const noPunchSources = () => { const x = sources(); x.records = []; return x; };
  const reviewEmp = () => withId(run(noPunchSources()), "b");                        // بصمة ناقصة: يحتاج مراجعة، صافيه محسوب 6000
  const noSalaryEmp = () => withId(run(sources({ cardExtra: { salaryAmount: "0.00" } })), "c");  // بلا راتب أساسي: غير مؤهل، صافيه null
  const mixed = () => [okEmp(), reviewEmp(), noSalaryEmp()];
  const settings = defaultPayrollSettings();
  const base = { year: 2026, month: 9, settings, now: NOW };

  // 1) مسير مكتمل: اعتماد عادي، ويُسجَّل نوعه وسجله
  mem.clear();
  {
    const r = approvePayrollRun({ ...base, month: 1, employees: [okEmp()], approver: "admin" });
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.run.approvalType, "regular");
      assert.equal(r.run.status, "approved");
      assert.equal(r.run.approval.by, "admin");
      assert.equal(runStatusLabel(r.run), "معتمد");
      assert.equal(r.run.approval.overridden.length, 0);
    }
    // الاعتماد الاستثنائي غير مطلوب/مرفوض لمسير مكتمل
    const exc = approvePayrollRunExceptionally({ ...base, month: 2, employees: [okEmp()], approver: "admin", reason: "x", acknowledged: true });
    assert.equal(exc.ok, false);
  }

  // 2) بصمة ناقصة: يُحتسب تجريبياً (صافٍ محسوب ومجاميع) دون أن يُحفظ أي اعتماد
  mem.clear();
  {
    const e = reviewEmp();
    assert.equal(e.status, "review");
    assert.equal(e.net, 6000);
    assert.equal(summarizePayroll([e]).net, 6000);
    assert.equal(liveRunStatus([e]), "needsReview");
    assert.equal(liveRunStatus([okEmp()]), "ready");
    assert.equal(liveRunStatus([]), "draft");
    assert.equal(listPayrollRuns().length, 0);
  }

  // 3) الاعتماد العادي مرفوض مع نواقص
  mem.clear();
  {
    const r = approvePayrollRun({ ...base, employees: mixed(), approver: "admin" });
    assert.equal(r.ok, false);
    assert.equal(listPayrollRuns().length, 0);
  }

  // 5) بلا سبب (أو سبب فراغات) = رفض، 6) بلا إقرار = رفض
  mem.clear();
  {
    const manual = { c: { amount: 5000, source: "عقد العمل", reason: "لم يُربط نظام الراتب" } };
    const noReason = approvePayrollRunExceptionally({ ...base, employees: mixed(), approver: "admin", reason: "   ", acknowledged: true, manualSalaries: manual });
    assert.equal(noReason.ok, false);
    if (!noReason.ok) assert.ok(noReason.error.includes("سبب الاعتماد الاستثنائي"));
    const noAck = approvePayrollRunExceptionally({ ...base, employees: mixed(), approver: "admin", reason: "فترة تجريبية", acknowledged: false, manualSalaries: manual });
    assert.equal(noAck.ok, false);
    if (!noAck.ok) assert.ok(noAck.error.includes("تأكيد مراجعة النتائج"));
    const noUser = approvePayrollRunExceptionally({ ...base, employees: mixed(), approver: " ", reason: "ت", acknowledged: true, manualSalaries: manual });
    assert.equal(noUser.ok, false);
    assert.equal(listPayrollRuns().length, 0);
  }

  // 7) بلا راتب أساسي/نظام راتب: لا يُعتمد مبلغ مجهول ولا صفر تلقائي
  mem.clear();
  {
    const c = noSalaryEmp();
    assert.equal(c.net, null);
    assert.equal(c.status, "ineligible");
    const args = { ...base, employees: mixed(), approver: "admin", reason: "تجربة تشغيل", acknowledged: true };
    assert.equal(approvePayrollRunExceptionally(args).ok, false);                                                   // بلا مبلغ
    assert.equal(approvePayrollRunExceptionally({ ...args, manualSalaries: { c: { amount: 0, source: "م", reason: "س" } } }).ok, false);        // صفر
    assert.equal(approvePayrollRunExceptionally({ ...args, manualSalaries: { c: { amount: "abc", source: "م", reason: "س" } } }).ok, false);   // غير رقمي
    assert.equal(approvePayrollRunExceptionally({ ...args, manualSalaries: { c: { amount: 5000, source: "", reason: "س" } } }).ok, false);     // بلا مصدر
    assert.equal(approvePayrollRunExceptionally({ ...args, manualSalaries: { c: { amount: 5000, source: "م", reason: " " } } }).ok, false);    // بلا سبب
    assert.equal(approvePayrollRunExceptionally({ ...args, manualSalaries: { c: { amount: 5000, source: "م", reason: "س" }, a: { amount: 1, source: "م", reason: "س" } } }).ok, false); // مبلغ يدوي لمحسوب
    assert.equal(listPayrollRuns().length, 0);
  }

  // 4) + 8) + 11) اعتماد استثنائي ناجح مع Snapshot وسبب وملاحظات ومبلغ يدوي موثّق، دون المساس بحسابات غيره
  mem.clear();
  const input = mixed();
  const before = JSON.stringify(input);
  const manual = { c: { amount: "5,000.50", source: "عقد العمل رقم 17", reason: "نظام الراتب غير مربوط بالكارت" } };
  const ex = approvePayrollRunExceptionally({ ...base, employees: input, approver: "admin", reason: "إغلاق دورة الشهر قبل استكمال البصمات", acknowledged: true, manualSalaries: manual });
  assert.ok(ex.ok, ex.ok ? "" : ex.error);
  assert.equal(JSON.stringify(input), before);                       // المدخلات لم تُمس
  const saved = getApprovedRun(2026, 9)!;
  assert.equal(saved.approvalType, "exceptional");
  assert.equal(runStatusLabel(saved), "معتمد");
  assert.equal(saved.approvalType, "exceptional");
  assert.equal(saved.approval.reason, "إغلاق دورة الشهر قبل استكمال البصمات");
  assert.equal(saved.approval.acknowledged, true);
  assert.equal(saved.approval.by, "admin");
  assert.equal(saved.approvedBy, "admin");
  assert.equal(saved.approval.at, NOW.toISOString());
  assert.deepEqual(saved.approval.overridden.map((x) => x.employeeId), ["b", "c"]);
  assert.ok(saved.approval.overridden[0].issues.length > 0);          // ملاحظات الموظف وقت الاعتماد محفوظة
  assert.equal(saved.employees.find((x) => x.employeeId === "a")!.net, 6000);  // لم يتأثر غير المعنيين
  assert.equal(saved.employees.find((x) => x.employeeId === "b")!.net, 6000);  // المحسوب يُعتمد كما هو
  const c = saved.employees.find((x) => x.employeeId === "c")!;
  assert.equal(c.net, 5000.5);
  assert.equal(c.baseSalary, null);                                   // لم يُخترع راتب أساسي
  assert.equal(c.status, "ineligible");                               // حالته الأصلية موثّقة
  assert.deepEqual([c.manual?.source, c.manual?.enteredBy], ["عقد العمل رقم 17", "admin"]);
  assert.equal(saved.totals.net, 6000 + 6000 + 5000.5);
  assert.equal(saved.approval.manualCount, 1);
  assert.equal(saved.approval.manualTotal, 5000.5);
  assert.equal(saved.totals.ineligible, 1);

  // 9) لا اعتماد ثانٍ ولا تعديل للمعتمد؛ تغيّر البيانات لا يمس اللقطة
  assert.equal(approvePayrollRunExceptionally({ ...base, employees: mixed(), approver: "admin", reason: "مرة أخرى", acknowledged: true, manualSalaries: manual }).ok, false);
  assert.equal(approvePayrollRun({ ...base, employees: [okEmp()], approver: "admin" }).ok, false);
  const frozen = JSON.stringify({ e: saved.employees, t: saved.totals, a: saved.approval, s: saved.settings });

  // 10) إرسال للصرف: لا قبل الاعتماد، ويلزم تأكيد التنبيه الاستثنائي، ويُسجَّل المرسِل والوقت
  assert.equal(sendRunToDisbursement({ runId: "nope", by: "admin" }).ok, false);
  assert.equal(recordRunDisbursement({ runId: saved.id, by: "admin", paidDate: "2026-10-01", method: "bank" }).ok, false);    // الصرف قبل الإرسال مرفوض
  assert.equal(sendRunToDisbursement({ runId: saved.id, by: "admin" }).ok, false);                                           // بلا تأكيد التنبيه
  assert.equal(sendRunToDisbursement({ runId: saved.id, by: " ", exceptionalAcknowledged: true }).ok, false);
  const SENT = new Date(2026, 11, 19, 9, 30, 0);
  const sent = sendRunToDisbursement({ runId: saved.id, by: "admin", exceptionalAcknowledged: true, now: SENT });
  assert.ok(sent.ok);
  assert.equal(sendRunToDisbursement({ runId: saved.id, by: "admin", exceptionalAcknowledged: true }).ok, false);          // لا إرسال مزدوج
  {
    const r = getApprovedRun(2026, 9)!;
    assert.equal(r.status, "pending_disbursement");
    assert.equal(runStatusLabel(r), "بانتظار الصرف");
    assert.equal(r.sentToDisbursement?.by, "admin");
    assert.equal(r.sentToDisbursement?.at, SENT.toISOString());
    assert.equal(r.disbursement, null);                                // الإرسال ليس صرفاً فعلياً
    assert.equal(r.approvalType, "exceptional");
  }

  // 12) تسجيل الصرف الفعلي ثم الإغلاق مع بقاء تواريخ الاعتماد والإرسال والصرف وسبب الاستثنائي
  assert.equal(recordRunDisbursement({ runId: saved.id, by: "admin", paidDate: "31-12-2026", method: "bank" }).ok, false);  // تاريخ غير صالح
  const PAID = new Date(2026, 11, 20, 11, 0, 0);
  assert.ok(recordRunDisbursement({ runId: saved.id, by: "admin", paidDate: "2026-12-20", method: "bank", reference: "TRX-1", note: "دفعة واحدة", now: PAID }).ok);
  assert.equal(closePayrollRun({ runId: "nope", by: "admin" }).ok, false);
  assert.ok(closePayrollRun({ runId: saved.id, by: "admin", now: new Date(2026, 11, 21) }).ok);
  assert.equal(closePayrollRun({ runId: saved.id, by: "admin" }).ok, false);

  // 13) «تحديث الصفحة»: كل الحالة في التخزين فقط، فالقراءة من جديد تعيد كل شيء كما هو
  {
    const r = listPayrollRuns().find((x) => x.id === saved.id)!;
    assert.equal(r.status, "closed");
    assert.equal(runStatusLabel(r), "مغلق");
    assert.equal(r.approvalType, "exceptional");
    assert.equal(r.approval.reason, "إغلاق دورة الشهر قبل استكمال البصمات");   // 11) السبب يظهر في تفاصيل المسير
    assert.equal(r.approval.at, NOW.toISOString());
    assert.equal(r.sentToDisbursement?.at, SENT.toISOString());
    assert.deepEqual([r.disbursement?.paidDate, r.disbursement?.reference, r.disbursement?.at], ["2026-12-20", "TRX-1", PAID.toISOString()]);
    assert.deepEqual(r.history.map((h) => h.action), ["approved", "sent_to_disbursement", "disbursement_recorded", "closed"]);
    assert.ok(r.history[0].detail?.includes("اعتماد استثنائي"));
    // المبالغ واللقطة وسجل الاعتماد لم تتغير عبر كل المراحل
    assert.equal(JSON.stringify({ e: r.employees, t: r.totals, a: r.approval, s: r.settings }), frozen);
  }
}

// توافق: مسير محفوظ بالشكل القديم (v1) يُقرأ كاعتماد عادي ويتقدم بمراحله دون فقد بياناته
{
  mem.clear();
  const okRun = buildPayroll(sources(), 2026, 11, NOW);
  const legacy = approvePayrollRun({ year: 2026, month: 11, employees: okRun.employees, settings: okRun.settings, approver: "مدير", now: NOW });
  assert.ok(legacy.ok);
  const raw = JSON.parse(mem.get(PAYROLL_RUNS_KEY)!) as Record<string, unknown>[];
  for (const k of ["approvalType", "approval", "sentToDisbursement", "disbursement", "closedAt", "closedBy", "history"]) delete raw[0][k];
  raw[0].version = 1; raw[0].status = "approved";
  mem.set(PAYROLL_RUNS_KEY, JSON.stringify(raw));
  const old = getApprovedRun(2026, 11)!;
  assert.equal(old.approvalType, "regular");
  assert.equal(old.approval.by, "مدير");
  assert.equal(old.totals.net, 6000);
  assert.ok(sendRunToDisbursement({ runId: old.id, by: "admin" }).ok);   // العادي لا يطلب تأكيد الاستثنائي
  assert.equal(getApprovedRun(2026, 11)!.status, "pending_disbursement");
  assert.equal(getApprovedRun(2026, 11)!.employees[0].net, 6000);
}

/* ====================== خصم الغياب يعتمد على السياسات الثلاث فقط ====================== */
{
  const pol = (extra?: (x: PayrollSettings) => void) => withSettings((x) => {
    x.absenceLate.absence.monthly = { enabled: true, method: "calendarDays" };
    extra?.(x);
  });
  const abs = [10, 11, 12];   // 3 أيام غياب × قيمة اليوم 200
  const r = run(sources({ settings: pol(), absent: abs }));
  assert.equal(r.attendance.absentDays, 3);
  assert.equal(r.net, 6000 - 600);
  assert.equal(r.totalDeductions, 600);
  assert.equal(r.lines.filter((l) => l.category === "absence").length, 1);
  // إعدادات قديمة تحمل الحقل المحذوف لا تؤثر على الاحتساب (يوم كامل دائماً)
  const legacy = run(sources({ settings: pol((x) => { (x.absenceLate as Record<string, unknown>).absenceDayDeduction = "half"; }), absent: abs }));
  assert.equal(legacy.net, 6000 - 600);
  // الإجازة بدون راتب لها سياستها المستقلة
  const paidLeave: HrLeave = { id: "l9", requestDate: "", enteredBy: "", employeeId: "e1", leaveType: "إجازة سنوية", from: "2026-11-05", to: "2026-11-06", days: 2,
    balanceBefore: 0, balanceAfter: 0, officialHoliday: "", shift: "", reason: "", status: "موافقة", decidedBy: "", comment: "" };
  const withLeave = run(sources({ settings: pol(), absent: [5, 6, 10], leaves: [paidLeave] }));
  assert.equal(withLeave.attendance.absentDays, 1);
  assert.equal(withLeave.net, 6000 - 200);
  const unpaid: HrLeave = { ...paidLeave, id: "l8", leaveType: "إجازة بدون راتب" };
  const both = run(sources({ settings: pol((x) => { x.absenceLate.unpaidLeave.monthly = { enabled: true, method: "calendarDays" }; }), absent: [5, 6, 10], leaves: [unpaid] }));
  assert.equal(both.net, 6000 - 2 * 200 - 200);
  // سياسة الغياب غير مفعّلة: لا خصم ويحتاج مراجعة
  const off = run(sources({ settings: withSettings(() => {}), absent: abs }));
  assert.equal(off.net, 6000);
  assert.equal(off.status, "review");
}

console.log("payrollCalc: ok");

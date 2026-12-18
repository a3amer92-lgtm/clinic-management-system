import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings, type PayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import type { HrMovement } from "./movementsStore.ts";
import type { HrLeave } from "./leavesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { approvalBlockers, payBasisOf, summarizePayroll } from "./payrollCalc.ts";
import { approvePayrollRun, getApprovedRun, listPayrollRuns, PAYROLL_RUNS_KEY } from "./payrollRunsStore.ts";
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

console.log("payrollCalc: ok");

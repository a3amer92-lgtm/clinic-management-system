import assert from "node:assert/strict";
import type { HrEmployee, HrShiftDay, HrShiftSystem } from "../types/index.ts";
import { employeeSchedule, migrateEmployee, validateAssignments } from "./employeeSchedule.ts";
import { buildMonthDetails, computeCoverage } from "./attendanceDetails.ts";
import { effectivePunch } from "./punchDirection.ts";
import { buildMovementReport } from "../../reports/services/attendanceMovements.ts";

const day = (d: number, name: string, i: string, o: string, next = false): HrShiftDay =>
  ({ day: d, shiftName: name, checkIn: i, checkOut: o, checkOutNextDay: next, autoOvertime: false, overtimeFactor: 1 });
// 0=السبت 1=الأحد 2=الاثنين 3=الثلاثاء 4=الأربعاء 5=الخميس 6=الجمعة
const all = (name: string, i: string, o: string, next = false) => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, name, i, o, next));
const mk = (id: string, name: string, days: HrShiftDay[]): HrShiftSystem =>
  ({ id, name, approved: true, autoDirection: false, days });

const morning = mk("m", "نظام صباحي", all("الصباحية", "08:00", "16:00"));
const evening = mk("e", "نظام مسائي", all("المسائية", "16:00", "23:00"));
const night = mk("n", "نظام ليلي", all("السهر", "22:00", "06:00", true));
const lateMorning = mk("lm", "صباحي متأخر", all("الصباحية 2", "10:00", "18:00"));
const systems = [morning, evening, night, lateMorning];

// ── 1) التحقق ──────────────────────────────────────────────
assert.equal(validateAssignments([{ shiftId: "m", days: [0, 1, 2] }, { shiftId: "e", days: [3, 4] }], systems), null, "أيام مختلفة مسموحة");
assert.equal(validateAssignments([{ shiftId: "m", days: [0, 1] }, { shiftId: "e", days: [0, 1] }], systems), null, "نفس اليوم بدون تداخل مسموح (16:00 نهاية/بداية)");
assert.match(validateAssignments([{ shiftId: "m", days: [0] }, { shiftId: "lm", days: [0] }], systems) ?? "", /تعارض/, "نفس اليوم بتداخل ممنوع");
assert.equal(validateAssignments([{ shiftId: "m", days: [0] }, { shiftId: "lm", days: [1] }], systems), null, "نفس التوقيت في يومين مختلفين مسموح");
assert.match(validateAssignments([{ shiftId: "m", days: [0] }, { shiftId: "m", days: [1] }], systems) ?? "", /أكثر من مرة/, "منع تكرار الشيفت");
assert.match(validateAssignments([{ shiftId: "m", days: [] }], systems) ?? "", /يوم عمل واحداً/);
// ليلي يمتد لليوم التالي: السبت 22:00→الأحد 06:00 يتعارض مع صباحي الأحد 08:00? لا (انتهى 06:00)
assert.equal(validateAssignments([{ shiftId: "n", days: [0] }, { shiftId: "m", days: [1] }], systems), null);
// لكن يتعارض مع مسائي السبت 16:00-23:00 (22:00-23:00 متداخلة)
assert.match(validateAssignments([{ shiftId: "n", days: [0] }, { shiftId: "e", days: [0] }], systems) ?? "", /تعارض/);
// ليلي الجمعة يمتد إلى السبت 06:00 — لا يتعارض مع صباحي السبت 08:00، ويتعارض مع صباحي «بداية 04:00»
const early = mk("early", "مبكر", all("مبكرة", "04:00", "12:00"));
assert.match(validateAssignments([{ shiftId: "n", days: [6] }, { shiftId: "early", days: [0] }], [...systems, early]) ?? "", /تعارض/, "التفاف نهاية الأسبوع");
assert.equal(validateAssignments([{ shiftId: "n", days: [6] }, { shiftId: "m", days: [0] }], systems), null);

// ── 2) الترحيل ─────────────────────────────────────────────
const legacy: HrEmployee = { id: "x", name: "قديم", zkCode: "5", shiftId: "m", createdAt: "2026-01-01" };
const mig = migrateEmployee(legacy, systems);
assert.deepEqual(mig.shiftAssignments, [{ shiftId: "m", days: [0, 1, 2, 3, 4, 5, 6] }]);
assert.equal(mig.shiftId, undefined);
assert.equal(migrateEmployee(mig, systems), mig, "الترحيل لا يتكرر");
assert.equal(migrateEmployee({ ...legacy, shiftId: "gone" }, systems).shiftId, "gone", "لا نفقد shiftId لنظام غير موجود");
// موظف لم يُرحَّل بعد يعمل بنفس سلوكه السابق
assert.equal(employeeSchedule(legacy, systems).length, 7);

// ── 3) السيناريو المطلوب: صباحي سبت-اثنين + مسائي ثلاثاء-أربعاء ──
const emp: HrEmployee = {
  id: "e1", name: "أحمد", zkCode: "9", createdAt: "2026-01-01",
  shiftAssignments: [{ shiftId: "m", days: [0, 1, 2] }, { shiftId: "e", days: [3, 4] }],
};
const schedule = employeeSchedule(emp, systems);
assert.equal(schedule.length, 5);

// نوفمبر 2026: الأحد 1 نوفمبر. السبت 7، الأحد 8، الثلاثاء 3، الأربعاء 4، الخميس 5.
const punches = [
  "2026-11-07T08:20:00", "2026-11-07T16:05:00",  // سبت صباحي: تأخر 20 د
  "2026-11-03T16:00:00", "2026-11-03T23:10:00",  // ثلاثاء مسائي: في الموعد، أوفر 10 د
  "2026-11-04T16:30:00", "2026-11-04T22:40:00",  // أربعاء مسائي: تأخر 30، خروج مبكر 20
  "2026-11-09T08:00:00", "2026-11-09T16:00:00",  // اثنين صباحي (يوسّع نطاق البيانات ليشمل الأحد 8)
];
const res = buildMonthDetails({
  year: 2026, month: 11, schedule, punchTimes: punches,
  coverage: computeCoverage(punches), now: "2026-11-30T12:00:00",
});
const d = (n: number) => res.days[n - 1];
assert.equal(d(7).shifts.length, 1);
assert.equal(d(7).shifts[0].name, "الصباحية");
assert.equal(d(7).shifts[0].lateMinutes, 20);
assert.equal(d(7).shifts[0].overtimeMinutes, 5);
assert.equal(d(3).shifts[0].name, "المسائية");
assert.equal(d(3).shifts[0].lateMinutes, 0);
assert.equal(d(3).shifts[0].overtimeMinutes, 10);
assert.equal(d(4).shifts[0].name, "المسائية");
assert.equal(d(4).shifts[0].lateMinutes, 30);
assert.equal(d(4).shifts[0].earlyMinutes, 20);
assert.equal(d(5).status, "rest", "الخميس ليس يوم عمل");
assert.equal(d(6).status, "rest", "الجمعة ليس يوم عمل");
assert.equal(d(8).status, "absent", "الأحد صباحي بلا بصمة داخل نطاق البيانات = غياب");
assert.equal(d(9).status, "present");
assert.equal(d(8).shifts[0].name, "الصباحية");
assert.equal(d(10).shifts[0].name, "المسائية", "الثلاثاء 10 نوفمبر مسائي");
assert.equal(d(9).shifts[0].name, "الصباحية", "الاثنين صباحي");

// الحضور/الانصراف المفسَّر من الشيفت الصحيح لكل يوم
const shiftsMap = new Map(systems.map((s) => [s.id, s]));
assert.equal(effectivePunch("2026-11-07T08:05:00", "unknown", emp, shiftsMap).punch, "in");
assert.equal(effectivePunch("2026-11-03T23:05:00", "unknown", emp, shiftsMap).punch, "out");
assert.equal(effectivePunch("2026-11-03T08:00:00", "unknown", emp, shiftsMap).fromShift, false, "الثلاثاء 08:00 بعيد عن مسائي (6س+)");

// تقرير الحركات: اسم الشيفت الصحيح
const rec = (k: string, t: string) => ({ key: k, zkCode: "9", recordTime: t, readAt: t, punch: "unknown" as const, deviceLabel: "d", employeeId: "e1", employeeName: "أحمد", note: "", isDemo: false });
const rep = buildMovementReport(
  [rec("1", "2026-11-07T08:10:00"), rec("2", "2026-11-03T16:00:00")], [emp], systems,
  { fromDate: "2026-11-01", fromTime: "00:00", toDate: "2026-11-30", toTime: "23:59", classification: "", employeeId: "", includeDoctors: true, movement: "all" },
);
const byKey = Object.fromEntries(rep.rows.map((r) => [r.key, r]));
assert.equal(byKey["1"].shiftName, "الصباحية");
assert.equal(byKey["2"].shiftName, "المسائية");
assert.equal(byKey["1"].punch, "in");

// ── 4) شيفتان في نفس اليوم (صباحي + مسائي) ──
const split: HrEmployee = { ...emp, shiftAssignments: [{ shiftId: "m", days: [0] }, { shiftId: "e", days: [0] }] };
const sp = ["2026-11-07T08:00:00", "2026-11-07T16:00:00", "2026-11-07T22:50:00"];
const r2 = buildMonthDetails({ year: 2026, month: 11, schedule: employeeSchedule(split, systems), punchTimes: sp, coverage: computeCoverage(sp), now: "2026-11-30T12:00:00" });
assert.equal(r2.days[6].shifts.length, 2);
assert.deepEqual(r2.days[6].shifts.map((s) => s.name), ["الصباحية", "المسائية"]);
assert.equal(r2.days[6].shifts[1].actualOut?.slice(11, 16), "22:50");

// ── 5) شيفت ليلي يعبر منتصف الليل ──
const nightEmp: HrEmployee = { ...emp, shiftAssignments: [{ shiftId: "n", days: [0] }] };
const np = ["2026-11-07T21:55:00", "2026-11-08T06:10:00"];
const r3 = buildMonthDetails({ year: 2026, month: 11, schedule: employeeSchedule(nightEmp, systems), punchTimes: np, coverage: computeCoverage(np), now: "2026-11-30T12:00:00" });
assert.equal(r3.days[6].shifts[0].actualIn?.slice(0, 16), "2026-11-07T21:55");
assert.equal(r3.days[6].shifts[0].actualOut?.slice(0, 16), "2026-11-08T06:10");
assert.equal(r3.days[6].shifts[0].workedMinutes, 8 * 60 + 15);
assert.equal(r3.days[6].shifts[0].overtimeMinutes, 10);

console.log("employeeSchedule tests: OK");

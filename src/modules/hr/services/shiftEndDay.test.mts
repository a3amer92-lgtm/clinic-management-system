import assert from "node:assert/strict";
import type { HrEmployee, HrShiftDay, HrShiftSystem } from "../types/index.ts";
import { endsNextDay, shiftDurationMinutes, shiftTimeError, normalizeShiftDay } from "./shiftTime.ts";
import { dayInterval, employeeSchedule, validateAssignments } from "./employeeSchedule.ts";
import { scheduleStatus, shiftHoursLabel } from "./shiftDistribution.ts";
import { buildMonthDetails, computeCoverage } from "./attendanceDetails.ts";
import { matchShift } from "./punchDirection.ts";

// ── 1) جدول الأمثلة المطلوب (الوقت 12 ساعة → 24 ساعة) ──
const cases: [string, string, boolean][] = [
  ["08:00", "17:00", false], // 08:00 AM → 05:00 PM
  ["09:00", "18:00", false],
  ["18:00", "23:00", false], // 06:00 PM → 11:00 PM
  ["22:00", "05:00", true],  // 10:00 PM → 05:00 AM
  ["23:00", "04:00", true],
  ["20:00", "00:00", true],  // 08:00 PM → 12:00 AM
  ["00:00", "05:00", false], // 12:00 AM → 05:00 AM
];
for (const [i, o, next] of cases) assert.equal(endsNextDay(i, o), next, `${i} → ${o}`);

// ── 2) تساوي الوقتين: لا يُفترض 24 ساعة ──
assert.equal(endsNextDay("09:00", "09:00"), false);
assert.equal(shiftDurationMinutes("09:00", "09:00"), null);
assert.match(shiftTimeError("09:00", "09:00") ?? "", /مساوٍ/);
assert.equal(shiftTimeError("22:00", "05:00"), null);
assert.equal(shiftTimeError("", "05:00"), null, "وقت فارغ = لا شيفت وليس خطأ");

// ── 3) المدة ──
assert.equal(shiftDurationMinutes("08:00", "17:00"), 9 * 60);
assert.equal(shiftDurationMinutes("22:00", "05:00"), 7 * 60);
assert.equal(shiftDurationMinutes("20:00", "00:00"), 4 * 60);

// ── 4) تعديل البداية بعد النهاية وبالعكس: الحالة تتبع الأوقات دائماً ──
const base: HrShiftDay = { day: 0, shiftName: "x", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 };
let d = normalizeShiftDay(base);
assert.equal(d.checkOutNextDay, false);
d = normalizeShiftDay({ ...d, checkIn: "22:00" });            // تعديل البداية بعد تحديد النهاية (17:00)
assert.equal(d.checkOutNextDay, true);
d = normalizeShiftDay({ ...d, checkOut: "23:30" });           // تعديل النهاية بعد تحديد البداية
assert.equal(d.checkOutNextDay, false);
d = normalizeShiftDay({ ...d, checkOut: "05:00" });
assert.equal(d.checkOutNextDay, true);
d = normalizeShiftDay({ ...d, checkIn: "04:00" });
assert.equal(d.checkOutNextDay, false);
// بيانات قديمة اختيرت يدوياً بشكل خاطئ تُصحَّح
assert.equal(normalizeShiftDay({ ...base, checkOutNextDay: true }).checkOutNextDay, false);
assert.equal(normalizeShiftDay({ ...base, checkIn: "22:00", checkOut: "05:00", checkOutNextDay: false }).checkOutNextDay, true);

// ── 5) الحسابات الأخرى لا تعتمد على الحقل المخزَّن ──
const mkDay = (day: number, i: string, o: string, stale: boolean): HrShiftDay => ({ ...base, day, checkIn: i, checkOut: o, checkOutNextDay: stale });
// حقل قديم true لشيفت صباحي: لا يمتد لليوم التالي
assert.deepEqual(dayInterval(mkDay(0, "08:00", "17:00", true)), { start: 480, end: 1020 });
// حقل قديم false لشيفت ليلي: يمتد لليوم التالي
assert.deepEqual(dayInterval(mkDay(0, "22:00", "05:00", false)), { start: 1320, end: 1440 + 300 });
assert.equal(dayInterval(mkDay(0, "09:00", "09:00", false)), null, "لا فترة 24 ساعة");

const sys = (id: string, days: HrShiftDay[]): HrShiftSystem => ({ id, name: id, approved: true, autoDirection: false, days });
const all = (i: string, o: string) => [0, 1, 2, 3, 4, 5, 6].map((n) => mkDay(n, i, o, false));
const night = sys("n", all("22:00", "05:00"));
const bad = sys("bad", all("09:00", "09:00"));
const eveningLate = sys("el", all("20:00", "00:00"));
const early = sys("early", all("04:00", "10:00"));
const systems = [night, bad, eveningLate, early];

// تعارض ليلي (22→05) مع مبكر (04→10) في اليوم التالي
assert.match(validateAssignments([{ shiftId: "n", days: [0] }, { shiftId: "early", days: [1] }], systems) ?? "", /تعارض/);
assert.equal(validateAssignments([{ shiftId: "n", days: [0] }, { shiftId: "early", days: [2] }], systems), null);
// مسائي ينتهي 12:00 AM لا يتعارض مع مبكر اليوم التالي 04:00
assert.equal(validateAssignments([{ shiftId: "el", days: [0] }, { shiftId: "early", days: [1] }], systems), null);
// تساوي الوقتين مرفوض عند الإسناد وغير مكتمل في الحالة
assert.match(validateAssignments([{ shiftId: "bad", days: [0] }], systems) ?? "", /مساوٍ/);
const empBad: HrEmployee = { id: "b", name: "ب", zkCode: "2", createdAt: "2026-01-01", shiftAssignments: [{ shiftId: "bad", days: [0] }] };
assert.equal(scheduleStatus(empBad, systems).status, "incomplete");
assert.equal(shiftHoursLabel(night), "22:00 → 05:00 (+1)");
assert.equal(shiftHoursLabel(sys("m", all("08:00", "17:00"))), "08:00 → 17:00");

// ── 6) الحضور والتأخير وساعات العمل لشيفت 20:00→00:00 وليلي 22:00→05:00 ──
const emp = (id: string): HrEmployee => ({ id: "e", name: "أ", zkCode: "1", createdAt: "2026-01-01", shiftAssignments: [{ shiftId: id, days: [0] }] });
// السبت 7 نوفمبر 2026
const p1 = ["2026-11-07T20:10:00", "2026-11-08T00:05:00"];
const r1 = buildMonthDetails({ year: 2026, month: 11, schedule: employeeSchedule(emp("el"), systems), punchTimes: p1, coverage: computeCoverage(p1), now: "2026-11-30T12:00:00" });
assert.equal(r1.days[6].shifts[0].lateMinutes, 10);
assert.equal(r1.days[6].shifts[0].workedMinutes, 3 * 60 + 55);
assert.equal(r1.days[6].shifts[0].overtimeMinutes, 5);
const p2 = ["2026-11-07T22:00:00", "2026-11-08T05:00:00"];
const r2 = buildMonthDetails({ year: 2026, month: 11, schedule: employeeSchedule(emp("n"), systems), punchTimes: p2, coverage: computeCoverage(p2), now: "2026-11-30T12:00:00" });
assert.equal(r2.days[6].shifts[0].workedMinutes, 7 * 60);
assert.equal(r2.days[6].shifts[0].lateMinutes, 0);
assert.equal(r2.days[6].shifts[0].scheduledOut.slice(0, 16), "2026-11-08T05:00");
// شيفت صباحي بحقل قديم خاطئ (true) يُحسب في نفس اليوم
const staleMorning = sys("sm", [mkDay(0, "08:00", "17:00", true)]);
const p3 = ["2026-11-07T08:00:00", "2026-11-07T17:00:00"];
const r3 = buildMonthDetails({ year: 2026, month: 11, schedule: employeeSchedule({ ...emp("sm") }, [staleMorning]), punchTimes: p3, coverage: computeCoverage(p3), now: "2026-11-30T12:00:00" });
assert.equal(r3.days[6].shifts[0].scheduledOut.slice(0, 16), "2026-11-07T17:00");
assert.equal(r3.days[6].shifts[0].workedMinutes, 9 * 60);
// اتجاه البصمة لشيفت يعبر منتصف الليل
const m = matchShift("2026-11-08T05:00:00", employeeSchedule(emp("n"), systems));
assert.equal(m?.kind, "out");
// شيفت بوقتين متساويين لا يُطابق أي بصمة
assert.equal(matchShift("2026-11-07T09:00:00", employeeSchedule(emp("bad"), systems)), null);

console.log("shiftEndDay tests: OK");

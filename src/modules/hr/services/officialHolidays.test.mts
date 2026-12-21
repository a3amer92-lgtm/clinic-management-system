import assert from "node:assert/strict";
import type { HrEmployee, HrShiftDay, HrShiftSystem } from "../types/index.ts";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const {
  OFFICIAL_HOLIDAYS_KEY, listOfficialHolidays, saveOfficialHoliday, deleteOfficialHoliday, officialHolidayMapFor,
  canManageOfficialHolidays, isValidIsoDate,
} = await import("./officialHolidaysStore.ts");
const { employeeSchedule } = await import("./employeeSchedule.ts");
const { buildMonthDetails, computeCoverage, DAY_STATUS_LABEL } = await import("./attendanceDetails.ts");

const unlocked = () => false;
const base = { name: "عيد الشرطة", date: "2027-01-25", notes: "", active: true, workingEmployeeIds: [] as string[] };

// ── المخزن ──────────────────────────────────────────────────
mem.clear(); assert.deepEqual(listOfficialHolidays(), [], "لا بيانات تلقائية");
mem.set(OFFICIAL_HOLIDAYS_KEY, "bad"); assert.deepEqual(listOfficialHolidays(), [], "التالف يُهمل");
mem.clear();

assert.equal(isValidIsoDate("2027-02-30"), false); assert.equal(isValidIsoDate("2027-01-25"), true);
assert.match((saveOfficialHoliday({ ...base, id: "x", name: "  " }, "u", unlocked) as any).error, /اسم/);
assert.match((saveOfficialHoliday({ ...base, id: "x", date: "" }, "u", unlocked) as any).error, /تاريخ/);
assert.match((saveOfficialHoliday({ ...base, id: "x", date: "2027-02-30" }, "u", unlocked) as any).error, /تاريخ/);
assert.deepEqual(listOfficialHolidays(), [], "الفشل لا يكتب شيئاً");

const r1 = saveOfficialHoliday({ ...base, id: "h1", workingEmployeeIds: ["a", "d", "a"] }, "admin", unlocked);
assert.ok(r1.ok);
assert.deepEqual(listOfficialHolidays()[0].workingEmployeeIds, ["a", "d"], "بلا تكرار");

// منع التكرار: نفس الاسم (بتطبيع عربي) ونفس التاريخ
const dup = saveOfficialHoliday({ ...base, id: "h2", name: "عيد  الشرطه" }, "admin", unlocked);
assert.ok(!dup.ok && /مسجلة بالفعل/.test(dup.error));
// نفس الاسم بتاريخ آخر مسموح (تكرار سنوي) ونفس التاريخ باسم آخر مسموح
assert.ok(saveOfficialHoliday({ ...base, id: "h3", date: "2028-01-25" }, "admin", unlocked).ok);
assert.ok(saveOfficialHoliday({ ...base, id: "h4", name: "إجازة إضافية" }, "admin", unlocked).ok);
assert.equal(listOfficialHolidays().length, 3);
// تعديل نفس السجل لا يُعد تكراراً
assert.ok(saveOfficialHoliday({ ...base, id: "h1", notes: "ملاحظة", workingEmployeeIds: ["a"] }, "admin", unlocked).ok);
assert.equal(listOfficialHolidays().find((h) => h.id === "h1")!.notes, "ملاحظة");
assert.equal(listOfficialHolidays().find((h) => h.id === "h1")!.createdBy, "admin", "المنشئ لا يتغير");

// الشهر الذي له مسير معتمد: ممنوع إضافة/تعديل/حذف
const locked = (y: number, m: number) => y === 2027 && m === 1;
const lk = saveOfficialHoliday({ ...base, id: "h5", name: "جديدة", date: "2027-01-10" }, "admin", locked);
assert.ok(!lk.ok && /مسير رواتب معتمد/.test(lk.error));
assert.ok(!saveOfficialHoliday({ ...base, id: "h1", notes: "x" }, "admin", locked).ok);
const delLocked = deleteOfficialHoliday("h1", locked); assert.ok(!delLocked.ok);
assert.ok(listOfficialHolidays().some((h) => h.id === "h1"), "المحمي لم يُحذف");

// فشل التخزين لا يُظهر نجاحاً
const realSet = (globalThis as any).localStorage.setItem;
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
const fail = saveOfficialHoliday({ ...base, id: "h9", name: "فاشلة", date: "2027-05-01" }, "admin", unlocked);
assert.ok(!fail.ok && /لم يتم حفظ/.test(fail.error));
(globalThis as any).localStorage.setItem = realSet;
assert.ok(!listOfficialHolidays().some((h) => h.id === "h9"));

// الصلاحيات
assert.equal(canManageOfficialHolidays("مدير عام"), true);
assert.equal(canManageOfficialHolidays("موارد بشرية"), true);
assert.equal(canManageOfficialHolidays("كاشير"), false);

// ── الربط بالحضور: السيناريو المطلوب 25/01/2027 ──────────────
const dayOf = (d: number, i: string, o: string): HrShiftDay => ({ day: d, shiftName: "الصباحية", checkIn: i, checkOut: o, checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 });
const sys: HrShiftSystem = { id: "m", name: "صباحي", approved: true, autoDirection: false, days: [0, 1, 2, 3, 4, 5, 6].map((d) => dayOf(d, "08:00", "16:00")) };
const emp = (id: string): HrEmployee => ({ id, name: id, zkCode: id, createdAt: "2026-01-01", shiftAssignments: [{ shiftId: "m", days: [0, 1, 2, 3, 4, 5, 6] }] });

mem.clear();
assert.ok(saveOfficialHoliday({ ...base, id: "p1", workingEmployeeIds: ["present", "absent", "late"] }, "admin", unlocked).ok);
const holidays = listOfficialHolidays();

// كل الموظفين لديهم بصمات في 24 و26 (ليدخل 25 في نطاق البيانات)؛ يوم 25: present في الموعد، late متأخر، offduty لديه بصمة ولا يُحتسب لأنه إجازة
const around = ["2027-01-24T08:00:00", "2027-01-24T16:00:00", "2027-01-26T08:00:00", "2027-01-26T16:00:00"];
const punches: Record<string, string[]> = {
  present: [...around, "2027-01-25T08:00:00", "2027-01-25T16:00:00"],
  late: [...around, "2027-01-25T08:40:00", "2027-01-25T16:00:00"],
  absent: [...around],
  offduty: [...around],            // غير مكلّف ولم يحضر
  offworked: [...around, "2027-01-25T08:00:00", "2027-01-25T16:00:00"], // غير مكلّف وحضر
};
const allPunches = Object.values(punches).flat();
const run = (id: string, hs = holidays) => buildMonthDetails({
  year: 2027, month: 1, schedule: employeeSchedule(emp(id), [sys]), punchTimes: punches[id], coverage: computeCoverage(allPunches),
  now: "2027-02-05T12:00:00", officialHolidays: officialHolidayMapFor(id, hs),
});
const d25 = (id: string, hs = holidays) => run(id, hs).days[24];

assert.equal(d25("present").status, "present", "مكلّف وحضر ← حضور طبيعي");
assert.equal(d25("late").status, "late", "مكلّف وتأخر ← قواعد التأخير");
assert.equal(d25("late").lateMinutes, 40);
assert.equal(d25("absent").status, "absent", "مكلّف ولم يحضر ← غياب وليس إجازة رسمية");
assert.equal(d25("offduty").status, "holiday", "غير مكلّف ← إجازة رسمية");
assert.equal(DAY_STATUS_LABEL[d25("offduty").status], "إجازة رسمية");
assert.equal(d25("offduty").lateMinutes, 0);
assert.equal(d25("offduty").shifts.length, 0);
assert.equal(d25("offworked").status, "holiday", "غير مكلّف ولو بصم: يبقى إجازة رسمية");
assert.equal(run("absent").stats.absentDays, 1, "غياب المكلّف فقط");
assert.equal(run("offduty").stats.absentDays, 0, "لا غياب لغير المكلّف");
assert.equal(run("offduty").stats.holidayDays, 1);
assert.equal(run("offduty").stats.workingDays, 30, "يوم العطلة الرسمية ليس يوم عمل مقرر");

// بقية الأيام لا تتأثر
const without = buildMonthDetails({ year: 2027, month: 1, schedule: employeeSchedule(emp("absent"), [sys]), punchTimes: punches.absent, coverage: computeCoverage(allPunches), now: "2027-02-05T12:00:00" });
assert.deepEqual(run("offduty").days.filter((_, i) => i !== 24).map((x) => x.status), without.days.filter((_, i) => i !== 24).map((x) => x.status));
assert.equal(without.days[24].status, "absent", "بدون الإجازة يظهر غياب (السلوك السابق محفوظ)");

// إجازة غير مفعلة لا تؤثر
const inactive = holidays.map((h) => ({ ...h, active: false }));
assert.equal(d25("offduty", inactive).status, "absent");

// تعديل: إضافة offduty لقائمة العمل ثم حذف الإجازة
assert.ok(saveOfficialHoliday({ ...base, id: "p1", workingEmployeeIds: ["present", "absent", "late", "offduty"] }, "admin", unlocked).ok);
assert.equal(d25("offduty", listOfficialHolidays()).status, "absent", "بعد تكليفه ولم يحضر ← غياب");
assert.ok(deleteOfficialHoliday("p1", unlocked).ok);
assert.equal(d25("offduty", listOfficialHolidays()).status, "absent", "بعد الحذف يزول الأثر");
assert.deepEqual(punches.offduty, around, "سجلات الحضور لم تُمس");

// ── الراحة الأسبوعية مقابل الإجازة الرسمية ─────────────────
// موظف راحته الجمعة (6) فقط: كل جمعة «إجازة أسبوعية»، وإن وقع عيد في جمعة تصبح «إجازة رسمية».
const restSys: HrShiftSystem = { ...sys, id: "r", days: [0, 1, 2, 3, 4, 5].map((d) => dayOf(d, "08:00", "16:00")) };
const restEmp: HrEmployee = { id: "r1", name: "r1", zkCode: "r1", createdAt: "2026-01-01", shiftAssignments: [{ shiftId: "r", days: [0, 1, 2, 3, 4, 5] }] };
const rp = ["2027-01-24T08:00:00", "2027-01-24T16:00:00"];
// 2027-01-22 و 2027-01-29 جمعة؛ العيد في 29 فقط
const rest = buildMonthDetails({
  year: 2027, month: 1, schedule: employeeSchedule(restEmp, [restSys]), punchTimes: rp, coverage: computeCoverage(rp), now: "2027-02-05T12:00:00",
  officialHolidays: new Map([["2027-01-29", "عيد الفطر"]]),
});
assert.equal(rest.days[21].status, "rest", "جمعة عادية = إجازة أسبوعية");
assert.equal(DAY_STATUS_LABEL[rest.days[21].status], "إجازة أسبوعية");
assert.equal(rest.days[28].status, "holiday", "عيد صادف الراحة الأسبوعية = إجازة رسمية");
assert.equal(rest.stats.restDays, 4, "5 جمعات في الشهر، واحدة منها عيد");
assert.equal(rest.stats.holidayDays, 1);

console.log("officialHolidays: ok");

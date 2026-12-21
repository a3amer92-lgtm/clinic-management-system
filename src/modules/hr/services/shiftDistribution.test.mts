import assert from "node:assert/strict";
import type { HrEmployee, HrShiftDay, HrShiftSystem } from "../types/index.ts";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { shiftHoursLabel, scheduleStatus, filterEmployees, planBulkApply, planCopy, assignmentsOf, sortDaysForDisplay, EMPTY_FILTERS, NO_DEPARTMENT } = await import("./shiftDistribution.ts");
const { setEmployeesShiftAssignments, listEmployees } = await import("./employeeDirectory.ts");
const { shiftKind, shiftTone, shiftOrderRank } = await import("../components/shiftColors.ts");

const day = (d: number, name: string, i: string, o: string, next = false): HrShiftDay =>
  ({ day: d, shiftName: name, checkIn: i, checkOut: o, checkOutNextDay: next, autoOvertime: false, overtimeFactor: 1 });
const all = (name: string, i: string, o: string, next = false) => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, name, i, o, next));
const mk = (id: string, name: string, days: HrShiftDay[]): HrShiftSystem => ({ id, name, approved: true, autoDirection: false, days });
const morning = mk("m", "شيفت صباحي", all("الصباحية", "08:00", "16:00"));
const evening = mk("e", "شيفت مسائي", all("المسائية", "16:00", "23:00"));
const night = mk("n", "شيفت ليلى ", all("السهر", "22:00", "06:00", true));
const overlapMorning = mk("lm", "صباحي متأخر", all("الصباحية 2", "10:00", "18:00"));
const systems = [night, morning, evening, overlapMorning];
mem.set("clinic.hr.shifts.v1", JSON.stringify(systems));

const emp = (id: string, name: string, zk: string, a?: { shiftId: string; days: number[] }[]): HrEmployee =>
  ({ id, name, zkCode: zk, createdAt: "2026-01-01", ...(a ? { shiftAssignments: a } : {}) });
const full = emp("e1", "أحمد", "101", [{ shiftId: "m", days: [1, 2, 3] }, { shiftId: "e", days: [4, 5] }]);
const none = emp("e2", "سارة", "102");
const broken = emp("e3", "منى", "103", [{ shiftId: "gone", days: [1] }]);
const noDays = emp("e4", "علي", "104", [{ shiftId: "m", days: [] }]);
const conflicting = emp("e5", "يوسف", "105", [{ shiftId: "m", days: [1] }, { shiftId: "lm", days: [1] }]);
const emptyTimes = mk("x", "ناقص", [day(1, "الصباحية", "", "")]);

// 1-3) حالات الجدول من البيانات الفعلية
assert.equal(scheduleStatus(full, systems).status, "complete");
assert.equal(scheduleStatus(none, systems).status, "none");
assert.equal(scheduleStatus(emp("z", "ز", "1", []), systems).status, "none", "مصفوفة فارغة = غير محدد");
for (const e of [broken, noDays, conflicting]) assert.equal(scheduleStatus(e, systems).status, "incomplete", e.name);
assert.equal(scheduleStatus(emp("t", "ت", "2", [{ shiftId: "x", days: [1] }]), [...systems, emptyTimes]).status, "incomplete", "مواعيد فارغة");
assert.equal(scheduleStatus(emp("l", "ق", "3"), systems).status, "none");
assert.equal(scheduleStatus({ ...none, id: "legacy", shiftId: "m" }, systems).status, "complete", "موظف قديم shiftId");
assert.equal(scheduleStatus({ ...none, id: "legacy2", shiftId: "missing" }, systems).status, "incomplete");

// 4) تطبيق على موظف واحد (replace) مع الحفاظ على بقية شيفتاته
let p = planBulkApply([full], systems, { shiftId: "n", days: [6], mode: "replace" });
assert.equal(p[0].ok, true);
assert.deepEqual(p[0].next, [{ shiftId: "m", days: [1, 2, 3] }, { shiftId: "e", days: [4, 5] }, { shiftId: "n", days: [6] }]);
// ليلي الجمعة يمتد للسبت 06:00 ولا يتعارض مع صباحي الأحد؛ لكن يتعارض مع صباحي السبت 08:00? لا — انتهى 06:00
p = planBulkApply([emp("a", "أ", "9", [{ shiftId: "m", days: [0] }])], systems, { shiftId: "n", days: [6], mode: "replace" });
assert.equal(p[0].ok, true);

// 5) مجموعة موظفين: الصالح يُطبَّق والمتعارض يُرفض دون أن يؤثر على غيره
const group = [none, full, emp("e6", "ليلى", "106", [{ shiftId: "m", days: [2] }])];
p = planBulkApply(group, systems, { shiftId: "lm", days: [2], mode: "replace" });
assert.deepEqual(p.map((x) => x.ok), [true, false, false], "full يعمل صباحي الثلاثاء... ويتعارض");
assert.match(p[1].error ?? "", /تعارض/);
p = planBulkApply(group, systems, { shiftId: "n", days: [1, 2], mode: "replace" });
assert.equal(p[0].ok, true);
assert.deepEqual(p[0].next, [{ shiftId: "n", days: [1, 2] }]);
// merge يضيف للأيام الحالية
p = planBulkApply([full], systems, { shiftId: "m", days: [0, 1], mode: "merge" });
assert.deepEqual(p[0].next?.find((a) => a.shiftId === "m")?.days, [0, 1, 2, 3]);
// بدون تغيير
p = planBulkApply([full], systems, { shiftId: "m", days: [1, 2, 3], mode: "replace" });
assert.equal(p[0].unchanged, true);
// مواصفات غير صالحة
assert.equal(planBulkApply([none], systems, { shiftId: "m", days: [], mode: "replace" })[0].ok, false);
assert.equal(planBulkApply([none], systems, { shiftId: "nope", days: [1], mode: "replace" })[0].ok, false);

// حفظ فعلي ذري: يُكتب للموظفين المحددين فقط
mem.set("clinic.hr.employees.v1", JSON.stringify([full, none, broken]));
let r = setEmployeesShiftAssignments([{ id: "e2", shiftAssignments: [{ shiftId: "n", days: [3, 1] }] }]);
assert.equal(r.ok, true);
let saved = listEmployees();
assert.deepEqual(saved.find((e) => e.id === "e2")?.shiftAssignments, [{ shiftId: "n", days: [1, 3] }]);
assert.deepEqual(saved.find((e) => e.id === "e1"), full, "غير المحدد لم يتغير");
assert.deepEqual(saved.find((e) => e.id === "e3"), broken, "غير المحدد لم يتغير");
// تعارض → لا يُكتب شيء إطلاقاً (لا حفظ جزئي)
const before = mem.get("clinic.hr.employees.v1");
r = setEmployeesShiftAssignments([
  { id: "e1", shiftAssignments: [{ shiftId: "m", days: [0] }] },
  { id: "e2", shiftAssignments: [{ shiftId: "m", days: [1] }, { shiftId: "lm", days: [1] }] },
]);
assert.equal(r.ok, false);
assert.match(r.ok ? "" : r.error, /تعارض/);
assert.equal(mem.get("clinic.hr.employees.v1"), before, "لا كتابة عند الفشل");

// 6) نسخ جدول من موظف إلى آخرين (الشيفتات والأيام فقط)
const withPersonal = { ...full, classification: "طبيب أسنان", isDoctor: true };
let c = planCopy(withPersonal, [none, full, broken], systems);
assert.equal(c.sourceError, undefined);
assert.deepEqual(c.items.map((x) => x.employee.id), ["e2", "e3"], "المصدر مستثنى");
assert.deepEqual(c.items[0].next, [{ shiftId: "m", days: [1, 2, 3] }, { shiftId: "e", days: [4, 5] }]);
assert.ok(!("classification" in (c.items[0].next![0] as object)), "لا بيانات شخصية");
c.items[0].next![0].days.push(9);
assert.deepEqual(withPersonal.shiftAssignments![0].days, [1, 2, 3], "نسخة عميقة");
assert.match(planCopy(none, [full], systems).sourceError ?? "", /ليس لديه جدول/);
assert.match(planCopy(broken, [full], systems).sourceError ?? "", /غير مكتمل/);

// 7) الفلاتر تعمل معاً
const profiles = { e1: { department: "الاستقبال" }, e2: { department: "الاستقبال" }, e3: { department: "التمريض" } };
const people = [full, none, broken, noDays];
const f = (o: Partial<typeof EMPTY_FILTERS>) => filterEmployees(people, profiles, systems, { ...EMPTY_FILTERS, ...o }).map((e) => e.id);
assert.deepEqual(f({}), ["e1", "e2", "e3", "e4"]);
assert.deepEqual(f({ department: "الاستقبال" }), ["e1", "e2"]);
assert.deepEqual(f({ department: NO_DEPARTMENT }), ["e4"]);
assert.deepEqual(f({ status: "has" }), ["e1", "e3", "e4"]);
assert.deepEqual(f({ status: "none" }), ["e2"]);
assert.deepEqual(f({ status: "incomplete" }), ["e3", "e4"]);
assert.deepEqual(f({ department: "الاستقبال", status: "has" }), ["e1"], "قسم + حالة");
assert.deepEqual(f({ department: "الاستقبال", status: "none" }), ["e2"]);
assert.deepEqual(f({ code: "10" , name: "احمد" }), ["e1"], "اسم + كود (توحيد الهمزة)");
assert.deepEqual(f({ name: "سارة", department: "التمريض" }), [], "لا نتائج متعارضة");
assert.deepEqual(f({ code: "103" }), ["e3"]);

// 8) لا تعارض: نفس اليوم متتالي مسموح، متداخل ممنوع، ليلي يمتد لليوم التالي
assert.equal(planBulkApply([emp("q", "ق", "7", [{ shiftId: "m", days: [1] }])], systems, { shiftId: "e", days: [1], mode: "replace" })[0].ok, true);
assert.equal(planBulkApply([emp("q", "ق", "7", [{ shiftId: "e", days: [1] }])], systems, { shiftId: "n", days: [1], mode: "replace" })[0].ok, false, "مسائي 16-23 مع ليلي 22-06");
assert.equal(planBulkApply([emp("q", "ق", "7", [{ shiftId: "n", days: [1] }])], systems, { shiftId: "m", days: [2], mode: "replace" })[0].ok, true, "ليلي الأحد ينتهي 06:00 الاثنين قبل صباحي 08:00");
assert.equal(planBulkApply([emp("q", "ق", "7", [{ shiftId: "n", days: [1] }])], systems, { shiftId: "lm", days: [2], mode: "replace" })[0].ok, true);

// الترتيب والألوان
assert.deepEqual(sortDaysForDisplay(all("x", "1:00", "2:00")).map((d) => d.day), [1, 2, 3, 4, 5, 6, 0], "الأحد أولاً والسبت أخيراً");
const dayShift = mk("d", "شيفت نهاري", all("النهارية", "09:00", "17:00"));
assert.equal(shiftKind(night), "night");
assert.equal(shiftKind(morning), "morning");
assert.equal(shiftKind(dayShift), "day");
assert.equal(shiftKind(evening), "evening");
assert.equal(shiftKind(mk("z", "نظام", all("السهر", "1:00", "2:00"))), "night", "من اسم الوردية");
assert.match(shiftTone(morning, 0).on, /blue/, "الصباحي أزرق");
assert.match(shiftTone(dayShift, 0).on, /purple/, "النهاري بنفسجي");
assert.match(shiftTone(evening, 0).on, /orange/, "المسائي برتقالي");
assert.deepEqual([evening, night, dayShift, morning].sort((p, q) => shiftOrderRank(p) - shiftOrderRank(q)).map((x) => x.id), ["m", "d", "e", "n"], "ترتيب الأعمدة");
assert.equal(shiftHoursLabel(morning), "08:00 → 16:00");
assert.equal(shiftHoursLabel(night), "22:00 → 06:00 (+1)");
assert.equal(shiftHoursLabel(mk("v", "ت", [day(0, "ص", "08:00", "16:00"), day(1, "ص", "09:00", "17:00"), day(2, "ص", "10:00", "18:00")])), "مواعيد متعددة");
assert.equal(shiftKind(mk("z", "نظام عام", all("عام", "1:00", "2:00"))), null);
assert.equal(assignmentsOf({ ...none, shiftId: "m" }, systems)[0].days.length, 7);
console.log("shiftDistribution OK");

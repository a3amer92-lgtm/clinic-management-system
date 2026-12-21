/**
 * المرحلة الثانية: ربط «الخصومات والإضافات» ببنود «بنود إضافية للرواتب» — الاختبارات الأربعة عشر المطلوبة.
 * الشهر المختبَر: نوفمبر 2026 (راتب شهري 6000 بلا غياب).
 */
import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import type { EmployeeCardData } from "../types/employeeCard.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { createPayrollItem, emptyPayrollItemInput, listPayrollItems, setPayrollItemActive, updatePayrollItem, type PayrollItemInput } from "./payrollItemsStore.ts";
import { listMovements, upsertMovement, type HrMovement } from "./movementsStore.ts";
import { listMovementTypes } from "./movementTypesStore.ts";
import { auditMovementLinks, checkItemForMovement, itemsForNewMovement, movementFieldsFromItem } from "./movementItems.ts";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const NOW = new Date(2026, 11, 18, 10, 0, 0);
const shift: HrShiftSystem = {
  id: "sh1", name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })),
};
const emp = (id: string, zk: string): HrEmployee => ({ id, name: `موظف ${id}`, zkCode: zk, createdAt: "", shiftAssignments: [{ shiftId: "sh1", days: [0, 1, 2, 3, 4, 5, 6] }] });
function punches(empId: string, zk: string): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 30; d++) for (const t of ["09:00:00", "17:00:00"]) {
    out.push({ key: `${zk}|${d}|${t}`, zkCode: zk, recordTime: `2026-11-${String(d).padStart(2, "0")}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: empId, employeeName: null, note: "", isDemo: false });
  }
  return out;
}
const card = (sys: string): EmployeeCardData => ({ ...emptyCardData(), salarySystemId: sys, salaryAmount: "6,000.00", monthlyWorkDays: "30" });
const SYS_A = "sal_a", SYS_B = "sal_b";
const ids = { e1: SYS_A, e2: SYS_B };
const cards = (): Record<string, EmployeeCardData> => ({ e1: card(ids.e1), e2: card(ids.e2) });

function payroll(movements: HrMovement[], settings = defaultPayrollSettings()) {
  const employees = [emp("e1", "101"), emp("e2", "102")];
  const src: PayrollSources = {
    employees, cards: cards(),
    salarySystems: [SYS_A, SYS_B].map((id) => ({ id, code: id, name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" })),
    shifts: [shift], records: employees.flatMap((e) => punches(e.id, e.zkCode)), movements, movementTypes: listMovementTypes(),
    leaves: [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings, payItems: listPayrollItems(),
  };
  return buildPayroll(src, 2026, 11, NOW).employees;
}
const input = (p: Partial<PayrollItemInput>): PayrollItemInput => ({ ...emptyPayrollItemInput(), calcMethod: "fromEmployeeCard", addAndDeduct: true, ...p });
const make = (p: Partial<PayrollItemInput>) => { const r = createPayrollItem(input(p)); assert.ok(r.ok, JSON.stringify(r)); return r.ok ? r.item : (undefined as never); };
const visible = (_empId?: string) => itemsForNewMovement(listPayrollItems());
const names = (o: ReturnType<typeof visible>, kind?: string) => o.filter((x) => !x.item.legacy && (!kind || x.kind === kind)).map((x) => x.item.name).sort();

function register(itemId: string, empId: string, over: Partial<HrMovement> = {}): HrMovement {
  const c = checkItemForMovement(listPayrollItems(), itemId);
  assert.ok(c.ok, JSON.stringify(c));
  const m: HrMovement = {
    id: `mv_${Math.random().toString(36).slice(2)}`, enteredAt: "2026-11-10T09:00", enteredBy: "u", type: "", eventDate: "2026-11-10", employeeId: empId,
    shift: "", unit: 100, quantity: 1, total: 100, status: "موافقة", notes: "", ...(c.ok ? movementFieldsFromItem(c.item) : {}), ...over,
  };
  assert.equal(upsertMovement(m), true);
  return m;
}
const incl = (...n: string[]) => { const s = defaultPayrollSettings(); for (const x of n) { s.allowances.types[x] = { include: true }; s.deductions.types[x] = { include: true }; } return s; };

mem.clear();
// 1) بند استحقاق يظهر في الإضافات
const allow = make({ name: "بدل انتقال", kind: "earning" });
assert.deepEqual(names(visible("e1"), "addition"), ["بدل انتقال"]);
assert.deepEqual(names(visible("e1"), "deduction"), []);
// 2) بند استقطاع يظهر في الاستقطاعات (والقسم من النوع المحفوظ لا من الاسم: اسم «مكافأة» لكنه استقطاع)
const ded = make({ name: "مكافأة خاطئة الاسم", kind: "deduction" });
assert.deepEqual(names(visible("e1"), "deduction"), ["مكافأة خاطئة الاسم"]);
assert.deepEqual(names(visible("e1"), "addition"), ["بدل انتقال"]);

// 3) تغيير النوع: ينتقل دون نسخة مكررة، ودون فقد الحركات التاريخية أو تغيير قيمها
const hist = register(allow.id, "e1", { status: "تم بالفعل", total: 250, unit: 250 });
const before = JSON.stringify(listMovements().find((m) => m.id === hist.id));
const up = updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "deduction" }));
assert.ok(up.ok);
assert.deepEqual(names(visible("e1"), "deduction"), ["بدل انتقال", "مكافأة خاطئة الاسم"]);
assert.deepEqual(names(visible("e1"), "addition"), []);
assert.equal(visible("e1").filter((x) => x.item.name === "بدل انتقال").length, 1);
assert.equal(listPayrollItems().filter((i) => i.name === "بدل انتقال").length, 1);
assert.equal(JSON.stringify(listMovements().find((m) => m.id === hist.id)), before);      // الحركة القديمة لم تتغير
assert.equal(listMovements().find((m) => m.id === hist.id)?.kind, "addition");             // تصنيفها وقت التسجيل باقٍ
assert.ok(updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "earning" })).ok); // نرجعه استحقاقاً

// 4) التعطيل: يختفي من الحركات الجديدة ويُرفض حفظه، و5) تبقى حركاته التاريخية
assert.ok(setPayrollItemActive(allow.id, false).ok);
assert.deepEqual(names(visible("e1"), "addition"), []);
const blocked = checkItemForMovement(listPayrollItems(), allow.id);
assert.equal(blocked.ok, false);
assert.ok(listMovements().some((m) => m.id === hist.id && m.itemId === allow.id && m.type === "بدل انتقال"));
assert.ok(setPayrollItemActive(allow.id, true).ok);

// 6) فعّال + «خصم وإضافة» غير مفعّل → لا يظهر ولا يُقبل. 7) غير فعّال + «خصم وإضافة» مفعّل → لا يظهر
const noFlag = make({ name: "بند بلا خصم وإضافة", kind: "earning", addAndDeduct: false });
assert.ok(!names(visible()).includes("بند بلا خصم وإضافة"));
assert.equal(checkItemForMovement(listPayrollItems(), noFlag.id).ok, false);
const inactive = make({ name: "بند معطل", kind: "earning", active: false });
assert.ok(!names(visible()).includes("بند معطل"));
assert.equal(checkItemForMovement(listPayrollItems(), inactive.id).ok, false);
// 8) تفعيل الـ Checkbox ينعكس مباشرة، وإلغاؤه يوقف الإتاحة للحركات الجديدة
assert.ok(updatePayrollItem(noFlag.id, input({ name: "بند بلا خصم وإضافة", kind: "earning", addAndDeduct: true })).ok);
assert.ok(names(visible(), "addition").includes("بند بلا خصم وإضافة"));
assert.ok(updatePayrollItem(noFlag.id, input({ name: "بند بلا خصم وإضافة", kind: "earning", addAndDeduct: false })).ok);
assert.ok(!names(visible()).includes("بند بلا خصم وإضافة"));
// البنود الأساسية القديمة (addAndDeduct=false) لا تظهر
assert.equal(visible().filter((x) => x.item.legacy).length, 0);
// لا تكرار
const all = visible().map((x) => x.item.id); assert.equal(new Set(all).size, all.length);
// حركات سابقة لبند ألغي تحديده تبقى كما هي
const keep = register(allow.id, "e1", { id: "keep1", status: "تم بالفعل", total: 15, unit: 15 });
assert.ok(updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "earning", addAndDeduct: false })).ok);
assert.ok(!names(visible()).includes("بدل انتقال"));
assert.equal(listMovements().find((m) => m.id === keep.id)?.total, 15);
assert.ok(updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "earning" })).ok);

// 9) حركة استحقاق جديدة، 10) حركة استقطاع جديدة — بمعرّف البند وكوده ولقطة اسمه وتصنيفه
mem.delete("clinic.hr.movements.v1");
const mAdd = register(allow.id, "e1", { id: "mAdd", total: 300, unit: 300 });
register(ded.id, "e1", { id: "mDed", total: 80, unit: 80 });
const stored = listMovements();
assert.deepEqual([stored[0].itemId, stored[0].itemCode, stored[0].type, stored[0].kind], [allow.id, allow.code, "بدل انتقال", "addition"]);
assert.deepEqual([stored[1].itemId, stored[1].itemCode, stored[1].type, stored[1].kind], [ded.id, ded.code, "مكافأة خاطئة الاسم", "deduction"]);
assert.equal(checkItemForMovement(listPayrollItems(), "pi_غير_معرّف").ok, false);   // بند غير معرّف مرفوض
assert.equal(checkItemForMovement(listPayrollItems(), undefined).ok, false);

// 11) الانعكاس على المسير في القسم الصحيح (الاستحقاق في المستحقات، الاستقطاع في الاستقطاعات) — دون إدراج الاسم في الإعدادات
let r = payroll(listMovements()).find((e) => e.employeeId === "e1")!;
const lineOf = (lines: typeof r.lines, label: string) => lines.filter((l) => l.label === label);
assert.equal(lineOf(r.lines, "بدل انتقال").length, 1);
assert.equal(lineOf(r.lines, "بدل انتقال")[0].group, "earning");
assert.equal(lineOf(r.lines, "بدل انتقال")[0].amount, 300);
assert.equal(lineOf(r.lines, "مكافأة خاطئة الاسم")[0].group, "deduction");
assert.equal(r.net, 6000 + 300 - 80);
// 12) لا احتساب مرتين: تكرار المعرّف نفسه، والحفظ المتكرر، لا يضاعفان
upsertMovement(mAdd); upsertMovement(mAdd);
const dup = [...listMovements(), { ...mAdd }];
r = payroll(dup).find((e) => e.employeeId === "e1")!;
assert.equal(r.net, 6000 + 300 - 80);
// حركة غير معتمدة لا تُحتسب
register(allow.id, "e1", { id: "mReq", status: "طلب", total: 999, unit: 999 });
assert.equal(payroll(listMovements()).find((e) => e.employeeId === "e1")!.net, 6000 + 300 - 80);
// تغيير نوع البند بعد التسجيل لا يعيد تصنيف الحركة المعتمدة السابقة
assert.ok(updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "deduction" })).ok);
r = payroll(listMovements()).find((e) => e.employeeId === "e1")!;
assert.equal(lineOf(r.lines, "بدل انتقال")[0].group, "earning");
assert.equal(r.net, 6000 + 300 - 80);
assert.ok(updatePayrollItem(allow.id, input({ name: "بدل انتقال", kind: "earning" })).ok);
// بند له سطر من تعريفه (ثابت) وحركات: كلاهما مرة واحدة + تنبيه للمراجع (لا تغيير في أي مبلغ)
const fixed = make({ name: "بدل ثابت", kind: "earning", calcMethod: "fixed", value: "500" });
register(fixed.id, "e1", { id: "mFix", total: 40, unit: 40 });
r = payroll(listMovements()).find((e) => e.employeeId === "e1")!;
assert.equal(lineOf(r.lines, "بدل ثابت").map((l) => l.amount).sort((a, b) => a - b).join(), "40,500");
assert.ok(r.notes.some((n) => n.includes("بدل ثابت") && n.includes("مرة واحدة")));

// 13) الحركات القديمة (اسم نوع نصاً بلا itemId) باقية وتُحتسب كما كانت بإعدادات الرواتب، ولا تُربط بالاسم
const old: HrMovement = { id: "old1", enteredAt: "2026-11-02T08:00", enteredBy: "10", type: "حوافز", eventDate: "2026-11-02", employeeId: "e1", shift: "", unit: 70, quantity: 1, total: 70, status: "تم بالفعل", notes: "", kind: "addition" };
const oldNoKind: HrMovement = { ...old, id: "old2", type: "خصم جزاءات", kind: undefined, total: 20, unit: 20 };
upsertMovement(old); upsertMovement(oldNoKind);
assert.equal(listMovements().find((m) => m.id === "old1")?.itemId, undefined);
assert.equal(listMovements().find((m) => m.id === "old2")?.type, "خصم جزاءات");
const withOld = listMovements();
r = payroll(withOld).find((e) => e.employeeId === "e1")!;
assert.equal(lineOf(r.lines, "حوافز").length, 0);                                    // بلا إدراج في الإعدادات: كالسابق لا تُحتسب
assert.ok(r.issues.some((i) => i.message.includes("حوافز")));
r = payroll(withOld, incl("حوافز", "خصم جزاءات")).find((e) => e.employeeId === "e1")!;
assert.equal(lineOf(r.lines, "حوافز")[0].amount, 70);                               // بالإدراج: كالسابق تماماً
assert.equal(lineOf(r.lines, "خصم جزاءات")[0].group, "deduction");                  // تصنيف قديم بلا kind من القائمة التاريخية
// بند جديد بنفس اسم نوع قديم لكن بتصنيف مختلف لا يلتقط الحركة القديمة
make({ name: "حوافز", kind: "deduction" });   // «حوافز» استحقاق موجود أصلاً كبند أساسي في الكارت
const aud = auditMovementLinks(listMovements(), listPayrollItems());
assert.ok(aud.historical >= 2 && aud.nameAmbiguous === 0 && aud.nameMatchable >= 1 && aud.linked >= 3);   // حوافز(addition) تطابق بنداً واحداً فقط وبنفس التصنيف
assert.equal(listMovements().find((m) => m.id === "old1")?.itemId, undefined);       // الفحص قراءة فقط

// 14) استمرار الربط بعد «تحديث الصفحة»: كل شيء يُقرأ من التخزين فقط
const snapshot = new Map(mem);
const reloaded = new Map(snapshot); mem.clear(); for (const [k, v] of reloaded) mem.set(k, v);
assert.ok(names(visible("e1"), "addition").includes("بدل انتقال"));
assert.equal(listMovements().find((m) => m.id === "mAdd")?.itemId, allow.id);
assert.equal(listMovementTypes().length, 4);                                          // مصدر الأنواع القديم لم يُنشأ/يُمسّ
assert.equal(mem.has("clinic.hr.movementTypes.v1"), false);

console.log("movementItemsLink: all 14 scenarios passed");

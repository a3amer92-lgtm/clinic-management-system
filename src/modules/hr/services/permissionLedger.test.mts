import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import { allocateMonth, calcPermission, summarizeStoredMonth, deductionForMinutes } from "./permissionCalc.ts";
import { deletePermissionRecords, savePermissionRecord, setPermissionStatus, type ContextResolver } from "./permissionLedger.ts";
import { isPayrollPermission } from "./permissionCalc.ts";
import { DEFAULT_STATUS, allowedStatusTargets, canEditPermission } from "./permissionRequestsStore.ts";
import { listPermissionRequests, type PermissionRequest } from "./permissionRequestsStore.ts";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

/* موظف e1: رصيد 4 ساعات، قيمة الساعة 50. موظف e2: بلا رصيد (نظام «لا يوجد») وقيمة ساعة 40. */
const ctxs: Record<string, ReturnType<ContextResolver>> = {
  e1: { system: { id: "s", name: "4 أذونات شهرياً مدة الإذن ساعة واحدة", monthlyCount: 4 }, allowance: 4, hourlyRate: 50 },
  e2: { system: { id: "n", name: "لا يوجد", monthlyCount: 0 }, allowance: 0, hourlyRate: 40 },
};
const resolve: ContextResolver = (id) => ctxs[id];
let locked = new Set<string>();
const isLocked = (y: number, m: number) => locked.has(`${y}-${String(m).padStart(2, "0")}`);
const O = { resolve, isLocked };

let seq = 0;
const mk = (o: Partial<PermissionRequest> & { hours: number }): PermissionRequest => {
  seq++;
  return {
    id: `p${seq}`, enteredAt: `2026-11-${String(10 + seq).padStart(2, "0")}T10:00`, enteredBy: "u", permissionType: "إذن", permissionDate: "2026-11-15",
    employeeId: "e1", shift: "", timeFrom: "10:00", timeTo: "11:00", deduction: 0, balanceBefore: 0, balanceAfter: 0, notes: "", status: "تم بالفعل", ...o,
  };
};
const get = (id: string) => listPermissionRequests().find((r) => r.id === id)!;
const add = (r: PermissionRequest) => { const res = savePermissionRecord(r, "add", "u", O); assert.equal(res.ok, true, JSON.stringify(res)); return r.id; };
const sum = (emp = "e1", month = "2026-11") => summarizeStoredMonth(listPermissionRequests(), emp, month, ctxs[emp].allowance);

// 1) رصيد كامل ويضيف إذناً: لا خصم، ويُخصم من الرصيد
const a = add(mk({ hours: 1 }));
assert.deepEqual([get(a).deduction, get(a).balanceBefore, get(a).balanceAfter, get(a).excessHours], [0, 4, 3, 0]);
assert.deepEqual([sum().freeUsed, sum().remaining, sum().excessHours, sum().deduction], [1, 3, 0, 0]);

// 2) رصيد متبقٍ أقل من مدة الإذن: يُقسَّم لجزء مجاني وجزء مخصوم (متبقي 0.5 وطلب ساعة)
const b = add(mk({ hours: 2.5 })); // يستهلك حتى يبقى 0.5
assert.deepEqual([get(b).deduction, get(b).balanceAfter], [0, 0.5]);
const c = add(mk({ hours: 1 }));
assert.deepEqual([get(c).balanceBefore, get(c).balanceAfter, get(c).excessHours, get(c).deduction], [0.5, 0, 0.5, 25]);

// 3) رصيد منتهٍ بالكامل: كل المدة خصم (ساعتان × 50)
const d = add(mk({ hours: 2 }));
assert.deepEqual([get(d).balanceBefore, get(d).excessHours, get(d).deduction], [0, 2, 100]);
// 4) أكثر من إذن إضافي: تتراكم الخصومات (25 + 100 + 75) وتطابق مجموع المسير
const e = add(mk({ hours: 1.5 }));
assert.equal(get(e).deduction, 75);
assert.deepEqual([sum().excessHours, sum().deduction, sum().remaining], [4, 200, 0]);

// المأمورية لا تدخل الرصيد ولا الخصم
const m = add(mk({ permissionType: "مأمورية", hours: 6, details: "جهة" }));
assert.equal(get(m).deduction, 0);
assert.deepEqual([sum().deduction, sum().totalHours], [200, 8]);

// 5) تعديل إذن سابق (b من 2.5 إلى 1.5): يتحرر ساعة من الرصيد فتتغير خصومات اللاحقين، والإجمالي = (7-4)×50 = 150
const edited = { ...get(b), hours: 1.5, timeTo: "11:30" };
assert.equal(savePermissionRecord(edited, "edit", "u", O).ok, true);
assert.deepEqual([get(b).deduction, get(c).deduction, get(d).deduction, get(e).deduction], [0, 0, 75, 75]);
assert.equal(sum().deduction, 150);
assert.equal(sum().excessHours, 3);
assert.equal(listPermissionRequests().filter((r) => r.id === b).length, 1); // لا تكرار للسجل المعدّل
// حفظ مكرر لنفس المعرّف في وضع الإضافة مرفوض (لا يُحتسب مرتين)
assert.equal(savePermissionRecord({ ...get(a) }, "add", "u", O).ok, false);

// 6) حذف إذن سابق (a: ساعة): يتحرر الرصيد ويعاد احتساب الخصومات
const before = sum().deduction;
const del = deletePermissionRecords([a], "u", O);
assert.deepEqual([del.deleted, del.blocked], [1, 0]);
assert.equal(listPermissionRequests().some((r) => r.id === a), false);
assert.equal(sum().deduction, before - 50); // ساعة أقل خارج الرصيد
assert.equal(sum().deduction, 100);

// 7) شهر جديد: رصيد مستقل (لا ترحيل للرصيد ولا للخصم)
const dec = add(mk({ hours: 1, permissionDate: "2026-12-02", enteredAt: "2026-12-02T09:00" }));
assert.deepEqual([get(dec).balanceBefore, get(dec).balanceAfter, get(dec).deduction], [4, 3, 0]);
assert.equal(sum("e1", "2026-11").deduction, 100); // نوفمبر لم يتغير

// موظف آخر مستقل: بلا رصيد → خصم كامل بقيمة ساعته
const o1 = add(mk({ employeeId: "e2", hours: 1 }));
assert.deepEqual([get(o1).deduction, get(o1).balanceBefore], [40, 0]);

// نقل إذن لشهر آخر يعيد احتساب الشهرين
const moved = { ...get(e), permissionDate: "2026-12-05" };
assert.equal(savePermissionRecord(moved, "edit", "u", O).ok, true);
assert.deepEqual([sum("e1", "2026-12").freeUsed, sum("e1", "2026-12").remaining, sum("e1", "2026-12").deduction], [2.5, 1.5, 0]);
assert.deepEqual([sum("e1", "2026-11").totalHours, sum("e1", "2026-11").excessHours, sum("e1", "2026-11").deduction], [4.5, 0.5, 25]); // b+c+d بعد خروج e

// الشهر ذو المسير المعتمد مقفل: لا إضافة/تعديل/حذف صامت
locked = new Set(["2026-11"]);
const lockedAdd = savePermissionRecord(mk({ hours: 1 }), "add", "u", O);
assert.equal(lockedAdd.ok, false);
assert.equal(savePermissionRecord({ ...get(b), hours: 1 }, "edit", "u", O).ok, false);
const lockedDel = deletePermissionRecords([b], "u", O);
assert.deepEqual([lockedDel.deleted, lockedDel.blocked], [0, 1]);
assert.ok(get(b)); // السجل باقٍ كما هو
locked = new Set();

// قيمة ساعة غير مسجلة مع زيادة = رفض الحفظ (لا خصم صامت = 0)
ctxs.e3 = { system: undefined, allowance: null, hourlyRate: null };
assert.equal(savePermissionRecord(mk({ employeeId: "e3", hours: 1 }), "add", "u", O).ok, false);

// المعادلة: (دقائق ÷ 60) × قيمة الساعة — 120 دقيقة × 50 = 100، 20 دقيقة × 50 = 16.67
assert.equal(deductionForMinutes(120, 50), 100);
assert.equal(deductionForMinutes(20, 50), 16.67);
// ساعات مخزّنة بمنزلتين (0.33) تُقرأ دقائق صحيحة (20) فلا يتراكم خطأ التقريب
assert.equal(allocateMonth([{ enteredAt: "1", hours: 0.33 }], 0, 50).deduction, 16.67);
assert.deepEqual(calcPermission({ type: "إذن", employeeId: "e1", date: "2026-11-02", hours: 3, system: ctxs.e1.system, hourlyRate: 50, existing: [] }), { ok: true, balanceBefore: 4, balanceAfter: 1, deduction: 0, excess: 0, note: undefined });

/* ---- وصول الخصم الصحيح إلى مسير الرواتب (نوفمبر 2026) ---- */
const SHIFT_ID = "sh1";
const shift: HrShiftSystem = { id: SHIFT_ID, name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })) };
const emp = (id: string, zk: string): HrEmployee => ({ id, name: `موظف ${id}`, zkCode: zk, createdAt: "", shiftAssignments: [{ shiftId: SHIFT_ID, days: [0, 1, 2, 3, 4, 5, 6] }] });
const punches = (empId: string, zk: string): AttendanceRecord[] => {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 30; d++) for (const t of ["09:00:00", "17:00:00"]) {
    out.push({ key: `${zk}|${d}|${t}`, zkCode: zk, recordTime: `2026-11-${String(d).padStart(2, "0")}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: empId, employeeName: null, note: "", isDemo: false });
  }
  return out;
};
const src = (): PayrollSources => ({
  employees: [emp("e1", "101"), emp("e2", "102")],
  cards: {
    e1: { ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "6,000.00", hourlyRate: "50.00", monthlyWorkDays: "30", dailyWorkHours: "8" },
    e2: { ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "6,000.00", hourlyRate: "40.00", monthlyWorkDays: "30", dailyWorkHours: "8" },
  },
  salarySystems: [{ id: "sal_m", code: "1", name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" }],
  shifts: [shift], records: [...punches("e1", "101"), ...punches("e2", "102")], movements: [], movementTypes: [], leaves: [],
  leaveTypes: defaultLeaveTypes(), lateSystems: [], settings: defaultPayrollSettings(),
  permissionRequests: listPermissionRequests(),
});
const NOW = new Date(2026, 11, 18, 10, 0, 0);
const payroll = (s: PayrollSources, id: string) => buildPayroll(s, 2026, 11, NOW).employees.find((x) => x.employeeId === id)!;
const line = (id: string, s = src()) => payroll(s, id).lines.find((l) => l.category === "permissionDeduction");

const l1 = line("e1")!;
assert.equal(l1.label, "خصم أذونات إضافية");
assert.equal(l1.group, "deduction");
assert.equal(l1.amount, 25); // مجموع ما خرج عن الرصيد في نوفمبر لـ e1
assert.deepEqual(l1.refs, [d]); // مرتبط بالإذن الأصلي الذي خرج عن الرصيد فقط (لا الأذونات المجانية ولا المأمورية)
assert.equal(payroll(src(), "e1").totalDeductions, 25);
assert.equal(payroll(src(), "e1").net, 6000 - 25);
assert.equal(line("e2")!.amount, 40);
assert.equal(line("e2")!.refs.length, 1);
// لا تكرار: تمرير نفس السجلات مرتين لا يضاعف الخصم
const dup = src(); dup.permissionRequests = [...dup.permissionRequests!, ...dup.permissionRequests!];
assert.equal(line("e1", dup)!.amount, 25);
// الملغي لا يُخصم، وبلا أذونات لا يوجد بند
const cancelledSrc = src(); cancelledSrc.permissionRequests = cancelledSrc.permissionRequests!.map((r) => (r.employeeId === "e2" ? { ...r, status: "ملغي" } : r));
assert.equal(line("e2", cancelledSrc), undefined);
// المسير غير المرتبط بمصدر أذونات (مصادر قديمة) يبقى كما كان
const legacy = src(); delete legacy.permissionRequests;
assert.equal(line("e1", legacy), undefined);
// حذف الإذن الزائد يُنزل الخصم من المسير تلقائياً بعد إعادة الاحتساب
assert.equal(deletePermissionRecords([d], "u", O).deleted, 1);
assert.equal(line("e1")?.amount ?? 0, 0);
/* ---------- دورة الحالات: طلب ← موافقة/رفض ← تم بالفعل / إلغاء (سياسة السلف) ---------- */
assert.equal(DEFAULT_STATUS, "طلب");
locked = new Set();
const HR = { username: "hr", role: "موارد بشرية" }, ADMIN = { username: "admin", role: "مدير عام" }, EMP = { username: "u", role: "موظف" }, OTHER = { username: "x", role: "موظف" };
const oct = (o: Partial<PermissionRequest> & { hours: number }) => mk({ permissionDate: "2026-10-10", status: "طلب", ...o });
const octSum = () => summarizeStoredMonth(listPermissionRequests(), "e1", "2026-10", 4);

// الجديد «طلب»: يحجز الرصيد لكنه لا يدخل المرتب قبل الموافقة
const q1 = add(oct({ hours: 3 })); const q2 = add(oct({ hours: 2 }));
assert.equal(get(q1).status, "طلب");
assert.deepEqual([get(q2).excessHours, get(q2).deduction], [1, 50]);
assert.equal(isPayrollPermission(get(q2)), false);
assert.equal(isPayrollPermission({ ...get(q2), status: "موافقة" }), true);
assert.equal(isPayrollPermission({ ...get(q2), status: "تم بالفعل" }), true);
assert.equal(isPayrollPermission({ ...get(q2), status: "رفض" }), false);

// صلاحيات: الاعتماد للموارد البشرية ومدير النظام فقط، وصاحب الطلب يلغي طلبه المعلّق وحده
assert.equal(setPermissionStatus(q2, "موافقة", EMP, O).ok, false); assert.equal(get(q2).status, "طلب");
assert.equal(setPermissionStatus(q2, "إلغاء", OTHER, O).ok, false);
assert.equal(setPermissionStatus("nope", "موافقة", HR, O).ok, false);
// لا تخطّي للمراحل ولا تكرار
assert.equal(setPermissionStatus(q2, "تم بالفعل", HR, O).ok, false);
assert.equal(setPermissionStatus(q2, "موافقة", HR, O).ok, true);
assert.deepEqual([get(q2).status, get(q2).statusBy], ["موافقة", "hr"]);
assert.equal(setPermissionStatus(q2, "موافقة", HR, O).ok, false);
assert.equal(setPermissionStatus(q2, "رفض", HR, O).ok, false);
assert.equal(setPermissionStatus(q2, "تم بالفعل", ADMIN, O).ok, true); assert.equal(get(q2).status, "تم بالفعل");
assert.equal(get(q2).deduction, 50);

// الرفض يُحرّر الرصيد: q1 (3 ساعات) مرفوض فيصير q2 كاملاً داخل الرصيد بلا خصم
assert.equal(setPermissionStatus(q1, "رفض", HR, O).ok, true);
assert.deepEqual([get(q1).status, get(q1).deduction, get(q1).excessHours], ["رفض", 0, 0]);
assert.deepEqual([get(q2).balanceBefore, get(q2).balanceAfter, get(q2).deduction, get(q2).excessHours], [4, 2, 0, 0]);
assert.deepEqual([octSum().totalHours, octSum().deduction], [2, 0]);
// المرفوض نهائي
assert.equal(setPermissionStatus(q1, "موافقة", HR, O).ok, false);
// صاحب الطلب يلغي طلبه المعلّق، والإلغاء بعد «تم بالفعل» للمعتمِد فقط
const q3 = add(oct({ hours: 1, enteredBy: "u" }));
assert.equal(setPermissionStatus(q3, "إلغاء", EMP, O).ok, true); assert.equal(get(q3).status, "إلغاء");
assert.equal(setPermissionStatus(q2, "إلغاء", EMP, O).ok, false);
assert.equal(setPermissionStatus(q2, "إلغاء", HR, O).ok, true); assert.equal(octSum().totalHours, 0);
// المأمورية تتبع نفس الدورة بلا أثر على الرصيد
const ms = add(oct({ permissionType: "مأمورية", hours: 5, details: "جهة" }));
assert.equal(setPermissionStatus(ms, "موافقة", HR, O).ok, true); assert.equal(get(ms).deduction, 0);
// الشهر ذو المسير المعتمد مقفل
const lk = add(oct({ hours: 1, permissionDate: "2026-09-10" })); locked = new Set(["2026-09"]);
assert.equal(setPermissionStatus(lk, "موافقة", HR, O).ok, false); assert.equal(get(lk).status, "طلب"); locked = new Set();
// جدول الانتقالات والتعديل
assert.deepEqual(allowedStatusTargets("طلب", true, false), ["موافقة", "رفض", "إلغاء"]);
assert.deepEqual(allowedStatusTargets("طلب", false, true), ["إلغاء"]);
assert.deepEqual(allowedStatusTargets("طلب", false, false), []);
assert.deepEqual(allowedStatusTargets("موافقة", true, false), ["تم بالفعل", "إلغاء"]);
assert.deepEqual(allowedStatusTargets("رفض", true, true), []); assert.deepEqual(allowedStatusTargets("حالة غريبة", true, true), []);
assert.equal(canEditPermission({ status: "طلب", enteredBy: "u" }, "u", false), true);
assert.equal(canEditPermission({ status: "طلب", enteredBy: "u" }, "x", false), false);
assert.equal(canEditPermission({ status: "موافقة", enteredBy: "u" }, "u", false), false);
assert.equal(canEditPermission({ status: "موافقة", enteredBy: "u" }, "hr", true), true);
assert.equal(canEditPermission({ status: "إلغاء", enteredBy: "u" }, "hr", true), false);

console.log("permissionLedger ok");

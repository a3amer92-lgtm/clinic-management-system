import assert from "node:assert/strict";
import test from "node:test";
import { approvedCount, defaultLeaveTypes, loadLeaveTypes, saveLeaveTypes } from "./leaveTypesStore.ts";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
};

test("الافتراضيات مطابقة للصورة ولا تُكتب تلقائياً", () => {
  const c = loadLeaveTypes();
  assert.equal(c.types.unpaid.paid, false);
  assert.equal(c.types.exams.available, false);
  assert.equal(c.types.bereavement.available, false);
  assert.equal(mem.size, 0);
});

test("الحفظ ثم الاسترجاع مع ضبط القيم المتناقضة", () => {
  const c = defaultLeaveTypes();
  c.types.sick = { available: true, paid: false, daysPerYear: 30, deductsAnnual: true };
  c.types.annual.available = false;
  c.approvalSteps = ["hr", "direct-manager"];
  assert.ok(saveLeaveTypes(c));
  const r = loadLeaveTypes();
  assert.deepEqual(r.types.sick, { available: true, paid: false, daysPerYear: 30, deductsAnnual: false });
  assert.equal(r.types.annual.available, true);
  assert.deepEqual(r.approvalSteps, ["hr", "direct-manager"]);
});

test("البيانات التالفة لا تكسر الشاشة", () => {
  mem.set("clinic.hr.leaveTypes.v1", "{oops");
  assert.deepEqual(loadLeaveTypes(), defaultLeaveTypes());
});

test("عدّ الإجازات المعتمدة لهذا العام فقط", () => {
  const l = [
    { leaveType: "أجازة مرضية", status: "موافقة", from: "2026-03-01" },
    { leaveType: "إجازة مرضية", status: "رفض", from: "2026-04-01" },
    { leaveType: "إجازة مرضية", status: "موافقة", from: "2025-04-01" },
  ];
  assert.equal(approvedCount(l, "إجازة مرضية", 2026), 1);
});

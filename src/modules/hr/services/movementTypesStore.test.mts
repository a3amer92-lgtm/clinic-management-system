import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.movementTypes.v1";
const M = await import("./movementTypesStore.ts");

// المرحلة الثانية: المخزن مرجع تاريخي للقراءة فقط — لا توجد دوال إدارة (إضافة/حفظ/حذف/بذر)
for (const gone of ["saveMovementTypes", "newMovementTypeId", "validateTypeName", "ensureStandardTypes"]) {
  assert.equal((M as Record<string, unknown>)[gone], undefined, `${gone} يجب ألا تبقى`);
}
assert.equal(M.KIND_LABEL.deduction, "خصم"); assert.equal(M.KIND_LABEL.addition, "إضافة");

// بلا قائمة محفوظة: نفس القيم التاريخية المبدئية، والقراءة لا تكتب شيئاً
mem.clear();
assert.deepEqual(M.listMovementTypes().map((t) => t.name), ["خصم جزاءات", "عجز عهدة", "مكافآت", "حوافز"]);
assert.equal(mem.has(KEY), false);

// القائمة المحفوظة سابقاً تُقرأ كما هي (حتى فارغة)، والعناصر الفاسدة تُتجاهل، والتالف يعود للمبدئي
mem.set(KEY, JSON.stringify([{ id: "x", name: "بدل راحة", kind: "addition" }, null, { id: "a", name: "ج", kind: "bad" }]));
assert.deepEqual(M.listMovementTypes(), [{ id: "x", name: "بدل راحة", kind: "addition" }]);
mem.set(KEY, "[]"); assert.deepEqual(M.listMovementTypes(), []);
mem.set(KEY, "not json"); assert.equal(M.listMovementTypes().length, 4);

// تصنيف حركة قديمة بالاسم، والمفتاح لا يُمسح ولا يتغير بالقراءة
const saved = JSON.stringify([{ id: "x", name: "بدل راحة", kind: "addition" }]);
mem.set(KEY, saved);
assert.equal(M.legacyKindOfName("بدل راحة"), "addition"); assert.equal(M.legacyKindOfName("غير موجود"), undefined);
assert.equal(mem.get(KEY), saved);
console.log("movementTypesStore (legacy read-only): all tests passed");

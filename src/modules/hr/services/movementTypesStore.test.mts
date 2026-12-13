import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.movementTypes.v1";
const { listMovementTypes, saveMovementTypes, validateTypeName, newMovementTypeId, KIND_LABEL } = await import("./movementTypesStore.ts");

// لم تُحفظ قائمة بعد: أنواع مبدئية (خصم وإضافة)، ولا يُكتب شيء في التخزين بمجرد القراءة
mem.clear();
const d = listMovementTypes();
assert.deepEqual(d.map((t) => t.name), ["خصم جزاءات", "عجز عهدة", "مكافآت", "حوافز"]);
assert.deepEqual(d.map((t) => t.kind), ["deduction", "deduction", "addition", "addition"]);
assert.equal(mem.has(KEY), false);
assert.equal(KIND_LABEL.deduction, "خصم"); assert.equal(KIND_LABEL.addition, "إضافة");

// بعد الحفظ تُحترم القائمة المحفوظة حتى لو فارغة (المستخدم حذف الكل)، والأنواع قابلة للتعديل
const list = [...d, { id: newMovementTypeId(), name: "بدل سكن", kind: "addition" as const }];
assert.equal(saveMovementTypes(list), true);
assert.equal(listMovementTypes().length, 5);
saveMovementTypes([]); assert.deepEqual(listMovementTypes(), []);

// عناصر فاسدة تُتجاهل، والتالف بالكامل يعود للمبدئي
mem.set(KEY, JSON.stringify([null, { id: "a", name: "ج", kind: "bad" }, { id: "b", name: "جيد", kind: "deduction" }]));
assert.deepEqual(listMovementTypes(), [{ id: "b", name: "جيد", kind: "deduction" }]);
mem.set(KEY, "not json"); assert.equal(listMovementTypes().length, 4);

// التحقق: فارغ، مكرر في نفس التصنيف (مسموح في تصنيف آخر)، وتجاهل النوع نفسه عند التعديل
const L = [{ id: "1", name: "خصم جزاءات", kind: "deduction" as const }, { id: "2", name: "مكافآت", kind: "addition" as const }];
assert.ok(validateTypeName(L, "   ", "deduction"));
assert.ok(validateTypeName(L, "خصم  جزاءات", "deduction"));            // مسافات زائدة تُطبَّع
assert.equal(validateTypeName(L, "خصم جزاءات", "addition"), null);
assert.equal(validateTypeName(L, "خصم جزاءات", "deduction", "1"), null);
assert.equal(validateTypeName(L, "نوع جديد", "deduction"), null);

// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal(saveMovementTypes(L), false);
console.log("movementTypesStore: all tests passed");

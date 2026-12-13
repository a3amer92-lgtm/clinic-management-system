import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const DK = "clinic.org.departments.v1", BK = "clinic.org.branches.v1";
const S = await import("./organizationStore.ts");
const D = (id: string, code: string, name: string, over: Record<string, unknown> = {}) => ({ id, code, name, branchId: "", active: true, ...over }) as any;

// لا بيانات افتراضية: لا أقسام ولا فروع، ولا يُكتب شيء بالقراءة
mem.clear(); assert.deepEqual(S.listDepartments(), []); assert.deepEqual(S.listBranches(), []); assert.equal(mem.size, 0);

// حفظ وقراءة: الترتيب والحقول كما هي
assert.equal(S.saveDepartments([D("a", "50", "المعمل", { active: false }), D("b", "60", "تمريض", { branchId: "br1", branchName: "الرئيسي" })]), true);
let l = S.listDepartments();
assert.deepEqual(l.map((d) => [d.id, d.code, d.name, d.active, d.branchId, d.branchName]), [["a", "50", "المعمل", false, "", undefined], ["b", "60", "تمريض", true, "br1", "الرئيسي"]]);

// الحفظ يُبقي الحقول الإضافية في السجلات الموجودة
mem.set(DK, JSON.stringify([{ id: "a", code: "50", name: "المعمل", active: true, futureField: "keep" }, null, { junk: 1 }]));
S.saveDepartments([D("a", "50", "المعمل المركزي")]);
const raw = JSON.parse(mem.get(DK)!); assert.equal(raw.length, 1); assert.equal(raw[0].futureField, "keep"); assert.equal(raw[0].name, "المعمل المركزي");

// الحذف: قسم واحد فقط، وبقية السجلات (حتى غير المفهومة) كما هي
mem.set(DK, JSON.stringify([D("a", "1", "أ"), null, D("b", "2", "ب"), { junk: 1 }]));
assert.equal(S.deleteDepartment("b"), true);
const after = JSON.parse(mem.get(DK)!); assert.equal(after.length, 3); assert.deepEqual(after.map((x: any) => x && x.id), ["a", null, undefined]);
assert.equal(S.deleteDepartment("nope"), true); assert.equal(JSON.parse(mem.get(DK)!).length, 3);

// قراءة آمنة
mem.set(DK, "bad"); assert.deepEqual(S.listDepartments(), []);
mem.set(DK, JSON.stringify({ a: 1 })); assert.deepEqual(S.listDepartments(), []);
mem.set(DK, JSON.stringify([null, 5, { id: "" }, { id: "x", code: 7, name: "س" }]));
assert.deepEqual(S.listDepartments().map((d) => [d.id, d.code, d.active]), [["x", "7", true]]);

// الفروع: تُقرأ من مفتاح شاشة الفروع المستقبلية وتُنقّى
mem.set(BK, JSON.stringify([{ id: "br1", name: "الرئيسي" }, { id: "br2", name: "  " }, null, { name: "بلا id" }]));
assert.deepEqual(S.listBranches(), [{ id: "br1", name: "الرئيسي" }]);
mem.set(BK, "bad"); assert.deepEqual(S.listBranches(), []);

// التحقق: مطلوب + فريد (أرقام عربية، همزات، تاء مربوطة، مسافات)
assert.deepEqual(S.validateDepartments([D("a", "50", "المعمل"), D("b", "60", "تمريض")]), {});
let e = S.validateDepartments([D("a", "", ""), D("b", "60", "تمريض")]);
assert.ok(e.a.code && e.a.name && !e.b);
e = S.validateDepartments([D("a", "50", "الإدارة الطبية"), D("b", "٥٠", "الادارة الطبيه")]);   // نفس الكود والاسم بعد التطبيع
assert.ok(e.a.code && e.b.code && e.a.name && e.b.name);
e = S.validateDepartments([D("a", "50", "أ"), D("b", " 5 0 ", "ب")]);                           // المسافات داخل الكود تُهمل
assert.ok(e.a.code && e.b.code && !e.a.name);
assert.equal(S.cleanCode(" 9 1 "), "91"); assert.equal(S.cleanName("  المطبخ    والفندقة "), "المطبخ والفندقة");

// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal(S.saveDepartments([D("a", "1", "أ")]), false); assert.equal(S.deleteDepartment("a"), false);
console.log("organizationStore: all tests passed");

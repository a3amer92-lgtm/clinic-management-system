import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { addEmployee, listEmployees, updateEmployee, newEmployeeId } = await import("./employeeDirectory.ts");
const { emptyCardData, loadCardData, saveCardData } = await import("./employeeCardStore.ts");
const L = await import("./employeeLinks.ts");
const EMP = "clinic.hr.employees.v1", CARDS = "clinic.hr.employeeCards.v1";

mem.clear();
// موظفون موجودون: «يحيى أحمد» بلا كارت، و«Ahmed Amer» بكارت
mem.set(EMP, JSON.stringify([
  { id: "emp_y", name: "يحيى أحمد", zkCode: "11", createdAt: "" },
  { id: "emp_a", name: "Ahmed Amer", zkCode: "12", createdAt: "" },
]));
const ahmedCard = { ...emptyCardData(), mobile: "0100", nationalId: "29001010101010" };
assert.equal(saveCardData("emp_a", ahmedCard), true);

// 1) الموظف بلا كارت يبقى موجوداً، والقراءة/التدقيق لا تنشئ كارتاً ولا موظفاً
const snap = () => [mem.get(EMP), mem.get(CARDS)].join("|");
const before = snap();
assert.equal(L.employeeHasCard("emp_y"), false);
assert.equal(L.getEmployeeCard("emp_y"), null);
assert.equal(loadCardData("emp_y").mobile, "");            // القيم الافتراضية للعرض فقط
assert.deepEqual(L.listEmployeesWithoutCard().map((e) => e.id), ["emp_y"]);
const a0 = L.auditEmployeeLinks();
assert.equal(snap(), before);                               // لا كتابة إطلاقاً
assert.equal(listEmployees().length, 2);
assert.deepEqual([a0.employees, a0.withCard, a0.withoutCard.map((x) => x.name)], [2, 1, ["يحيى أحمد"]]);
// 2) الموظف بكارت
assert.equal(L.employeeHasCard("emp_a"), true);
assert.equal(L.getEmployeeCard("emp_a")?.mobile, "0100");

// 3) منع التكرار: لا كارت ثانٍ ولا استبدال لموظف له كارت
const dupTry = L.createEmployeeCard("emp_a", { ...emptyCardData(), mobile: "999" });
assert.deepEqual([dupTry.ok, !dupTry.ok && dupTry.code], [false, "exists"]);
assert.equal(loadCardData("emp_a").mobile, "0100");
// موظف غير موجود: لا إنشاء كارت ولا موظف
const ghost = L.createEmployeeCard("emp_ghost");
assert.deepEqual([ghost.ok, !ghost.ok && ghost.code], [false, "no-employee"]);
assert.equal(L.saveEmployeeCard("emp_ghost", emptyCardData()).ok, false);
assert.deepEqual(Object.keys(JSON.parse(mem.get(CARDS)!)), ["emp_a"]);
assert.equal(listEmployees().length, 2);
// إنشاء كارت ليحيى مرة واحدة فقط، وبمعرّفه (لا باسمه)
assert.equal(L.createEmployeeCard("emp_y").ok, true);
assert.equal(L.createEmployeeCard("emp_y").ok, false);
assert.deepEqual(Object.keys(JSON.parse(mem.get(CARDS)!)).sort(), ["emp_a", "emp_y"]);
assert.equal(listEmployees().length, 2);
// الحفظ المتكرر يحدّث الكارت نفسه دون نسخة ثانية
assert.equal(L.saveEmployeeCard("emp_y", { ...emptyCardData(), mobile: "0111" }).ok, true);
assert.equal(L.saveEmployeeCard("emp_y", { ...emptyCardData(), mobile: "0122" }).ok, true);
assert.equal(Object.keys(JSON.parse(mem.get(CARDS)!)).length, 2);
assert.equal(loadCardData("emp_y").mobile, "0122");

// 4) الهوية بالمعرّف لا بالاسم: تغيير الاسم لا يقطع الكارت
assert.equal(updateEmployee("emp_a", { name: "أحمد عامر" }).ok, true);
assert.equal(L.getEmployeeCard("emp_a")?.mobile, "0100");

// 5) معرّفات فريدة حتى في الميلي ثانية نفسها (كانت تنتج المعرّف نفسه فيشترك موظفان في كارت)
const realNow = Date.now; Date.now = () => 1_800_000_000_000;
try {
  const e1 = addEmployee({ name: "س", zkCode: "21" }), e2 = addEmployee({ name: "ص", zkCode: "22" });
  assert.ok(e1.ok && e2.ok);
  if (e1.ok && e2.ok) assert.notEqual(e1.employee.id, e2.employee.id);
  assert.equal(newEmployeeId([{ id: "emp_x" }]).startsWith("emp_"), true);
} finally { Date.now = realNow; }
assert.equal(new Set(listEmployees().map((e) => e.id)).size, listEmployees().length);

// 6) التدقيق: بيانات مكررة/يتيمة تُرصد ولا يُدمج أو يُحذف شيء
mem.set(EMP, JSON.stringify([
  { id: "e1", name: "محمد  علي", zkCode: "1", createdAt: "" },
  { id: "e2", name: "محمد علي", zkCode: "2", createdAt: "" },
  { id: "e3", name: "آخر", zkCode: "2", createdAt: "" },
  { id: "e3", name: "آخر مكرر المعرّف", zkCode: "9", createdAt: "" },
]));
mem.set(CARDS, JSON.stringify({
  e1: { nationalId: "123" }, e2: { nationalId: "123" }, gone: { mobile: "1" },
}));
mem.set("clinic.hr.employeeProfiles.v1", JSON.stringify({ gone2: {} }));
const snapB = snap();
const au = L.auditEmployeeLinks();
assert.equal(snap(), snapB);
assert.deepEqual(au.orphanCards, ["gone"]);
assert.deepEqual(au.orphanProfiles, ["gone2"]);
assert.deepEqual(au.duplicateIds, ["e3"]);
assert.deepEqual(au.duplicateZkCodes.map((d) => [d.zkCode, d.ids]), [["2", ["e2", "e3"]]]);
assert.deepEqual(au.similarNames.map((d) => d.ids), [["e1", "e2"]]);
assert.deepEqual(au.sharedCardIdentifiers.map((d) => [d.field, d.value, d.ids]), [["nationalId", "123", ["e1", "e2"]]]);
assert.equal(listEmployees().length, 4);                     // لا دمج ولا حذف
console.log("employeeLinks: all tests passed");

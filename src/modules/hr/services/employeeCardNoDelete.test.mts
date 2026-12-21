import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { emptyCardData, loadCardData, hasCardData } = await import("./employeeCardStore.ts");
const store = await import("./employeeCardStore.ts");
const { addEmployee, deleteEmployee, listEmployees } = await import("./employeeDirectory.ts");
const L = await import("./employeeLinks.ts");
mem.clear();

// لا توجد أي دالة لحذف كارت
assert.equal((store as Record<string, unknown>).deleteCardData, undefined);

// موظف له كارت: الحذف مرفوض ولا يتغير شيء
const made = L.createEmployeeWithCard({ name: "أحمد", zkCode: "1", isDoctor: false }, { ...emptyCardData(), code: "1" });
assert.equal(made.ok, true);
const id = made.ok ? made.employee.id : "";
const before = [mem.get("clinic.hr.employees.v1"), mem.get("clinic.hr.employeeCards.v1")].join("|");
const r = deleteEmployee(id);
assert.equal(r.ok, false);
assert.match((r as { error: string }).error, /فعال/);
assert.equal([mem.get("clinic.hr.employees.v1"), mem.get("clinic.hr.employeeCards.v1")].join("|"), before);
assert.equal(listEmployees().some((e) => e.id === id), true);
assert.equal(hasCardData(id), true);

// الإيقاف يتم بإلغاء «فعال» فقط: يُحفظ ويُسترجع، والكارت والموظف باقيان
const card = loadCardData(id);
assert.equal(card.active, true);
assert.equal(L.saveEmployeeCard(id, { ...card, active: false }).ok, true);
assert.equal(loadCardData(id).active, false);
assert.equal(deleteEmployee(id).ok, false);
assert.equal(hasCardData(id), true);

// موظف بلا كارت: الحذف مسموح كما كان
const bare = addEmployee({ name: "بلا كارت", zkCode: "2", isDoctor: false });
assert.equal(bare.ok, true);
assert.equal(deleteEmployee(bare.ok ? bare.employee.id : "").ok, true);

console.log("employeeCardNoDelete: all tests passed");

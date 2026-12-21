import assert from "node:assert/strict";

const mem = new Map<string, string>();
let failKey: string | null = null; // يحاكي امتلاء التخزين لمفتاح معيّن
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { if (k === failKey) throw new Error("quota"); mem.set(k, v); },
  removeItem: (k: string) => void mem.delete(k),
};
const { listEmployees } = await import("./employeeDirectory.ts");
const { emptyCardData, loadCardData, saveCardData } = await import("./employeeCardStore.ts");
const L = await import("./employeeLinks.ts");
const EMP = "clinic.hr.employees.v1", CARDS = "clinic.hr.employeeCards.v1";
const snap = () => [mem.get(EMP), mem.get(CARDS)].join("|");

mem.clear();
mem.set(EMP, JSON.stringify([
  { id: "emp_y", name: "يحيى أحمد", zkCode: "11", createdAt: "" },
  { id: "emp_a", name: "Ahmed Amer", zkCode: "12", createdAt: "" },
  { id: "emp_m", name: "منى سعيد", zkCode: "13", createdAt: "" },
]));
saveCardData("emp_a", { ...emptyCardData(), code: "A-1", mobile: "0100" });
const ahmedBefore = JSON.stringify(JSON.parse(mem.get(CARDS)!).emp_a);

// ---- نافذة الاختيار: بحث بالاسم والكود، ويعرض من بلا كارت فقط ----
assert.deepEqual(L.searchEmployeesForCard("").withoutCard.map((e) => e.id), ["emp_y", "emp_m"]);
assert.deepEqual(L.searchEmployeesForCard("").withCard, []);                 // بلا نص بحث: لا يظهر من لديه كارت
assert.deepEqual(L.searchEmployeesForCard("يحيي").withoutCard.map((e) => e.id), ["emp_y"]); // تطبيع ى/ي
assert.deepEqual(L.searchEmployeesForCard("13").withoutCard.map((e) => e.id), ["emp_m"]);   // بالكود
const hasOne = L.searchEmployeesForCard("ahmed");                           // لديه كارت: تنبيه لا إنشاء
assert.deepEqual([hasOne.withoutCard.length, hasOne.withCard.map((e) => e.id)], [0, ["emp_a"]]);
assert.equal(snap().includes("emp_ghost"), false);

// ---- 2/3/4) كارت لموظف موجود: لا سجل جديد، وتُحمَّل بياناته الأساسية ----
const empsBefore = mem.get(EMP);
assert.equal(L.employeeHasCard("emp_y"), false);
const draftY = { ...loadCardData("emp_y"), mobile: "0111", salaryAmount: "5000" };
assert.equal(L.createEmployeeCard("emp_y", draftY).ok, true);
assert.equal(mem.get(EMP), empsBefore);                                     // سجل الموظفين لم يتغير إطلاقاً
assert.equal(listEmployees().length, 3);
assert.deepEqual(Object.keys(JSON.parse(mem.get(CARDS)!)).sort(), ["emp_a", "emp_y"]);  // المفتاح = Employee ID
assert.equal(L.employeeHasCard("emp_y"), true);

// ---- 7) إعادة الفتح: البيانات مستمرة ----
assert.equal(L.getEmployeeCard("emp_y")?.mobile, "0111");
assert.equal(loadCardData("emp_y").salaryAmount, "5000");
assert.deepEqual(L.listEmployeesWithoutCard().map((e) => e.id), ["emp_m"]);

// ---- 5) موظف لديه كارت: يُرفض، ولا يُستبدل كارته ----
const again = L.createEmployeeCard("emp_y", { ...emptyCardData(), mobile: "OVERWRITE" });
assert.deepEqual([again.ok, !again.ok && again.code], [false, "exists"]);
assert.equal(loadCardData("emp_y").mobile, "0111");

// ---- منع تكرار كود الكارت (الحقل code) ----
const dupCode = L.createEmployeeCard("emp_m", { ...emptyCardData(), code: " a-1 " });
assert.deepEqual([dupCode.ok, !dupCode.ok && dupCode.code], [false, "code-taken"]);
assert.equal(L.employeeHasCard("emp_m"), false);
assert.equal(L.findCardByCode("A-1"), "emp_a");
assert.equal(L.findCardByCode("A-1", "emp_a"), null);
assert.equal(L.findCardByCode("  "), null);

// ---- 6) الإلغاء: عدم استدعاء الحفظ = لا كتابة؛ والفشل لا يترك شيئاً ----
const s0 = snap();
L.searchEmployeesForCard("منى"); L.listEmployeesWithoutCard(); loadCardData("emp_m");
assert.equal(snap(), s0);

// ---- 1) موظف جديد + كارت بمعرّف مستقل ----
const n = L.createEmployeeWithCard({ name: "سارة علي", zkCode: "20", isDoctor: false }, { ...emptyCardData(), code: "N-1", mobile: "0122" });
assert.equal(n.ok, true);
const newId = n.ok ? n.employee.id : "";
assert.ok(newId && !["emp_y", "emp_a", "emp_m"].includes(newId));
assert.equal(listEmployees().length, 4);
assert.equal(L.getEmployeeCard(newId)?.mobile, "0122");
assert.ok(Object.hasOwn(JSON.parse(mem.get(CARDS)!), newId));

// منع التكرار في المسار الجديد: كود ZK مكرر، اسم فارغ، كود كارت مكرر — دون أي كتابة
const s1 = snap();
const r1 = L.createEmployeeWithCard({ name: "شخص", zkCode: "20" }, emptyCardData());
assert.deepEqual([r1.ok, !r1.ok && r1.field], [false, "zkCode"]);
const r2 = L.createEmployeeWithCard({ name: " ", zkCode: "21" }, emptyCardData());
assert.deepEqual([r2.ok, !r2.ok && r2.field], [false, "name"]);
const r3 = L.createEmployeeWithCard({ name: "شخص", zkCode: "" }, emptyCardData());
assert.deepEqual([r3.ok, !r3.ok && r3.field], [false, "zkCode"]);
const r4 = L.createEmployeeWithCard({ name: "شخص", zkCode: "22" }, { ...emptyCardData(), code: "N-1" });
assert.deepEqual([r4.ok, !r4.ok && r4.field], [false, "code"]);
assert.equal(snap(), s1);

// فشل حفظ الكارت بعد إنشاء الموظف: يُتراجع عن الموظف (لا سجل بلا كارت بالخطأ)
failKey = CARDS;
const r5 = L.createEmployeeWithCard({ name: "فاشل", zkCode: "30" }, emptyCardData());
failKey = null;
assert.equal(r5.ok, false);
assert.equal(snap(), s1);
assert.equal(listEmployees().some((e) => e.name === "فاشل"), false);

// فشل حفظ كارت لموظف موجود: لا كارت ولا تغيير في الموظفين
failKey = CARDS;
const r6 = L.createEmployeeCard("emp_m");
failKey = null;
assert.deepEqual([r6.ok, !r6.ok && r6.code], [false, "storage"]);
assert.equal(snap(), s1);

// ---- 8) الكروت الحالية لم تتأثر، والتدقيق سليم ----
assert.equal(JSON.stringify(JSON.parse(mem.get(CARDS)!).emp_a), ahmedBefore);
const audit = L.auditEmployeeLinks();
assert.deepEqual([audit.employees, audit.withCard, audit.orphanCards, audit.duplicateZkCodes, audit.sharedCardIdentifiers],
  [4, 3, [], [], []]);
assert.deepEqual(audit.withoutCard.map((x) => x.id), ["emp_m"]);

console.log("employeeCardCreation: ok");

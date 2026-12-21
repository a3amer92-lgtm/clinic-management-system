import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { emptyCardData } = await import("./employeeCardStore.ts");
const L = await import("./employeeLinks.ts");
const { REQUIRED_CARD_FIELDS, missingRequiredFields } = await import("./employeeCardRequired.ts");
mem.clear();

// ---- الكود التسلسلي ----
assert.equal(L.nextCardCode(), "1");                                   // لا كروت
const mk = (name: string, zkCode: string, code: string) => {
  const r = L.createEmployeeWithCard({ name, zkCode, isDoctor: false }, { ...emptyCardData(), code });
  assert.equal(r.ok, true); return r.ok ? r.employee : null!;
};
const ahmed = mk("أحمد عامر", "9", L.nextCardCode());                 // يأخذ 1
assert.equal(L.nextCardCode(), "2");
const mona = mk("منى سعيد", "13", L.nextCardCode());                   // يأخذ 2
mk("Sara Ali", "21", "A-77");                                          // كود نصي لا يدخل في التسلسل
assert.equal(L.nextCardCode(), "3");
mk("يحيى", "30", "007");                                               // أصفار بادئة تُقرأ رقماً
assert.equal(L.nextCardCode(), "8");
// كودان مكرران مرفوضان كما كان (التفرد محفوظ)
const dup = L.createEmployeeWithCard({ name: "مكرر", zkCode: "99", isDoctor: false }, { ...emptyCardData(), code: "2" });
assert.equal(dup.ok, false);

// ---- البحث ----
const ids = (q: string) => L.searchEmployeeCards(q).map((h) => h.employee.name);
assert.equal(L.searchEmployeeCards("").length, 4);                     // بلا نص: الكل
assert.deepEqual(ids("احمد"), ["أحمد عامر"]);                          // تطبيع الهمزة
assert.deepEqual(ids("sara"), ["Sara Ali"]);                            // بلا حساسية لحالة الأحرف
assert.deepEqual(ids("13"), ["منى سعيد"]);                              // بكود ZK
assert.deepEqual(ids("a-77"), ["Sara Ali"]);                            // بكود الكارت
assert.deepEqual(ids("zzz"), []);
const exactFirst = L.searchEmployeeCards("1").map((h) => h.employee.name);  // «1» تطابق تام لكود أحمد قبل ZK 13/21 الجزئية
assert.equal(exactFirst[0], "أحمد عامر");
const hit = L.searchEmployeeCards("9")[0];
assert.equal(hit.employee.id, ahmed.id); assert.equal(hit.cardCode, "1"); assert.equal(hit.hasCard, true);
assert.equal(L.searchEmployeeCards("منى")[0].employee.id, mona.id);
// موظف بلا كارت يظهر في البحث بحالة «بدون كارت»
const { addEmployee } = await import("./employeeDirectory.ts");
const bare = addEmployee({ name: "بلا كارت", zkCode: "55", isDoctor: false });
assert.equal(bare.ok, true);
const bareHit = L.searchEmployeeCards("بلا كارت")[0];
assert.equal(bareHit.hasCard, false); assert.equal(bareHit.cardCode, "");

// ---- البيانات الأساسية المطلوبة ----
const empty = missingRequiredFields({});
assert.equal(empty.length, REQUIRED_CARD_FIELDS.length);
assert.deepEqual(empty.map((m) => m.label).slice(0, 3), ["الكود", "الاسم", "العنوان"]);
const full: Record<string, string> = Object.fromEntries(REQUIRED_CARD_FIELDS.map((f) => [f.key, "x"]));
assert.deepEqual(missingRequiredFields(full), []);
assert.deepEqual(missingRequiredFields({ ...full, mobile: "   " }).map((m) => m.key), ["mobile"]); // المسافات فقط = فارغ
assert.deepEqual(missingRequiredFields({ ...full, unit: "", salarySystemId: "" }).map((m) => m.key), ["unit", "salarySystemId"]);

console.log("employeeCardSearchRequired: all tests passed");

import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const LIST = "clinic.hr.permissionSystems.v1", SEL = "clinic.hr.permissionSystem.v1";
const S = await import("./permissionSystemsStore.ts");

// القائمة المبدئية بنفس الأسماء والترتيب والأعداد، ولا يُكتب شيء بمجرد القراءة
mem.clear();
const d = S.listPermissionSystems();
assert.deepEqual(d.map((s) => [s.name, s.monthlyCount]), [
  ["إذن واحد شهرياً لمدة ساعتين", 0], ["إذن واحد شهرياً لمدة 4 ساعات", 0], ["إذن واحد شهرياً لمدة 6 ساعات", 0],
  ["إذنان شهرياً مدة الإذن ساعة واحدة", 0], ["4 أذونات شهرياً مدة الإذن ساعة واحدة", 4], ["لا يوجد", 0], ["إذنان شهرياً مدة الإذن ساعتين", 0],
]);
assert.equal(new Set(d.map((s) => s.id)).size, 7); assert.equal(mem.has(LIST), false);
// تعديل نسخة المبدئي لا يلوّث الثوابت
d[0].name = "x"; assert.equal(S.listPermissionSystems()[0].name, "إذن واحد شهرياً لمدة ساعتين");

// لا اعتماد افتراضي
assert.equal(S.getSelectedPermissionSystemId(), null);

// إضافة + تعديل + حفظ: تبقى القائمة كاملة بترتيبها
const list = S.listPermissionSystems();
const added = { id: S.newPermissionSystemId(), name: "3 أذونات شهرياً", monthlyCount: 3 };
list[1] = { ...list[1], name: "إذن واحد شهرياً لمدة 3 ساعات", monthlyCount: 1 };
assert.equal(S.savePermissionSystems([...list, added]), true);
const re = S.listPermissionSystems();
assert.equal(re.length, 8); assert.equal(re[1].name, "إذن واحد شهرياً لمدة 3 ساعات"); assert.equal(re[1].id, "once-4h"); assert.deepEqual(re[7], added);

// الاعتماد: واحد فقط، يستبدل السابق، ويقبل الأنظمة المضافة
assert.equal(S.saveSelectedPermissionSystem(added.id), true); assert.equal(S.getSelectedPermissionSystemId(), added.id);
assert.equal(S.saveSelectedPermissionSystem("four-1h"), true); assert.equal(S.getSelectedPermissionSystemId(), "four-1h");
assert.deepEqual(JSON.parse(mem.get(SEL)!), { selectedId: "four-1h" });
assert.equal(S.saveSelectedPermissionSystem("nope"), false); assert.equal(S.getSelectedPermissionSystemId(), "four-1h");

// الاسم لا يغيّر الاعتماد (المعرّف ثابت)
const renamed = S.listPermissionSystems().map((s) => (s.id === "four-1h" ? { ...s, name: "اسم جديد" } : s));
S.savePermissionSystems(renamed); assert.equal(S.getSelectedPermissionSystemId(), "four-1h");

// حذف النظام المعتمد: لا يبقى معتمداً، ولا تتأثر بقية الأنظمة
S.savePermissionSystems(renamed.filter((s) => s.id !== "four-1h"));
assert.equal(S.getSelectedPermissionSystemId(), null); assert.equal(S.listPermissionSystems().length, 7);
S.saveSelectedPermissionSystem("none"); S.clearSelectedPermissionSystem(); assert.equal(S.getSelectedPermissionSystemId(), null); assert.equal(mem.has(SEL), false);

// القائمة الفارغة المحفوظة تُحترم (لا تعود للمبدئي)
S.savePermissionSystems([]); assert.deepEqual(S.listPermissionSystems(), []);

// عناصر فاسدة تُتجاهل، والأعداد غير الصحيحة تصير 0، والتالف بالكامل يعود للمبدئي
mem.set(LIST, JSON.stringify([null, { id: "", name: "x" }, { id: "a", name: "ج", monthlyCount: "7" }, { id: "b", name: "د", monthlyCount: -3 }, { id: "c", name: "هـ", monthlyCount: "abc" }]));
assert.deepEqual(S.listPermissionSystems().map((s) => [s.id, s.monthlyCount]), [["a", 7], ["b", 0], ["c", 0]]);
mem.set(LIST, "bad"); assert.equal(S.listPermissionSystems().length, 7);
mem.set(SEL, "bad"); assert.equal(S.getSelectedPermissionSystemId(), null);

// التحقق من الاسم
const L = [{ id: "1", name: "إذن شهري", monthlyCount: 1 }];
assert.ok(S.validatePermissionSystemName(L, "   "));
assert.ok(S.validatePermissionSystemName(L, "إذن   شهري"));          // تكرار بعد تطبيع المسافات
assert.equal(S.validatePermissionSystemName(L, "إذن شهري", "1"), null); // نفس النظام عند التعديل
assert.equal(S.validatePermissionSystemName(L, "نظام آخر"), null);
assert.equal(S.cleanPermissionSystemName("  أ    ب  "), "أ ب");

// عدد ساعات الإذن الواحد: يُحفظ ويُقرأ، والأنظمة القديمة بلا ساعات تبقى بلا ساعات (لا تُشتق من الاسم)، والقيم الفاسدة تُتجاهل
S.savePermissionSystems([{ id: "h1", name: "أ", monthlyCount: 4, permissionHours: 2 }, { id: "h2", name: "ب", monthlyCount: 1 }]);
assert.deepEqual(S.listPermissionSystems(), [{ id: "h1", name: "أ", monthlyCount: 4, permissionHours: 2 }, { id: "h2", name: "ب", monthlyCount: 1 }]);
mem.set(LIST, JSON.stringify([{ id: "a", name: "ج", monthlyCount: 2, permissionHours: "1.5" }, { id: "b", name: "د", monthlyCount: 2, permissionHours: -1 }, { id: "c", name: "هـ", monthlyCount: 2, permissionHours: 99 }, { id: "d", name: "و", monthlyCount: 2, permissionHours: "x" }]));
assert.deepEqual(S.listPermissionSystems().map((s) => s.permissionHours), [1.5, undefined, undefined, undefined]);
assert.equal(S.cleanPermissionHours("0"), 0); assert.equal(S.cleanPermissionHours(""), undefined); assert.equal(S.cleanPermissionHours(2.345), 2.35);
// حفظ اسم/عدد لا يمسّ الساعات
{ const l = [{ id: "z", name: "ن", monthlyCount: 4, permissionHours: 1 }]; S.savePermissionSystems(l.map((x) => ({ ...x, monthlyCount: 5 }))); assert.equal(S.listPermissionSystems()[0].permissionHours, 1); }

// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal(S.savePermissionSystems(L), false); assert.equal(S.saveSelectedPermissionSystem("1"), false);
console.log("permissionSystemsStore: all tests passed");

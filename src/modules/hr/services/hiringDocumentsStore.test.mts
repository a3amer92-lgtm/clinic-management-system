import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.hiringDocuments.v1";
const S = await import("./hiringDocumentsStore.ts");

// القراءة لا تكتب شيئاً، وتعرض القائمة المعتمدة (12 مسوغاً) بحالات تفعيلها
mem.clear();
let l = S.listHiringDocuments();
assert.equal(l.length, 12); assert.equal(mem.size, 0);
assert.deepEqual(l.map((d) => d.code), ["1", "2", "3", "4", "5", "21", "22", "23", "24", "25", "30", "32"]);
assert.deepEqual(l.filter((d) => !d.active).map((d) => d.code), ["3", "5", "23", "32"]);

// إضافة: تظهر مباشرة وتحفظ مع بقية المسوغات
let r = S.addHiringDocument({ code: " ٦ ", name: "  صورة   شخصية " });
assert.ok(r.ok); l = S.listHiringDocuments();
assert.equal(l.length, 13); assert.equal(l[5].code, "6"); assert.equal(l[5].name, "صورة شخصية");

// تكرار الكود ممنوع (حتى بالأرقام العربية) ولا يُكتب شيء
const before = mem.get(KEY);
r = S.addHiringDocument({ code: "٢١", name: "أي اسم" });
assert.ok(!r.ok && r.errors.code); assert.equal(mem.get(KEY), before);
r = S.addHiringDocument({ code: "", name: "" });
assert.ok(!r.ok && r.errors.code && r.errors.name);

// التفعيل مستقل: يغيّر مسوغاً واحداً فقط
assert.ok(S.setHiringDocumentActive("hd_seed_3", true));
l = S.listHiringDocuments();
assert.equal(l.find((d) => d.code === "3")!.active, true);
assert.equal(l.filter((d) => !d.active).length, 3);

// حذف واحد وعدة مسوغات: المحدد فقط
let d = S.deleteHiringDocuments(["hd_seed_1"]);
assert.equal(d.deleted.length, 1); assert.equal(S.listHiringDocuments().length, 12);
d = S.deleteHiringDocuments(["hd_seed_2", "hd_seed_4", "nope"]);
assert.deepEqual(d.deleted.map((x) => x.code), ["2", "4"]);
l = S.listHiringDocuments(); assert.equal(l.length, 10);
assert.ok(l.some((x) => x.code === "5") && l.some((x) => x.code === "32"));
d = S.deleteHiringDocuments([]); assert.equal(d.deleted.length, 0); assert.equal(S.listHiringDocuments().length, 10);

// حذف الكل لا يعيد القائمة الأولية
S.deleteHiringDocuments(l.map((x) => x.id));
assert.deepEqual(S.listHiringDocuments(), []);

// مسوغ مستخدم في ملف موظف لا يُحذف
mem.clear();
mem.set("clinic.hr.employeeProfiles.v1", JSON.stringify({ e1: { hiringDocumentIds: ["hd_seed_22"] } }));
mem.set("clinic.hr.employees.v1", JSON.stringify([{ id: "e1", name: "x", zkCode: "1" }]));
d = S.deleteHiringDocuments(["hd_seed_22", "hd_seed_25"]);
console.log("usage:", S.hiringDocumentUsage("hd_seed_22"));
assert.deepEqual(d.deleted.map((x) => x.code), ["25"]); assert.deepEqual(d.blocked.map((b) => b.doc.code), ["22"]);
console.log("hiringDocumentsStore ok");

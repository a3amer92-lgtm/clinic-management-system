import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { CARD_LINE_REASONS, emptyCardData, loadCardData, saveCardData } = await import("./employeeCardStore.ts");

// البنود الـ11 بنفس الترتيب، فعّالة ومبلغها صفر، بلا بيانات تجريبية
const blank = emptyCardData();
assert.equal(blank.lines.length, 11);
assert.deepEqual(blank.lines.map((l) => l.reason), [...CARD_LINE_REASONS]);
assert.ok(blank.lines.every((l) => l.amount === "0.00" && l.checked));

// الحفظ والاسترجاع لكل موظف باستقلال
const a = emptyCardData(), b = emptyCardData();
a.lines[0] = { ...a.lines[0], amount: "3,000.00" };
a.lines[1] = { ...a.lines[1], amount: "1.00", checked: false };
b.lines[7] = { ...b.lines[7], amount: "250.00" };
assert.equal(saveCardData("emp-a", a), true);
assert.equal(saveCardData("emp-b", b), true);
const ra = loadCardData("emp-a"), rb = loadCardData("emp-b");
assert.deepEqual(ra.lines.map((l) => [l.amount, l.checked]).slice(0, 2), [["3,000.00", true], ["1.00", false]]);
assert.equal(ra.lines[7].amount, "0.00");
assert.equal(rb.lines[7].amount, "250.00");
assert.equal(rb.lines[0].amount, "0.00");

// موظف لم يُحفظ له كارت: قيم افتراضية فقط، ولا يتأثر بغيره
assert.ok(loadCardData("emp-new").lines.every((l) => l.amount === "0.00" && l.checked));

// كارت قديم محفوظ بدون بنود: يُعرض بالقيم الافتراضية دون فقد باقي بيانات الكارت
mem.set("clinic.hr.employeeCards.v1", JSON.stringify({ old: { mobile: "0100" } }));
const old = loadCardData("old");
assert.equal(old.mobile, "0100"); assert.equal(old.lines.length, 11);
console.log("ok");

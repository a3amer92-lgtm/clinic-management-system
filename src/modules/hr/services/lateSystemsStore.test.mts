import assert from "node:assert/strict";

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
const m = await import("./lateSystemsStore.ts");

const row = (count: number, f3 = 3, f4 = 3) => ({ id: `r${count}`, count, method: "minutes" as const, grace: 0, f1: 1, f2: 2, f3, f4 });
const a = { id: "a", name: "أساسي", graceMinutes: 15, tier1: 30, tier2: 60, tier3: 120, rows: [row(1), row(2, 2.5, 3.5)] };
const b = { ...a, id: "b", name: "آخر", rows: [row(1, 5, 4)] };

// أمثلة المهمة
for (const [actual, counted, tier] of [[10, 0, 0], [15, 0, 0], [16, 1, 1], [30, 15, 1], [50, 35, 2], [80, 65, 3], [180, 165, 4]])
  { const r = m.calcLate(a, actual, 1)!; assert.deepEqual([r.counted, r.tier], [counted, tier]); }
// حدود الشرائح
assert.deepEqual([30, 31, 60, 61, 120, 121].map((n) => m.tierOf(n, a)), [1, 2, 2, 3, 3, 4]);
assert.equal(m.calcLate(a, 180, 1)!.units, 495); // 120×3 + 45×3
// مثال التصحيح: حد الثالثة 120، معاملها 2.5، والرابعة 3 (السماح 15)
for (const [counted, units] of [[119, 297.5], [120, 300], [121, 303], [130, 330], [150, 390]])
  assert.equal(m.calcLate({ ...a, rows: [row(1, 2.5, 3)] }, counted + a.graceMinutes, 1)!.units, units, `counted ${counted}`);
// لا انخفاض مع زيادة التأخير عندما لا تتناقص المعاملات
let last = 0;
for (let n = 0; n <= 400; n++) { const u = m.calcLate(a, n, 1)!.units; assert.ok(u >= last, `drop at ${n}`); last = u; }
assert.equal(m.calcLate(a, 135, 2)!.units, 300); // 120 × 2.5
assert.equal(m.calcLate(a, 180, 9), null);
assert.equal(m.calcLate(b, 135, 1)!.units, 600); // استقلال المعاملات

const sys = { name: "x", graceMinutes: "0", tier1: "٣٠", tier2: "60", tier3: "120" };
assert.ok("data" in m.validateSystem(sys, []));
for (const bad of [{ name: " " }, { graceMinutes: "-1" }, { tier1: "0" }, { tier1: "60" }, { tier3: "60" }, { tier2: "abc" }, { tier2: "45.5" }])
  assert.ok("error" in m.validateSystem({ ...sys, ...bad }, []), JSON.stringify(bad));
const v = { count: "3", grace: "0", f1: "1", f2: "2", f3: "2.5", f4: "3.5" };
assert.ok("data" in m.validateRow(v, a.rows));
for (const bad of [{ count: "1" }, { count: "0" }, { f1: "-2" }, { f4: "" }, { f2: "x" }])
  assert.ok("error" in m.validateRow({ ...v, ...bad }, a.rows), JSON.stringify(bad));

// قيم عشوائية: لا يعتمد الحساب على أي رقم ثابت
const int = (max: number) => 1 + Math.floor(Math.random() * max);
for (let i = 0; i < 500; i++) {
  const g = int(90) - 1, t1 = int(100), t2 = t1 + int(100), t3 = t2 + int(100), count = int(50);
  const f = [int(20) / 2, int(20) / 2, int(20) / 2, int(20) / 2];
  const s = { id: "z", name: "z", graceMinutes: g, tier1: t1, tier2: t2, tier3: t3, rows: [{ id: "r", count, method: "minutes" as const, grace: 0, f1: f[0], f2: f[1], f3: f[2], f4: f[3] }] };
  const c = int(t3 + 200);
  const expected = c <= t1 ? c * f[0] : c <= t2 ? c * f[1] : c <= t3 ? c * f[2] : t3 * f[2] + (c - t3) * f[3];
  assert.equal(m.calcLate(s, g + c, count)!.units, expected);
}
// تعديل الإعدادات المحفوظة ينعكس على الحساب التالي
m.saveLateSystems([a]);
const before = m.calcLate(m.listLateSystems()[0], 180, 1)!.units;
m.saveLateSystems([{ ...a, graceMinutes: 0, tier3: 90, rows: [row(1, 4, 7)] }]);
assert.notEqual(m.calcLate(m.listLateSystems()[0], 180, 1)!.units, before);
assert.equal(m.calcLate(m.listLateSystems()[0], 180, 1)!.units, 90 * 4 + 90 * 7);

// صف بالشيفت: المعامل هو عدد الشيفتات
const sh = { ...a, rows: [{ ...row(1, 2, 3), method: "shift" as const }] };
assert.deepEqual([10, 50, 135, 136, 400].map((n) => m.calcLate(sh, n, 1)!.units), [0, 2, 2, 3, 3]);

assert.equal(m.saveLateSystems([a, b]), true);
assert.deepEqual(m.listLateSystems(), [a, b]);
mem.set("clinic.hr.lateSystems.v1", "bad"); assert.deepEqual(m.listLateSystems(), []);
console.log("lateSystemsStore: all tests passed");

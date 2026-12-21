import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const KEY = "clinic.hr.movements.v1";
const { listMovements, filterMovements, convertApprovedToDone, upsertMovement, movementTotal, nowLocalIso, newMovementId } = await import("./movementsStore.ts");

const rec = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  id, enteredAt: "2026-12-03T20:17", enteredBy: "10", type: "أوفرتايم", eventDate: "2026-12-01", employeeId: "e1",
  shift: "الصباحية", unit: 1, quantity: 1, total: 1, status, notes: "", source: "Vision", ...over,
});
const F = { type: "", employeeId: "", source: "", basis: "event" as "event" | "entry", from: "", to: "" };

// 1) لا توجد بيانات تلقائية، وبيانات تالفة لا تكسر القراءة.
mem.clear();
assert.deepEqual(listMovements(), []);
mem.set(KEY, "not json"); assert.deepEqual(listMovements(), []);
mem.set(KEY, JSON.stringify({ a: 1 })); assert.deepEqual(listMovements(), []);

// 2) القراءة تتجاهل الحالات غير المعروفة والعناصر الفاسدة.
mem.set(KEY, JSON.stringify([rec("1", "طلب"), rec("2", "حالة غريبة"), null, 5, rec("3", "موافقة")]));
assert.deepEqual(listMovements().map((m) => m.id), ["1", "3"]);

// 3) التصفية: النوع/الموظف/بواسطة، ونطاق التاريخ حسب الأساس المختار، وحدود شاملة.
const list = [
  rec("a", "طلب", { type: "حوافز", employeeId: "e1", source: "Vision", enteredAt: "2026-12-03T08:00", eventDate: "2026-11-30" }),
  rec("b", "رفض", { type: "أوفرتايم", employeeId: "e2", source: "Manual", enteredAt: "2026-12-05T08:00", eventDate: "2026-12-05" }),
  rec("c", "إلغاء", { type: "أوفرتايم", employeeId: "e1", source: "Vision", enteredAt: "2026-12-10T23:59", eventDate: "2026-12-10" }),
];
mem.set(KEY, JSON.stringify(list));
const all = listMovements();
const ids = (f: Partial<typeof F>) => filterMovements(all, { ...F, ...f }).map((m) => m.id);
assert.deepEqual(ids({}), ["a", "b", "c"]);
assert.deepEqual(ids({ type: "أوفرتايم" }), ["b", "c"]);
assert.deepEqual(ids({ employeeId: "e1" }), ["a", "c"]);
assert.deepEqual(ids({ source: "Manual" }), ["b"]);
assert.deepEqual(ids({ basis: "event", from: "2026-12-01", to: "2026-12-10" }), ["b", "c"]);
assert.deepEqual(ids({ basis: "entry", from: "2026-12-01", to: "2026-12-10" }), ["a", "b", "c"]); // الحد شامل حتى 23:59
assert.deepEqual(ids({ basis: "entry", from: "2026-12-04", to: "2026-12-09" }), ["b"]);

// 4) التحويل: «موافقة» ضمن المعرّفات فقط، دون المساس بباقي الحالات أو السجلات الغريبة.
const raw = [rec("1", "موافقة"), rec("2", "موافقة"), rec("3", "طلب"), rec("4", "حالة غريبة"), null, rec("5", "موافقة", { extra: "keep" })];
mem.set(KEY, JSON.stringify(raw));
assert.equal(convertApprovedToDone(new Set(["1", "5", "3", "4"])), 2); // 3 و4 ليستا «موافقة»
const after = JSON.parse(mem.get(KEY)!);
assert.equal(after.length, raw.length);
assert.deepEqual(after.map((r: any) => r && r.status), ["تم بالفعل", "موافقة", "طلب", "حالة غريبة", null, "تم بالفعل"]);
assert.equal(after[5].extra, "keep");
assert.equal(convertApprovedToDone(new Set()), 0);
assert.equal(convertApprovedToDone(new Set(["1"])), 0); // 1 صارت «تم بالفعل»

// 5) لا يكتب شيئاً عند عدم وجود تغيير.
mem.delete(KEY);
assert.equal(convertApprovedToDone(new Set(["x"])), 0);
assert.equal(mem.has(KEY), false);

/* ====== إضافة/تعديل الحركات ====== */
assert.equal(movementTotal(5, 1), 5); assert.equal(movementTotal(2.5, 3), 7.5); assert.equal(movementTotal(0.1, 3), 0.3);
assert.match(nowLocalIso(new Date(2026, 11, 8, 9, 5)), /^2026-12-08T09:05$/);
assert.notEqual(newMovementId(), newMovementId());

mem.clear();
const mv = (id: string, over: Record<string, unknown> = {}) => ({ ...rec(id, "طلب"), kind: "deduction", ...over }) as any;
// جديد
assert.equal(upsertMovement(mv("n1", { notes: "أ" })), true);
assert.equal(JSON.parse(mem.get(KEY)!).length, 1);
// حفظ نفس النموذج مرتين لا يكرر
upsertMovement(mv("n1", { notes: "أ" })); upsertMovement(mv("n1", { notes: "أ" }));
assert.equal(JSON.parse(mem.get(KEY)!).length, 1);
// تعديل يغيّر نفس السجل فقط ويبقي الحقول غير المعروفة
mem.set(KEY, JSON.stringify([null, { ...rec("old", "طلب"), legacyField: "keep" }, rec("x", "موافقة")]));
upsertMovement(mv("old", { status: "إلغاء", notes: "ملغاة" }));
const afterEdit = JSON.parse(mem.get(KEY)!);
assert.equal(afterEdit.length, 3); assert.equal(afterEdit[0], null);
assert.equal(afterEdit[1].status, "إلغاء"); assert.equal(afterEdit[1].notes, "ملغاة"); assert.equal(afterEdit[1].legacyField, "keep");
assert.equal(afterEdit[2].status, "موافقة");
// إضافة بعد سجلات قديمة لا تمس ما قبلها
upsertMovement(mv("new2"));
assert.equal(JSON.parse(mem.get(KEY)!).length, 4);
assert.equal(listMovements().find((m) => m.id === "new2")?.kind, "deduction");
// فشل التخزين
(globalThis as any).localStorage.setItem = () => { throw new Error("quota"); };
assert.equal(upsertMovement(mv("fail")), false);
// مرجع البند: يُقرأ ويُحفظ، ويغيب (undefined) في السجلات القديمة دون تغييرها
(globalThis as any).localStorage.setItem = (k: string, v: string) => void mem.set(k, v);
upsertMovement(mv("lnk", { itemId: "pi_x", itemCode: 105, type: "بدل انتقال", kind: "addition" }));
const lnk = listMovements().find((m) => m.id === "lnk")!;
assert.deepEqual([lnk.itemId, lnk.itemCode], ["pi_x", 105]);
assert.equal(listMovements().find((m) => m.id === "old")?.itemId, undefined);
console.log("movementsStore: all tests passed");

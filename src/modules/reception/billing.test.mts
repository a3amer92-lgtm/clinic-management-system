import assert from "node:assert/strict";
import { addService, allocatePaid, calcLine, calcTotals, isSettled, lineFromService, paymentsStillCovered, validatePayment } from "./modules/reception/billing.ts";
import { EMPTY_DRAFT, type CatalogService } from "./shared/data/servicesCatalog.ts";

const svc = (o: Partial<CatalogService>): CatalogService => ({ ...EMPTY_DRAFT, id: "s" + o.code, categoryPrices: {}, createdAt: "", ...o } as CatalogService);
const consult = svc({ code: "1", name: "كشف", basePrice: 400 });
const lab = svc({ code: "2", name: "تحليل", basePrice: 150, vatPct: 14 });
const open = svc({ code: "3", name: "مفتوحة", basePrice: 100, priceNature: "open" });
const pay = (amount: number, i = 0) => ({ id: "p" + i, amount, at: "", by: "u", method: "cash" as const });
const pct20 = { id: "c1", name: "شركة أ", patientShareType: "percent" as const, patientShareValue: 20 };
const val50 = { id: "c2", name: "شركة ب", patientShareType: "value" as const, patientShareValue: 50 };

// 1) إضافة خدمة تحدّث الإجمالي
let lines = addService([], consult);
let t = calcTotals(lines, [], null);
assert.equal(t.gross, 400); assert.equal(t.due, 400); assert.equal(t.patientShare, 400); assert.equal(t.contractShare, 0); assert.equal(t.remaining, 400);
// 2) أكثر من خدمة (مع VAT 14% على التحليل)
lines = addService(lines, lab); t = calcTotals(lines, [], null);
assert.equal(t.gross, 550); assert.equal(t.vat, 21); assert.equal(t.due, 571);
// إضافة نفس الخدمة تزيد الكمية ولا تكرر السطر
lines = addService(lines, consult); assert.equal(lines.length, 2); assert.equal(lines[0].qty, 2); assert.equal(calcTotals(lines, [], null).gross, 950);
// 3) تعديل الكمية
lines = lines.map((l) => (l.serviceId === consult.id ? { ...l, qty: 1 } : l)); assert.equal(calcTotals(lines, [], null).gross, 550);
// 4) تعديل الخصم يحدّث الصافي (ولا يزيد عن إجمالي السطر)
lines = lines.map((l) => (l.serviceId === consult.id ? { ...l, discount: 100 } : l));
t = calcTotals(lines, [], null); assert.equal(t.discount, 100); assert.equal(t.net, 450); assert.equal(t.due, 471);
assert.equal(calcLine({ price: 100, qty: 1, discount: 999, vatPct: 0 }, null).discount, 100);
// 5) حذف خدمة
lines = lines.filter((l) => l.serviceId !== lab.id); t = calcTotals(lines, [], null); assert.equal(t.gross, 400); assert.equal(t.due, 300);

// التعاقد بنسبة: المريض 20% والتعاقد 80% — بدون حساب مرتين
let c = calcTotals(addService([], consult), [], pct20);
assert.equal(c.patientShare, 80); assert.equal(c.contractShare, 320); assert.equal(c.patientShare + c.contractShare, c.due);
// التعاقد بقيمة: المريض 50 لكل خدمة ولا تزيد عن المستحق
c = calcTotals(addService(addService([], consult), lab), [], val50);
assert.equal(c.patientShare, 100); assert.equal(c.contractShare, c.due - 100);
assert.equal(calcLine({ price: 30, qty: 1, discount: 0, vatPct: 0 }, val50).patientShare, 30);
// تقريب: مجموع الحصتين = المستحق دائمًا
const odd = calcLine({ price: 33.33, qty: 3, discount: 0.01, vatPct: 14 }, pct20);
assert.equal(Math.round((odd.patientShare + odd.contractShare) * 100), Math.round(odd.due * 100));

// 6) تسجيل دفعة يحدّث المسدد والمتبقي
lines = addService(addService([], consult), lab);
assert.equal(validatePayment(0, { remaining: 100 }) !== null, true);
assert.equal(validatePayment(101, { remaining: 100 }) !== null, true);
let payments = [pay(200, 1)]; t = calcTotals(lines, payments, null);
assert.equal(t.paid, 200); assert.equal(t.remaining, 371); assert.equal(isSettled(t), false);
payments = [...payments, pay(371, 2)]; t = calcTotals(lines, payments, null);
assert.equal(t.paid, 571); assert.equal(t.remaining, 0); assert.equal(isSettled(t), true);
// سجل الدفعات يُضاف فقط (لا استبدال)
assert.deepEqual(payments.map((p) => p.amount), [200, 371]);
// لا يُسمح بتغيير يجعل المسدد أكبر من المستحق
assert.equal(paymentsStillCovered([], payments, null), false);
assert.equal(paymentsStillCovered(lines, payments, null), true);
// المتبقي لا يتأثر بحصة التعاقد
const withContract = calcTotals(lines, [pay(100)], pct20); assert.equal(withContract.remaining, round(withContract.patientShare - 100));
function round(n: number) { return Math.round(n * 100) / 100; }
// توزيع المسدد على الأسطر
assert.deepEqual(allocatePaid(lines, null, 450), [400, 50]);
// 10) زيارتان مستقلتان لنفس المريض: لا تنتقل خدمات أو مبالغ بينهما
const visitA = { lines: addService([], consult), payments: [pay(400, 1)] };
const visitB = { lines: addService([], lab), payments: [] as ReturnType<typeof pay>[] };
const tA = calcTotals(visitA.lines, visitA.payments, null), tB = calcTotals(visitB.lines, visitB.payments, null);
assert.equal(tA.remaining, 0); assert.equal(tB.paid, 0); assert.equal(tB.due, 171); assert.equal(tB.remaining, 171);
// السعر المفتوح + الفئة السعرية
const priced = svc({ code: "4", name: "س", basePrice: 1500, categoryPrices: { vip: 1050 } });
assert.equal(lineFromService(priced, "vip").price, 1050); assert.equal(lineFromService(priced).price, 1500); assert.equal(lineFromService(open).priceNature, "open");
console.log("✔ جميع اختبارات الحساب المالي نجحت");

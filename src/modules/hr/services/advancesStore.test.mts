import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildInstallments, parseMoney, checkPayment, advanceStatus, remainingOfAdvance, remainingOfInstallment, installmentState,
  filterAdvances, validateAdvanceInput, totalPaid, EMPTY_ADVANCE_FILTERS, type Advance,
} from "./advancesStore.ts";

let n = 0;
const id = () => `i${++n}`;
const mk = (over: Partial<Advance> = {}): Advance => ({
  id: "a1", seq: 1, createdBy: "u", createdAt: "2026-01-01T10:00", employeeId: "e1", employeeName: "محمد علي", employeeCode: "101",
  amount: 1000, advanceDate: "2026-01-01", payDate: "2026-01-01", payTime: "10:00", bank: "", notes: "",
  installments: buildInstallments(1000, 3, 2026, 11, id), payments: [], ...over,
});
const NOW = new Date("2026-12-20T12:00:00");

test("parseMoney صارم", () => {
  assert.equal(parseMoney("1,500.50"), 1500.5);
  assert.equal(parseMoney("١٥٠٠"), 1500);
  assert.equal(parseMoney("12abc"), null);
  assert.equal(parseMoney("-5"), null);
  assert.equal(parseMoney("1.234"), null);
  assert.equal(parseMoney(""), null);
});

test("توزيع الأقساط: المجموع = المبلغ والفرق في آخر قسط وتجاوز السنة", () => {
  const i = buildInstallments(1000, 3, 2026, 11, id);
  assert.deepEqual(i.map((x) => [x.year, x.month]), [[2026, 11], [2026, 12], [2027, 1]]);
  assert.deepEqual(i.map((x) => x.due), [333.33, 333.33, 333.34]);
  assert.equal(Math.round(i.reduce((s, x) => s + x.due, 0) * 100) / 100, 1000);
});

test("السداد: حسابات القسط والسلفة والحالات", () => {
  const a = mk();
  const [i1] = a.installments;
  assert.equal(installmentState(a, i1), "unpaid");
  const r = checkPayment(a, i1.id, "100", NOW);
  assert.deepEqual(r, { ok: true, amount: 100 });
  const a2 = { ...a, payments: [{ id: "p", installmentId: i1.id, amount: 100, at: "", by: "" }] };
  assert.equal(installmentState(a2, i1), "partial");
  assert.equal(remainingOfInstallment(a2, i1), 233.33);
  assert.equal(totalPaid(a2), 100);
  assert.equal(remainingOfAdvance(a2), 900);
  const full = { ...a, payments: [{ id: "p", installmentId: i1.id, amount: 333.33, at: "", by: "" }] };
  assert.equal(installmentState(full, i1), "paid");
});

test("السداد: يرفض السالب والصفر والتجاوز والمسدد والسلفة قيد الصرف", () => {
  const a = mk();
  const i1 = a.installments[0].id;
  for (const bad of ["0", "-1", "abc", "", "333.34"]) assert.equal(checkPayment(a, i1, bad, NOW).ok, false, bad);
  assert.equal(checkPayment(mk({ payDate: "2027-01-01" }), i1, "10", NOW).ok, false);
  const paid = mk({ payments: [{ id: "p", installmentId: i1, amount: 333.33, at: "", by: "" }] });
  assert.equal(checkPayment(paid, i1, "1", NOW).ok, false);
});

test("حالة السلفة", () => {
  assert.equal(advanceStatus(mk({ payDate: "2027-01-01" }), NOW), "pending");
  assert.equal(advanceStatus(mk(), NOW), "due"); // قسط نوفمبر لم يُسدَّد
  const future = mk({ installments: buildInstallments(1000, 2, 2027, 1, id) });
  assert.equal(advanceStatus(future, NOW), "disbursed");
  const paidAll = mk({ installments: buildInstallments(1000, 1, 2027, 1, id) });
  paidAll.payments = [{ id: "p", installmentId: paidAll.installments[0].id, amount: 1000, at: "", by: "" }];
  assert.equal(advanceStatus(paidAll, NOW), "closed");
});

test("الترشيح: كود/اسم + حالة + تاريخ", () => {
  const list = [mk(), mk({ id: "a2", employeeName: "سارة", employeeCode: "202", advanceDate: "2026-06-01" })];
  assert.equal(filterAdvances(list, { ...EMPTY_ADVANCE_FILTERS, query: "202" }, NOW).length, 1);
  assert.equal(filterAdvances(list, { ...EMPTY_ADVANCE_FILTERS, query: "محمد" }, NOW).length, 1);
  assert.equal(filterAdvances(list, { ...EMPTY_ADVANCE_FILTERS, from: "2026-03-01" }, NOW)[0].id, "a2");
  assert.equal(filterAdvances(list, { ...EMPTY_ADVANCE_FILTERS, to: "2026-03-01" }, NOW)[0].id, "a1");
  assert.equal(filterAdvances(list, { ...EMPTY_ADVANCE_FILTERS, status: "closed" }, NOW).length, 0);
});

test("التحقق من الإدخال", () => {
  const ok = { employeeId: "e", amount: "500", advanceDate: "2026-01-01", payDate: "2026-01-02", payTime: "09:30", bank: "", notes: "", installmentsCount: "5", startMonth: "2", startYear: "2026" };
  assert.deepEqual(validateAdvanceInput(ok), {});
  const e = validateAdvanceInput({ ...ok, employeeId: "", amount: "0", payDate: "2025-12-31", payTime: "25:00", installmentsCount: "0" });
  for (const k of ["employeeId", "amount", "payDate", "payTime", "installmentsCount"]) assert.ok(k in e, k);
});

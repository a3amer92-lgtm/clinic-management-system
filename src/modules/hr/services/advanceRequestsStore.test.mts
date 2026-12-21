import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvanceActor } from "./advanceRequestPermissions.ts";
import type { RequestInput, Result } from "./advanceRequestsStore.ts";

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } });
const S = await import("./advanceRequestsStore.ts");
const A = await import("./advancesStore.ts");
const P = await import("./advanceRequestPermissions.ts");

mem.set("clinic.hr.employees.v1", JSON.stringify([
  { id: "e1", name: "محمد علي", zkCode: "101" },
  { id: "e2", name: "سارة أحمد", zkCode: "102" },
]));

const HR: AdvanceActor = { username: "hr", name: "موظف الموارد البشرية", role: "موارد بشرية" };
const GM: AdvanceActor = { username: "admin", name: "مدير النظام", role: "مدير عام" };
const ACCT: AdvanceActor = { username: "acc", name: "محاسب", role: "محاسب" };
const EMP1: AdvanceActor = { username: "u1", name: "محمد", role: "موظف", viewerEmployeeId: "e1" };
const EMP2: AdvanceActor = { username: "u2", name: "سارة", role: "موظف", viewerEmployeeId: "e2" };
const NOW = new Date("2026-12-20T10:30:00");
const input = (o: Partial<RequestInput> = {}): RequestInput => ({ employeeId: "e1", amount: "1000", count: "4", notes: "", ...o });
const must = <T,>(r: Result<T>): T => { assert.ok(r.ok, r.ok ? "" : r.error); return (r as { ok: true; value: T }).value; };

test("الصلاحيات: HR ومدير النظام فقط يعتمدان؛ غيرهما لا", () => {
  for (const role of ["موارد بشرية", "الموارد البشرية", "مدير عام", "المدير العام", "مدير النظام"]) {
    const p = P.advanceRequestPermissions(role);
    assert.deepEqual([p.review, p.disburse, p.viewAll, p.manageLedger, p.submit], [true, true, true, true, true], role);
  }
  for (const role of ["محاسب", "موظف", ""]) {
    const p = P.advanceRequestPermissions(role);
    assert.deepEqual([p.review, p.disburse, p.viewAll, p.manageLedger], [false, false, false, false], role);
    assert.equal(p.submit, true);
  }
});

test("تقديم طلب: قيد المراجعة ولا تُنشأ سلفة فعلية", () => {
  const before = A.listAdvances().length;
  const r = must(S.submitRequest(EMP1, input(), NOW));
  assert.equal(r.status, "pending");
  assert.equal(r.requestDate, "2026-12-20");
  assert.equal(r.proposedValue, 250);
  assert.equal(r.events.length, 1);
  assert.equal(A.listAdvances().length, before);
});

test("التحقق عند التقديم", () => {
  for (const bad of [input({ amount: "0" }), input({ amount: "abc" }), input({ count: "0" }), input({ count: "61" }), input({ employeeId: "zz" })])
    assert.equal(S.submitRequest(EMP1, bad, NOW).ok, false);
});

test("خصوصية: الموظف يرى طلباته فقط، وHR يرى الكل", () => {
  must(S.submitRequest(EMP2, input({ employeeId: "e2", amount: "500", count: "2" }), NOW));
  assert.ok(S.listRequests(EMP1).every((r) => r.employeeId === "e1"));
  assert.ok(S.listRequests(EMP2).every((r) => r.employeeId === "e2"));
  assert.ok(S.listRequests(HR).some((r) => r.employeeId === "e1") && S.listRequests(HR).some((r) => r.employeeId === "e2"));
  const other = S.listRequests(EMP2)[0];
  assert.equal(S.getRequest(EMP1, other.id), null);
  assert.deepEqual(S.listRequests({ ...EMP1, viewerEmployeeId: "" }), []);
  assert.equal(S.submitRequest({ ...EMP1, employeeId: "e1" }, input({ employeeId: "e2" }), NOW).ok, false, "مع ربط حقيقي لا يُقبل طلب باسم غيره");
});

test("غير HR لا يعتمد ولا يرفض ولا يصرف (على مستوى المخزن)", () => {
  const id = S.listRequests(EMP1)[0].id;
  for (const actor of [EMP1, ACCT]) {
    assert.equal(S.approveRequest(actor, id, { amount: "500", count: "2", notes: "" }, NOW).ok, false);
    assert.equal(S.rejectRequest(actor, id, "سبب", NOW).ok, false);
    assert.equal(S.disburseRequest(actor, id, { startMonth: "1", startYear: "2027", bank: "" }, NOW).ok, false);
  }
  assert.equal(S.getRequest(HR, id)!.status, "pending");
});

test("الموافقة: مبلغ أقل، لا يتجاوز المطلوب، ولا تتكرر", () => {
  const id = S.listRequests(EMP1)[0].id;
  assert.equal(S.approveRequest(HR, id, { amount: "1500", count: "2", notes: "" }, NOW).ok, false);
  assert.equal(S.approveRequest(HR, id, { amount: "800", count: "0", notes: "" }, NOW).ok, false);
  const ok = must(S.approveRequest(HR, id, { amount: "800", count: "3", notes: "تخفيض" }, NOW));
  assert.equal(ok.status, "approved");
  assert.deepEqual([ok.approval!.amount, ok.approval!.count, ok.approval!.value, ok.approval!.by, ok.approval!.at], [800, 3, 266.66, "موظف الموارد البشرية", "2026-12-20T10:30"]);
  assert.equal(S.approveRequest(HR, id, { amount: "800", count: "3", notes: "" }, NOW).ok, false, "لا اعتماد مرتين");
  assert.equal(S.rejectRequest(HR, id, "x", NOW).ok, false, "لا رفض بعد الاعتماد");
  assert.equal(S.editRequest(EMP1, id, input(), NOW).ok, false, "لا تعديل بعد الاعتماد");
  assert.equal(A.listAdvances().length, 0, "الاعتماد وحده لا ينشئ سلفة");
});

test("الصرف: سلفة واحدة وأقساط، ولا يتكرر، ولا ينقص ولا يزيد", () => {
  const id = S.listRequests(EMP1)[0].id;
  const d = must(S.disburseRequest(HR, id, { startMonth: "1", startYear: "2027", bank: "البنك الأهلي" }, NOW));
  assert.equal(d.status, "disbursed");
  const list = A.listAdvances();
  assert.equal(list.length, 1);
  const adv = list[0];
  assert.deepEqual([adv.requestId, adv.employeeId, adv.amount, adv.installments.length, d.disbursement!.advanceId], [id, "e1", 800, 3, adv.id]);
  assert.equal(Math.round(adv.installments.reduce((s, i) => s + i.due, 0) * 100) / 100, 800);
  assert.equal(S.disburseRequest(HR, id, { startMonth: "1", startYear: "2027", bank: "" }, NOW).ok, false);
  assert.equal(A.listAdvances().length, 1, "الضغط المكرر لا ينشئ سلفة ثانية");
});

test("صرف مفقود الربط: إعادة المحاولة تربط السلفة الموجودة ولا تكررها", () => {
  const r = must(S.submitRequest(EMP2, input({ employeeId: "e2", amount: "300", count: "1" }), NOW));
  must(S.approveRequest(HR, r.id, { amount: "300", count: "1", notes: "" }, NOW));
  assert.equal(S.disburseRequest(HR, r.id, { startMonth: "13", startYear: "2027", bank: "" }, NOW).ok, false);
  must(S.disburseRequest(HR, r.id, { startMonth: "2", startYear: "2027", bank: "" }, NOW));
  assert.equal(A.listAdvances().filter((a) => a.requestId === r.id).length, 1);
});

test("الرفض: السبب إلزامي، ولا صرف لمرفوض أو غير معتمد، والسلف القديمة محفوظة", () => {
  const legacy = { id: "old", seq: 99, createdBy: "x", createdAt: "2025-01-01T10:00", employeeId: "e1", employeeName: "محمد علي", employeeCode: "101", amount: 100, advanceDate: "2025-01-01", payDate: "2025-01-01", payTime: "10:00", bank: "", notes: "", installments: [], payments: [] };
  A.saveAdvance(legacy as never);
  const r = must(S.submitRequest(EMP1, input({ amount: "200", count: "1" }), NOW));
  assert.equal(S.disburseRequest(HR, r.id, { startMonth: "1", startYear: "2027", bank: "" }, NOW).ok, false, "لا صرف قبل الموافقة");
  assert.equal(S.rejectRequest(HR, r.id, "  ", NOW).ok, false);
  const rej = must(S.rejectRequest(HR, r.id, "الرصيد لا يسمح", NOW));
  assert.deepEqual([rej.status, rej.rejection!.reason, rej.rejection!.by], ["rejected", "الرصيد لا يسمح", "موظف الموارد البشرية"]);
  assert.equal(S.disburseRequest(HR, r.id, { startMonth: "1", startYear: "2027", bank: "" }, NOW).ok, false, "لا صرف لمرفوض");
  assert.equal(S.rejectRequest(HR, r.id, "مرة أخرى", NOW).ok, false);
  const old = A.listAdvances().find((a) => a.id === "old")!;
  assert.equal(old.amount, 100);
  assert.equal(old.requestId, undefined);
});

test("تعديل صاحب الطلب وهو قيد المراجعة فقط، وسجل الإجراءات كامل", () => {
  const r = must(S.submitRequest(EMP1, input({ amount: "100", count: "1" }), NOW));
  assert.equal(S.editRequest(EMP2, r.id, input(), NOW).ok, false, "ليس طلبه");
  assert.equal(S.editRequest(HR, r.id, input(), NOW).ok, false, "HR لا يعدّل طلب غيره");
  const e = must(S.editRequest(EMP1, r.id, input({ amount: "150", count: "3" }), NOW));
  assert.equal(e.amount, 150);
  assert.deepEqual(e.events.map((x) => x.action), ["submitted", "edited"]);
  const done = S.listRequests(HR).find((x) => x.status === "disbursed")!;
  assert.deepEqual(done.events.map((x) => x.action), ["submitted", "approved", "disbursed"]);
});

test("قيمة القسط وعدد الأقساط", () => {
  assert.equal(S.installmentValue(1000, 3), 333.33);
  assert.equal(S.countForValue(1000, 250), 4);
  assert.equal(S.countForValue(1000, 300), 4);
  assert.equal(S.countForValue(1000, 0), null);
});

test("توافق البيانات القديمة: طلب مخزَّن بحقل reason يُقرأ ويُعالج دون إظهار السبب", () => {
  const key = "clinic.hr.advanceRequests.v1";
  const raw = JSON.parse(mem.get(key)!) as Record<string, unknown>[];
  raw.push({ id: "legacy", seq: 900, employeeId: "e1", employeeName: "محمد علي", employeeCode: "101", requestDate: "2026-01-01", amount: 100, reason: "سبب قديم",
    proposedCount: 1, proposedValue: 100, notes: "", status: "pending", createdBy: "x", createdAt: "2026-01-01T10:00", events: [] });
  mem.set(key, JSON.stringify(raw));
  const r = S.listRequests(HR).find((x) => x.id === "legacy")!;
  assert.equal(r.status, "pending");
  assert.equal("reason" in r, false);
  assert.equal(must(S.approveRequest(HR, "legacy", { amount: "100", count: "1", notes: "" }, NOW)).status, "approved");
});

test("إلغاء الطلب: HR قبل الصرف، وصاحبه وهو قيد المراجعة، ولا إلغاء بعد الصرف ولا صرف بعد الإلغاء", () => {
  const a = must(S.submitRequest(EMP1, input({ amount: "50", count: "1" }), NOW));
  assert.equal(S.cancelRequest(EMP2, a.id, NOW).ok, false, "غير صاحبه");
  assert.equal(must(S.cancelRequest(EMP1, a.id, NOW)).status, "cancelled");
  assert.equal(S.cancelRequest(HR, a.id, NOW).ok, false, "لا إلغاء مرتين");
  assert.equal(S.approveRequest(HR, a.id, { amount: "50", count: "1", notes: "" }, NOW).ok, false);
  const b = must(S.submitRequest(EMP1, input({ amount: "60", count: "1" }), NOW));
  must(S.approveRequest(HR, b.id, { amount: "60", count: "1", notes: "" }, NOW));
  assert.equal(S.cancelRequest(EMP1, b.id, NOW).ok, false, "صاحبه لا يلغي بعد الموافقة");
  const c = must(S.cancelRequest(HR, b.id, NOW));
  assert.deepEqual([c.status, c.cancellation!.by], ["cancelled", "موظف الموارد البشرية"]);
  assert.equal(S.disburseRequest(HR, b.id, { startMonth: "1", startYear: "2027", bank: "" }, NOW).ok, false);
  const done = S.listRequests(HR).find((x) => x.status === "disbursed")!;
  assert.equal(S.cancelRequest(HR, done.id, NOW).ok, false, "لا إلغاء بعد الصرف");
});

test("مدير النظام: دورة كاملة بصلاحيات HR (موافقة وصرف ورفض وإلغاء) ويرى كل الطلبات", () => {
  const a = must(S.submitRequest(EMP2, input({ employeeId: "e2", amount: "90", count: "1" }), NOW));
  assert.ok(S.listRequests(GM).some((x) => x.id === a.id));
  const ap = must(S.approveRequest(GM, a.id, { amount: "90", count: "1", notes: "" }, NOW));
  assert.equal(ap.approval!.by, "مدير النظام");
  assert.equal(must(S.disburseRequest(GM, a.id, { startMonth: "3", startYear: "2027", bank: "" }, NOW)).status, "disbursed");
  const b = must(S.submitRequest(EMP2, input({ employeeId: "e2", amount: "10", count: "1" }), NOW));
  assert.equal(must(S.rejectRequest(GM, b.id, "سبب", NOW)).status, "rejected");
  const c = must(S.submitRequest(EMP2, input({ employeeId: "e2", amount: "10", count: "1" }), NOW));
  assert.equal(must(S.cancelRequest(GM, c.id, NOW)).status, "cancelled");
  assert.equal(S.approveRequest(GM, a.id, { amount: "90", count: "1", notes: "" }, NOW).ok, false, "لا اعتماد مرتين حتى للمدير");
});

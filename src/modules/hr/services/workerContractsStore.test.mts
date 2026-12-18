import assert from "node:assert/strict";

const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});
const policyStore = await import("./contractPolicyStore.ts");
const s = await import("./workerContractsStore.ts");
const perms = await import("./contractPermissions.ts");
const print = await import("./workerContractPrint.ts");

const hr = { username: "hr1", name: "موارد", role: "الموارد البشرية" };
const gm = { username: "gm1", name: "المدير", role: "مدير عام" };
const today = "2026-12-18";

// موظفان في الدليل مع كارت
mem.set("clinic.hr.employees.v1", JSON.stringify([
  { id: "e1", name: "أحمد", zkCode: "11", classification: "فني", createdAt: "" },
  { id: "e2", name: "منى", zkCode: "12", createdAt: "" },
]));
mem.set("clinic.hr.employeeCards.v1", JSON.stringify({
  e1: { code: "E-100", section: "التمريض", jobTitle: "ممرضة", salaryAmount: "5000.00", lines: [{ id: "line.incentives", reason: "حوافز", amount: "200.00", checked: true }] },
}));

const policy = policyStore.defaultPolicy();
const fixed = policy.types.find((t) => t.id === "fixed")!;
const snap = s.employeeSnapshot("e1")!;
assert.equal(snap.employeeCode, "E-100");
assert.equal(snap.department, "التمريض");
assert.equal(snap.baseSalary, 5000);
assert.deepEqual(snap.cardBenefits, [{ name: "حوافز", amount: 200 }]);
assert.equal(s.employeeSnapshot("e2")!.employeeCode, "12", "بلا رقم وظيفي يُستخدم كود البصمة المسجَّل");
assert.equal(s.employeeSnapshot("nope"), null);

// القيم الافتراضية من السياسة
const input = s.defaultInput(policy, fixed, "2027-01-01", snap);
assert.equal(input.endDate, "2027-12-31", "بداية + 12 شهراً − يوم");
assert.equal(input.probationDays, 90);
assert.equal(input.baseSalary, 5000);
assert.equal(input.clauses.length, policy.clauses.filter((c) => c.enabled).length);
assert.equal(s.contractEndFor(policy.types.find((t) => t.id === "permanent")!, "2027-01-01"), null);

// عقد بلا موظف ولا نوع مفعّل
assert.equal((await s.saveContract({ ...input, employeeId: "" }, { target: "draft", actor: hr }, policy)).ok, false);
const noPerm = structuredClone(policy);
noPerm.types.find((t) => t.id === "fixed")!.enabled = false;
const rejectedType = await s.saveContract(input, { target: "draft", actor: hr }, noPerm);
assert.ok(!rejectedType.ok && rejectedType.fields?.typeId, "النوع المعطّل مرفوض");
assert.equal(s.listContracts().length, 0, "الرفض لا يكتب شيئاً");

// تواريخ غير صالحة ونهاية قبل البداية
const badDates = await s.saveContract({ ...input, startDate: "2027-02-30" }, { target: "draft", actor: hr }, policy);
assert.ok(!badDates.ok && badDates.fields?.startDate);
const reversed = await s.saveContract({ ...input, endDate: "2026-01-01" }, { target: "draft", actor: hr }, policy);
assert.ok(!reversed.ok && reversed.fields?.endDate);
// غير محدد المدة: لا يشترط تاريخ نهاية ولا يقبله
const permType = policy.types.find((t) => t.id === "permanent")!;
const permInput = s.defaultInput(policy, permType, "2027-01-01", s.employeeSnapshot("e2"));
assert.equal(permInput.endDate, null);
assert.ok(!(await s.saveContract({ ...permInput, baseSalary: 3000, endDate: "2028-01-01" }, { target: "draft", actor: hr }, policy)).ok);

// مسودة: لا تحتاج راتباً، وتأخذ رقماً تلقائياً غير مكرر
const d1 = await s.saveContract({ ...input, baseSalary: 0 }, { target: "draft", actor: hr }, policy);
assert.ok(d1.ok);
assert.equal(d1.ok && d1.value.state, "draft");
assert.equal(d1.ok && d1.value.contractNumber, "2027-0001");
assert.equal(d1.ok && d1.value.employeeName, "أحمد");
assert.equal(d1.ok && d1.value.policyVersion, policy.version);
// الاعتماد يشترط الراتب
const needSalary = await s.saveContract({ ...input, baseSalary: 0 }, { target: "pending", actor: hr }, policy);
assert.ok(!needSalary.ok && needSalary.fields?.baseSalary);

// حفظ واسترجاع
const id1 = d1.ok ? d1.value.id : "";
assert.equal(s.getContract(id1)?.employeeId, "e1");
assert.equal(s.listContracts().length, 1);

// إرسال المسودة للاعتماد (تعديل في المكان) يحفظ نسخة ما قبل التعديل
const p1 = await s.saveContract(input, { id: id1, target: "pending", actor: hr }, policy);
assert.ok(p1.ok && p1.value.state === "pending" && p1.value.contractNumber === "2027-0001" && p1.value.revision === 2);
const log1 = s.logOfContract(id1);
assert.deepEqual(log1.map((e) => e.action), ["create", "edit", "submit"]);
assert.equal(log1[1].before?.state, "draft");
assert.equal(log1[1].before?.baseSalary, 0, "النسخة السابقة محفوظة في السجل");

// منع الاعتماد الذاتي حسب السياسة، ثم اعتماد من مستخدم آخر
const self = s.approveContract(id1, hr, policy);
assert.ok(!self.ok);
const ok1 = s.approveContract(id1, gm, policy);
assert.ok(ok1.ok && ok1.value.state === "approved" && ok1.value.approvedBy === "gm1");
const noSelfRule = structuredClone(policy);
noSelfRule.approval.preventSelfApproval = false;
assert.equal(perms.resolveApproveTarget(noSelfRule, perms.contractPermissions(noSelfRule, "مدير عام"), "gm1", "gm1"), "approved");
assert.equal(perms.resolveApproveTarget(policy, perms.contractPermissions(policy, "مدير عام"), "gm1", "gm1"), "pending", "منع الاعتماد الذاتي");

// منع تعارض الفترات: عقد ثانٍ لنفس الموظف يتقاطع مع المعتمد
const clash = await s.saveContract({ ...input, startDate: "2027-06-01", endDate: "2028-05-31" }, { target: "pending", actor: hr }, policy);
assert.ok(!clash.ok && clash.fields?.startDate?.includes("2027-0001"), "تعارض مع العقد السارٍ");
// المسودة لا تحجز فترة ولا تُفحص للتعارض
assert.ok((await s.saveContract({ ...input, startDate: "2027-06-01", endDate: "2028-05-31" }, { target: "draft", actor: hr }, policy)).ok);
// موظف آخر لا يتأثر
assert.ok((await s.saveContract({ ...s.defaultInput(policy, fixed, "2027-01-01", s.employeeSnapshot("e2")), baseSalary: 3000 }, { target: "pending", actor: hr }, policy)).ok);

// أرقام العقود لا تتكرر ولا يُعاد استخدامها
const numbers = s.listContracts().map((c) => c.contractNumber);
assert.equal(new Set(numbers).size, numbers.length);

// تعديل المعتمد: الموظف والنوع والبداية والرقم مقفلة، والبقية تُسجَّل بنسختها السابقة
const edited = await s.saveContract({ ...input, employeeId: "e2", typeId: "temporary", startDate: "2030-01-01", baseSalary: 5500, notes: "زيادة" }, { id: id1, target: "draft", actor: gm }, policy);
assert.ok(edited.ok);
if (edited.ok) {
  assert.equal(edited.value.state, "approved", "المعتمد يبقى معتمداً");
  assert.equal(edited.value.employeeId, "e1");
  assert.equal(edited.value.typeId, "fixed");
  assert.equal(edited.value.startDate, "2027-01-01");
  assert.equal(edited.value.baseSalary, 5500);
}
const lastEdit = s.logOfContract(id1).filter((e) => e.action === "edit").at(-1)!;
assert.equal(lastEdit.before?.baseSalary, 5000, "الراتب السابق محفوظ");
assert.deepEqual(s.changedFieldLabels(lastEdit.before!, s.getContract(id1)!), ["الراتب الأساسي", "الملاحظات"]);

// الحذف: المسودة فقط، ولا حذف نهائي لعقد معتمد
assert.ok(!s.deleteDraft(id1, gm).ok);
assert.equal(s.getContract(id1)?.state, "approved");

// إنهاء: يتطلب معتمداً، وتاريخاً ضمن مدة العقد، وسبباً
assert.ok(s.terminationBlocker(s.getContract(id1)!, today) === null);
assert.ok(!s.terminateContract(id1, { date: "2026-01-01", reason: "استقالة" }, gm, today).ok, "قبل البداية");
assert.ok(!s.terminateContract(id1, { date: "2028-06-01", reason: "استقالة" }, gm, today).ok, "بعد النهاية");
assert.ok(!s.terminateContract(id1, { date: "2027-03-01", reason: "" }, gm, today).ok, "السبب مطلوب");

// تجديد: اقتراح من السياسة ثم تأكيد
const sug = s.suggestRenewal(s.getContract(id1)!, policy);
assert.ok(sug.ok);
assert.equal(sug.ok && sug.value.startDate, "2028-01-01");
assert.equal(sug.ok && sug.value.endDate, "2028-12-31");
assert.equal(s.renewalBlocker(s.getContract(id1)!, policy), null);
const early = await s.renewContract(id1, { startDate: "2027-12-31", endDate: "2028-12-30", baseSalary: 6000, allowances: [], benefits: [], notes: "" }, { target: "approved", actor: gm }, policy);
assert.ok(!early.ok, "يجب أن يبدأ التجديد بعد نهاية العقد الحالي");
const renewed = await s.renewContract(id1, { startDate: "2028-01-01", endDate: "2028-12-31", baseSalary: 6000, allowances: [{ id: "a", name: "بدل مواصلات", amount: 300 }], benefits: [], notes: "تجديد" }, { target: "approved", actor: gm }, policy);
assert.ok(renewed.ok);
const newId = renewed.ok ? renewed.value.id : "";
assert.equal(renewed.ok && renewed.value.renewedFromId, id1);
assert.equal(s.getContract(id1)?.renewedToId, newId, "العقد السابق يُربط بالجديد ويبقى محفوظاً");
assert.equal(s.getContract(id1)?.baseSalary, 5500, "السابق لا يتغير");
assert.equal(s.renewalBlocker(s.getContract(id1)!, policy)?.includes("تجديد"), true, "لا يُجدَّد مرتين");
assert.ok(!(await s.renewContract(id1, { startDate: "2029-01-01", endDate: "2029-12-31", baseSalary: 1, allowances: [], benefits: [], notes: "" }, { target: "approved", actor: gm }, policy)).ok);
assert.equal((await s.saveContract(input, { id: id1, target: "draft", actor: gm }, policy)).ok, false, "المُجدَّد للقراءة فقط");
assert.ok(!s.terminateContract(id1, { date: "2027-06-01", reason: "سبب" }, gm, today).ok, "المُجدَّد لا يُنهى");
const e1ids = s.contractsOfEmployee("e1").map((c) => c.id);
assert.equal(e1ids[0], newId, "سجل الموظف: الأحدث أولاً");
assert.equal(e1ids.at(-1), id1);
assert.equal(e1ids.length, 3, "يشمل المسودة والمجدَّد والجديد");
assert.ok(s.logOfEmployee("e1").some((e) => e.action === "renew"));

// تجديد معلّق: مسودة التجديد المحذوفة تفك الربط
const e2c = s.listContracts().find((c) => c.employeeId === "e2" && c.state === "pending")!;
s.approveContract(e2c.id, gm, policy);
const pendingRenew = await s.renewContract(e2c.id, { startDate: "2028-01-01", endDate: "2028-12-31", baseSalary: 3500, allowances: [], benefits: [], notes: "" }, { target: "pending", actor: hr }, policy);
assert.ok(pendingRenew.ok && pendingRenew.value.state === "pending");
if (pendingRenew.ok) {
  assert.ok(s.returnToDraft(pendingRenew.value.id, gm, "راجع الراتب").ok);
  assert.ok(s.deleteDraft(pendingRenew.value.id, gm).ok);
  assert.equal(s.getContract(e2c.id)?.renewedToId, null, "فك الربط بعد حذف مسودة التجديد");
  assert.equal(s.renewalBlocker(s.getContract(e2c.id)!, policy), null);
}

// إنهاء ناجح: يحتفظ بالسجل، ويحرر الفترة بتاريخ الإنهاء
const term = s.terminateContract(newId, { date: "2028-06-30", reason: "استقالة الموظف" }, gm, today);
assert.ok(term.ok && term.value.state === "terminated" && term.value.termination?.date === "2028-06-30");
assert.equal(s.getContract(newId)?.baseSalary, 6000, "بيانات العقد المنهي محفوظة");
assert.ok(!s.terminateContract(newId, { date: "2028-06-30", reason: "مرة أخرى" }, gm, today).ok);
assert.equal(s.editBlocker(s.getContract(newId)!)?.includes("منهي"), true);
assert.ok(s.findOverlap(s.listContracts(), "e1", "2028-07-01", null) === null, "بعد تاريخ الإنهاء لا تعارض");
assert.ok(s.findOverlap(s.listContracts(), "e1", "2028-06-30", null) !== null, "يوم الإنهاء ما زال مشغولاً");

// العقد غير محدد المدة يحجز الفترة حتى الإنهاء
const perm = await s.saveContract({ ...permInput, baseSalary: 3000, employeeId: "e1", startDate: "2029-01-01" }, { target: "pending", actor: hr }, policy);
assert.ok(perm.ok && perm.value.endDate === null);
assert.ok(s.findOverlap(s.listContracts(), "e1", "2035-01-01", "2035-12-31") !== null);

// الصلاحيات
const p = (role: string) => perms.contractPermissions(policy, role);
assert.deepEqual(p("مدير عام"), { create: true, edit: true, renew: true, approve: true, terminate: true });
assert.deepEqual(p("الموارد البشرية"), { create: true, edit: true, renew: true, approve: false, terminate: false });
assert.deepEqual(p("رئيس القسم"), { create: false, edit: false, renew: false, approve: false, terminate: false });
assert.deepEqual(p("دور مجهول"), { create: false, edit: false, renew: false, approve: false, terminate: false });
const noApproval = structuredClone(policy);
noApproval.approval.required = false;
assert.equal(perms.contractPermissions(noApproval, "الموارد البشرية").terminate, true, "بلا اشتراط اعتماد: من ينشئ يعتمد");

// الطباعة بالبيانات الفعلية
const html = print.contractToHtml(s.getContract(id1)!);
assert.ok(html.includes('dir="rtl"') && html.includes("أحمد") && html.includes("2027-0001") && html.includes("5,500.00"));
assert.ok(!html.includes("{{"), "لا متغيرات غير مملوءة في المستند");
assert.ok(print.contractToHtml(s.getContract(perm.ok ? perm.value.id : "")!).includes("غير محدد المدة"));
assert.ok(print.contractToHtml(s.getContract(perm.ok ? perm.value.id : "")!).includes("بانتظار الاعتماد"), "علامة مائية لغير المعتمد");
const html2 = print.contractToHtml({ ...s.getContract(id1)!, employeeName: "<b>x</b>" });
assert.ok(!html2.includes("<b>x</b>") && html2.includes("&lt;b&gt;"), "الهروب من HTML");

// بيانات تالفة في التخزين لا تكسر القراءة
const valid = s.listContracts();
mem.set("clinic.hr.workerContracts.v1", JSON.stringify([null, 5, { id: "x" }, ...valid]));
assert.equal(s.listContracts().length, valid.length, "العناصر التالفة تُتجاهل");
mem.set("clinic.hr.workerContracts.v1", "{ not json");
assert.deepEqual(s.listContracts(), []);

console.log("workerContractsStore: ok");

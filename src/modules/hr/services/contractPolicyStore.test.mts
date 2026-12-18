import assert from "node:assert/strict";

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
const m = await import("./contractPolicyStore.ts");

// القيم الافتراضية عند أول استخدام، وصالحة
const d = m.defaultPolicy();
assert.deepEqual(m.validatePolicy(d), []);
assert.deepEqual(m.loadContractPolicy(), d);
assert.equal(mem.size, 0, "القراءة لا تكتب");
assert.equal(d.types.find((t) => t.id === "permanent")!.requiresEndDate, false);
assert.equal(d.types.find((t) => t.id === "fixed")!.defaultDuration!.value, 12);
assert.equal(d.types.find((t) => t.id === "temporary")!.defaultDuration!.value, 6);

// حفظ واسترجاع (لا فقدان عند التحديث) وزيادة الإصدار
const edited = structuredClone(d);
edited.probation.days = 60;
edited.alerts.daysBefore = [45, 10];
edited.types[0].enabled = false;
edited.types.push({ id: "x1", name: "عقد استشاري", builtin: false, enabled: true, requiresEndDate: true, defaultDuration: { value: 2, unit: "years" }, renewalDuration: { value: 1, unit: "years" } });
const saved = m.saveContractPolicy(edited, "مدير")!;
assert.equal(saved.version, 1);
assert.equal(saved.updatedBy, "مدير");
const back = m.loadContractPolicy();
assert.equal(back.probation.days, 60);
assert.deepEqual(back.alerts.daysBefore, [45, 10]);
assert.equal(back.types.at(-1)!.name, "عقد استشاري");
assert.equal(m.isContractTypeAllowed(back, "fixed"), false, "النوع المعطّل مرفوض");
assert.equal(m.isContractTypeAllowed(back, "x1"), true);
assert.equal(m.isContractTypeAllowed(back, "nope"), false);
assert.equal(m.saveContractPolicy(back)!.version, 2);

// بيانات تالفة
mem.set("clinic.hr.contractPolicy.v1", "bad");
assert.deepEqual(m.loadContractPolicy(), d);
mem.set("clinic.hr.contractPolicy.v1", JSON.stringify({ probation: { days: -5 }, types: [{ id: "fixed", name: "", defaultDuration: { value: 9999, unit: "years" } }], numbering: { prefix: "a b" } }));
const bad = m.loadContractPolicy();
assert.equal(bad.probation.days, 90);
assert.equal(bad.types.find((t) => t.id === "fixed")!.defaultDuration!.value, 12);
assert.equal(bad.numbering.prefix, "");
assert.equal(bad.types.length, 4);

// التحقق
const issues = (f: (p: typeof d) => void) => { const p = structuredClone(d); f(p); return m.validatePolicy(p); };
assert.ok(issues((p) => p.types.forEach((t) => (t.enabled = false))).some((i) => i.key === "types.enabled"));
assert.ok(issues((p) => (p.types[0].name = "  ")).some((i) => i.tab === "types"));
assert.ok(issues((p) => (p.types[1].name = "عقد  محدد المدة")).some((i) => i.message.includes("مكرر")));
assert.ok(issues((p) => (p.types[0].defaultDuration = { value: 0, unit: "months" })).some((i) => i.tab === "durations"));
assert.ok(issues((p) => (p.types[0].defaultDuration = { value: 11, unit: "years" })).some((i) => i.tab === "durations"));
assert.ok(issues((p) => (p.types[0].renewalDuration = null)).some((i) => i.tab === "renewal"));
assert.ok(issues((p) => (p.probation.days = 0)).some((i) => i.tab === "probation"));
assert.ok(issues((p) => (p.probation.days = 181)).some((i) => i.tab === "probation"));
assert.deepEqual(issues((p) => { p.probation.enabled = false; p.probation.days = 0; }), []);
assert.ok(issues((p) => (p.alerts.daysBefore = [])).some((i) => i.tab === "alerts"));
assert.ok(issues((p) => (p.alerts.daysBefore = [30, 30])).some((i) => i.tab === "alerts"));
assert.ok(issues((p) => (p.alerts.daysBefore = [400])).some((i) => i.tab === "alerts"));
assert.ok(issues((p) => (p.alerts.recipients = [])).some((i) => i.key === "alerts.recipients"));
assert.deepEqual(issues((p) => { p.alerts.enabled = false; p.alerts.daysBefore = []; p.alerts.recipients = []; }), []);
assert.ok(issues((p) => (p.clauses[0].body = "مرحباً {{unknown}}")).some((i) => i.tab === "clauses"));
assert.ok(issues((p) => (p.clauses[0].body = "نص {{employee_name")).some((i) => i.tab === "clauses"));
assert.ok(issues((p) => (p.clauses[0].title = "")).some((i) => i.tab === "clauses"));
assert.ok(issues((p) => (p.approval.approvers = [])).some((i) => i.tab === "approval"));
assert.deepEqual(issues((p) => { p.approval.required = false; p.approval.approvers = []; p.approval.creators = []; }), []);
assert.ok(issues((p) => (p.numbering.prefix = "ab cd")).some((i) => i.tab === "numbering"));
assert.ok(issues((p) => (p.numbering.digits = 2)).some((i) => i.tab === "numbering"));

// المتغيرات
assert.equal(m.renderClauseText("{{ employee_name }} - {{job_title}} - {{end_date}}", { employee_name: "سارة", job_title: "ممرضة" }), "سارة - ممرضة - {{end_date}}");

// التواريخ
const fixed = d.types[0], perm = d.types[1];
assert.equal(m.defaultContractEnd(fixed, "2026-01-01"), "2026-12-31");
assert.equal(m.defaultContractEnd(perm, "2026-01-01"), null);
assert.equal(m.defaultContractEnd(fixed, "2026-13-40"), null);
assert.equal(m.addDuration("2026-01-31", { value: 1, unit: "months" }), "2026-02-28");
assert.equal(m.addDuration("2024-02-29", { value: 1, unit: "years" }), "2025-02-28");
assert.deepEqual(m.contractAlertDates(d, "2026-12-31"), ["2026-10-02", "2026-11-01", "2026-12-01", "2026-12-16"]);
assert.deepEqual(m.contractAlertDates({ ...d, alerts: { ...d.alerts, enabled: false } }, "2026-12-31"), []);

// الترقيم
const ys = { mode: "year-serial" as const, prefix: "", digits: 4 };
assert.equal(m.formatContractNumber(ys, 2026, 1), "2026-0001");
assert.equal(m.formatContractNumber({ ...ys, prefix: "HR" }, 2026, 12), "HR-2026-0012");
assert.equal(m.formatContractNumber({ mode: "serial", prefix: "", digits: 5 }, 2026, 7), "00007");
mem.delete("clinic.hr.contractNumbers.v1");
assert.equal(m.peekNextContractNumber(ys, 2026), "2026-0001");
assert.equal(m.peekNextContractNumber(ys, 2026), "2026-0001", "المعاينة لا تستهلك");
assert.equal(await m.issueContractNumber(ys, 2026), "2026-0001");
assert.equal(await m.issueContractNumber(ys, 2026), "2026-0002");
assert.equal(await m.issueContractNumber(ys, 2027), "2027-0001", "تبدأ كل سنة من 1");
// لا تكرار بالتزامن
const many = await Promise.all(Array.from({ length: 20 }, () => m.issueContractNumber(ys, 2026)));
assert.equal(new Set(many).size, 20);
// تغيير الشكل لا يُنتج رقماً سبق صرفه (بادئة 2026 مع ترقيم متسلسل)
const clash = { mode: "serial" as const, prefix: "2026", digits: 4 };
assert.equal(await m.issueContractNumber(clash, 2026), "2026-0023", "يتخطى الأرقام المصروفة سابقاً");
console.log("contractPolicyStore: all tests passed");

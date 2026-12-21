import { useMemo, useState } from "react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../../shared/ui";
import { useAuth } from "../../../../auth/AuthContext";
import { listEmployees } from "../../services/employeeDirectory";
import {
  enabledContractTypes, peekNextContractNumber, type ContractPolicy,
} from "../../services/contractPolicyStore";
import { resolveApproveTarget, type ContractPerms } from "../../services/contractPermissions";
import {
  STATE_LABEL, contractEndFor, defaultInput, employeeSnapshot, newMoneyId, saveContract,
  type ContractInput, type SaveTarget, type WorkerContract,
} from "../../services/workerContractsStore";
import { todayIso } from "../ledgerStyles";
import { DateField, Grid, MoneyEditor, ReadonlyField, Section, cardClass, errorClass, labelClass } from "./contractUi";

interface Props {
  /** null = عقد جديد، وإلا تعديل عقد موجود. */
  contract: WorkerContract | null;
  policy: ContractPolicy;
  perms: ContractPerms;
  onClose: () => void;
  onSaved: (saved: WorkerContract, message: string) => void;
}

const toInput = (c: WorkerContract): ContractInput => ({
  employeeId: c.employeeId, typeId: c.typeId, startDate: c.startDate, endDate: c.endDate, probationDays: c.probationDays, baseSalary: c.baseSalary,
  allowances: c.allowances.map((m) => ({ ...m })), benefits: c.benefits.map((m) => ({ ...m })), clauses: c.clauses.map((x) => ({ ...x })), notes: c.notes,
});

/** نموذج عقد جديد / تعديل عقد. القيم الافتراضية من السياسة وملف الموظف، ولا إعدادات مكررة هنا. */
export default function ContractFormDialog({ contract, policy, perms, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const actor = useMemo(() => ({ username: user?.username ?? "", name: user?.name ?? "", role: user?.role ?? "" }), [user]);
  const editing = contract !== null;
  const locked = contract?.state === "approved";

  const types = useMemo(() => {
    const list = enabledContractTypes(policy);
    const cur = contract && policy.types.find((t) => t.id === contract.typeId);
    return cur && !list.some((t) => t.id === cur.id) ? [...list, cur] : list;
  }, [policy, contract]);

  const [input, setInput] = useState<ContractInput>(() => {
    if (contract) return toInput(contract);
    const t = types[0];
    return t ? defaultInput(policy, t, todayIso(), null) : { employeeId: "", typeId: "", startDate: todayIso(), endDate: null, probationDays: null, baseSalary: 0, allowances: [], benefits: [], clauses: [], notes: "" };
  });
  const [endTouched, setEndTouched] = useState(editing);
  const [salaryTouched, setSalaryTouched] = useState(editing);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const set = <K extends keyof ContractInput>(k: K, v: ContractInput[K]) => setInput((d) => ({ ...d, [k]: v }));
  const type = policy.types.find((t) => t.id === input.typeId);
  const open = contract && contract.typeId === input.typeId ? contract.open : type ? !type.requiresEndDate : false;

  const employeeOptions = useMemo(
    () => listEmployees().sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name })),
    [],
  );
  const emp = useMemo(() => (input.employeeId && !contract ? employeeSnapshot(input.employeeId) : null), [input.employeeId, contract]);
  const info = contract ?? emp;

  function pickEmployee(id: string) {
    const snap = id ? employeeSnapshot(id) : null;
    setInput((d) => ({
      ...d, employeeId: id,
      baseSalary: !salaryTouched && snap ? snap.baseSalary : d.baseSalary,
      benefits: snap && !salaryTouched ? snap.cardBenefits.map((b) => ({ id: newMoneyId(), name: b.name, amount: b.amount })) : d.benefits,
    }));
  }

  function pickType(id: string) {
    const t = policy.types.find((x) => x.id === id);
    if (!t) return;
    setInput((d) => ({ ...d, typeId: id, endDate: endTouched ? (t.requiresEndDate ? d.endDate : null) : contractEndFor(t, d.startDate) }));
  }

  function pickStart(v: string) {
    setInput((d) => ({ ...d, startDate: v, endDate: !endTouched && type ? contractEndFor(type, v) : d.endDate }));
  }

  /** نتيجة «حفظ واعتماد» حسب السياسة والصلاحيات (اعتماد مباشر أو بانتظار الاعتماد). */
  const approveTarget: SaveTarget = locked ? "approved" : resolveApproveTarget(policy, perms, contract?.createdBy ?? actor.username, actor.username);

  async function submit(target: SaveTarget) {
    if (saving) return;
    setSaveError("");
    // التحقق الكامل (بما فيه تعارض الفترات) يتم داخل saveContract على بيانات المخزن الحالية.
    setSaving(true);
    const res = await saveContract(input, { id: contract?.id, target, actor }, policy);
    setSaving(false);
    if (!res.ok) { setFields(res.fields ?? {}); setSaveError(res.error); return; }
    const c = res.value;
    const msg = c.state === "approved"
      ? `تم حفظ واعتماد العقد ${c.contractNumber}.`
      : c.state === "pending"
        ? `تم حفظ العقد ${c.contractNumber} بانتظار الاعتماد.`
        : `تم حفظ العقد ${c.contractNumber} كمسودة.`;
    onSaved(c, msg);
  }

  const err = (k: string) => fields[k] ?? "";
  const number = contract?.contractNumber ?? peekNextContractNumber(policy.numbering, Number(input.startDate.slice(0, 4)) || new Date().getFullYear());
  const probationEditable = !locked && policy.probation.enabled && policy.probation.allowOverride;

  return (
    <Modal open onClose={onClose} size="full" closeOnBackdrop={false} title={editing ? `تعديل العقد ${contract.contractNumber}` : "عقد جديد"} subtitle="عقود العاملين"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>إلغاء</Button>
          {!locked && <Button variant="outline" onClick={() => submit("draft")} disabled={saving}>حفظ كمسودة</Button>}
          <Button variant="primary" onClick={() => submit(approveTarget)} disabled={saving}>{saving ? "جارٍ الحفظ…" : "حفظ واعتماد"}</Button>
        </>
      }>
      <div className="flex flex-col gap-(--ui-section-gap)">
        {saveError && <p role="alert" className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{saveError}</p>}
        {types.length === 0 && <p role="alert" className="rounded-(--ui-radius-md) border border-amber-200 bg-amber-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-amber-900">لا توجد أنواع عقود مفعّلة في «سياسة عقود العاملين».</p>}

        <Section title="بيانات الموظف">
          <Grid>
            {contract
              ? <ReadonlyField label="الموظف" value={contract.employeeName} />
              : (
                <div>
                  <SearchableSelect label="الموظف *" allLabel="اختر الموظف" value={input.employeeId} options={employeeOptions} onChange={pickEmployee} />
                  {err("employeeId") && <p className={errorClass}>{err("employeeId")}</p>}
                  {employeeOptions.length === 0 && <p className={errorClass}>لا يوجد موظفون مسجّلون بعد.</p>}
                </div>
              )}
            <ReadonlyField label="الرقم الوظيفي" value={info?.employeeCode ?? ""} />
            <ReadonlyField label="القسم" value={info?.department ?? ""} />
            <ReadonlyField label="المسمى الوظيفي" value={info?.jobTitle ?? ""} />
          </Grid>
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">تُجلب هذه البيانات من ملف الموظف عند إنشاء العقد وتُحفظ معه كما هي.</p>
        </Section>

        <Section title="بيانات العقد">
          <Grid>
            <ReadonlyField label="رقم العقد" value={contract ? number : `${number} (يُصرف عند الحفظ)`} />
            <Select label="نوع العقد" required value={input.typeId} disabled={locked} error={err("typeId")}
              options={types.map((t) => ({ value: t.id, label: t.enabled ? t.name : `${t.name} (معطّل)` }))} onChange={(e) => pickType(e.target.value)} />
            <DateField label="تاريخ البداية" required value={input.startDate} disabled={locked} error={err("startDate")} onChange={pickStart} />
            {open
              ? <ReadonlyField label="تاريخ النهاية" value="غير محدد المدة" />
              : <DateField label="تاريخ النهاية" required value={input.endDate ?? ""} min={input.startDate || undefined} error={err("endDate")} onChange={(v) => { setEndTouched(true); set("endDate", v || null); }} />}
            <div>
              <Input label="فترة الاختبار (أيام)" type="number" min={0} dir="ltr" disabled={!probationEditable} value={input.probationDays ?? ""}
                placeholder={policy.probation.enabled ? "" : "غير مفعّلة"} error={err("probationDays")}
                onChange={(e) => set("probationDays", e.target.value === "" ? null : Number(e.target.value))} />
            </div>
            <ReadonlyField label="حالة العقد" value={STATE_LABEL[contract?.state ?? "draft"]} />
          </Grid>
          {!policy.probation.enabled && <p className="text-(length:--ui-font-size-helper) text-slate-500">فترة الاختبار غير مفعّلة في السياسة.</p>}
          {policy.probation.enabled && !policy.probation.allowOverride && <p className="text-(length:--ui-font-size-helper) text-slate-500">السياسة لا تسمح بتغيير فترة الاختبار.</p>}
        </Section>

        <Section title="البيانات المالية">
          <div className="max-w-xs">
            <Input label="الراتب الأساسي" required type="number" min={0} step="0.01" dir="ltr" value={Number.isFinite(input.baseSalary) ? input.baseSalary : ""} error={err("baseSalary")}
              onChange={(e) => { setSalaryTouched(true); set("baseSalary", e.target.value === "" ? NaN : Number(e.target.value)); }} />
          </div>
          <MoneyEditor title="البدلات" prefix="allowances" addLabel="إضافة بدل" items={input.allowances} errors={fields} onChange={(v) => set("allowances", v)} />
          <MoneyEditor title="المزايا المالية" prefix="benefits" addLabel="إضافة ميزة" items={input.benefits} errors={fields} onChange={(v) => { setSalaryTouched(true); set("benefits", v); }} />
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">الاقتراحات من كارت الموظف؛ تعديلها هنا لا يغيّر الكارت.</p>
        </Section>

        <Section title="الشروط والمرفقات">
          {input.clauses.length === 0 && <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد بنود مفعّلة في السياسة.</p>}
          <ul className="flex flex-col gap-(--ui-space-2)">
            {input.clauses.map((c, i) => (
              <li key={c.id} className={`${cardClass} flex items-start gap-(--ui-space-2)`}>
                <input type="checkbox" className="mt-1 h-4 w-4 accent-primary-700" checked={c.included} aria-label={`تضمين البند ${c.title}`}
                  onChange={(e) => set("clauses", input.clauses.map((x, k) => (k === i ? { ...x, included: e.target.checked } : x)))} />
                <div className="min-w-0">
                  <p className="text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">{c.title}</p>
                  <p className="whitespace-pre-wrap text-(length:--ui-font-size-helper) text-slate-600 dark:text-slate-300">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">البنود نسخة من السياسة وقت الإنشاء، وتُملأ متغيراتها ببيانات العقد عند العرض والطباعة.</p>
          <div>
            <label htmlFor="wc-notes" className={labelClass}>الملاحظات</label>
            <Textarea id="wc-notes" value={input.notes} rows={3} onChange={(e) => set("notes", e.target.value)} error={err("notes")} />
          </div>
          <p className="rounded-(--ui-radius-md) border border-dashed border-slate-300 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:border-slate-700 dark:text-slate-400">
            مرفقات العقد غير مدعومة بعد: تحتاج تخزيناً للملفات على الخادم (Backend)، ولا تُحفظ الملفات في المتصفح.
          </p>
        </Section>

        {!locked && (
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
            «حفظ واعتماد»: {approveTarget === "approved"
              ? "يُعتمد العقد مباشرة."
              : policy.approval.required && policy.approval.preventSelfApproval && perms.approve
                ? "السياسة تمنع اعتماد عقد أنشأته بنفسك، فيُحفظ بانتظار اعتماد مستخدم آخر مخوّل."
                : "ليست لديك صلاحية الاعتماد، فيُحفظ بانتظار اعتماد الجهة المخوّلة."}
          </p>
        )}
      </div>
    </Modal>
  );
}

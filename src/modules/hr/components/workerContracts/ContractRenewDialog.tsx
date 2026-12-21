import { useMemo, useState } from "react";
import { Button, Modal, Textarea, Input } from "../../../../shared/ui";
import { useAuth } from "../../../../auth/AuthContext";
import type { ContractPolicy } from "../../services/contractPolicyStore";
import { resolveApproveTarget, type ContractPerms } from "../../services/contractPermissions";
import { renewContract, totalMonthly, type ContractMoney, type RenewalSuggestion, type WorkerContract } from "../../services/workerContractsStore";
import { money, slash } from "../../services/workerContractPrint";
import { DateField, Grid, MoneyEditor, ReadonlyField, Section } from "./contractUi";

interface Props {
  contract: WorkerContract;
  suggestion: RenewalSuggestion;
  policy: ContractPolicy;
  perms: ContractPerms;
  onClose: () => void;
  onRenewed: (created: WorkerContract, message: string) => void;
}

/** تجديد عقد: عرض الحالي، اقتراح من السياسة، مراجعة الراتب والبدلات، وتأكيد صريح قبل التنفيذ. */
export default function ContractRenewDialog({ contract, suggestion, policy, perms, onClose, onRenewed }: Props) {
  const { user } = useAuth();
  const actor = useMemo(() => ({ username: user?.username ?? "", name: user?.name ?? "", role: user?.role ?? "" }), [user]);
  const [startDate, setStartDate] = useState(suggestion.startDate);
  const [endDate, setEndDate] = useState(suggestion.endDate ?? "");
  const [baseSalary, setBaseSalary] = useState(suggestion.baseSalary);
  const [allowances, setAllowances] = useState<ContractMoney[]>(suggestion.allowances);
  const [benefits, setBenefits] = useState<ContractMoney[]>(suggestion.benefits);
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const target = resolveApproveTarget(policy, perms, actor.username, actor.username);

  async function confirm() {
    if (saving || !confirmed) return;
    setSaving(true); setError("");
    const res = await renewContract(contract.id, { startDate, endDate, baseSalary, allowances, benefits, notes }, { target: target === "approved" ? "approved" : "pending", actor }, policy);
    setSaving(false);
    if (!res.ok) { setFields(res.fields ?? {}); setError(res.error); return; }
    onRenewed(res.value, res.value.state === "approved"
      ? `تم تجديد العقد ${contract.contractNumber} بالعقد ${res.value.contractNumber}.`
      : `سُجّل التجديد بالعقد ${res.value.contractNumber} بانتظار الاعتماد.`);
  }

  return (
    <Modal open onClose={onClose} size="full" closeOnBackdrop={false} title={`تجديد العقد ${contract.contractNumber}`} subtitle={contract.employeeName}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button variant="primary" onClick={confirm} disabled={!confirmed || saving}>{saving ? "جارٍ التنفيذ…" : "تأكيد التجديد"}</Button>
        </>
      }>
      <div className="flex flex-col gap-(--ui-section-gap)">
        {error && <p role="alert" className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</p>}
        <Section title="العقد الحالي">
          <Grid>
            <ReadonlyField label="الموظف" value={contract.employeeName} />
            <ReadonlyField label="نوع العقد" value={contract.typeName} />
            <ReadonlyField label="تاريخ البداية" value={slash(contract.startDate)} />
            <ReadonlyField label="تاريخ النهاية" value={slash(contract.endDate)} />
            <ReadonlyField label="الراتب الأساسي" value={money(contract.baseSalary)} />
            <ReadonlyField label="الإجمالي الشهري" value={money(totalMonthly(contract))} />
          </Grid>
        </Section>
        <Section title="بيانات التجديد المقترحة">
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
            المقترح من «سياسة عقود العاملين»: يبدأ بعد نهاية العقد الحالي بيوم، ومدة التجديد {suggestion.durationLabel}. راجِعه وعدّله عند الحاجة.
          </p>
          <Grid>
            <DateField label="تاريخ بداية العقد الجديد" required value={startDate} min={contract.endDate ?? undefined} error={fields.startDate} onChange={setStartDate} />
            <DateField label="تاريخ نهاية العقد الجديد" required value={endDate} min={startDate || undefined} error={fields.endDate} onChange={setEndDate} />
            <Input label="الراتب الأساسي" type="number" min={0} step="0.01" dir="ltr" value={Number.isFinite(baseSalary) ? baseSalary : ""} error={fields.baseSalary}
              onChange={(e) => setBaseSalary(e.target.value === "" ? NaN : Number(e.target.value))} />
          </Grid>
          <MoneyEditor title="البدلات" prefix="allowances" addLabel="إضافة بدل" items={allowances} errors={fields} onChange={setAllowances} />
          <MoneyEditor title="المزايا المالية" prefix="benefits" addLabel="إضافة ميزة" items={benefits} errors={fields} onChange={setBenefits} />
          <Textarea label="ملاحظات التجديد" value={notes} rows={2} onChange={(e) => setNotes(e.target.value)} />
        </Section>
        <p className="text-(length:--ui-font-size-helper) text-slate-600 dark:text-slate-300">
          يبقى العقد الحالي كما هو ويُربط بالعقد الجديد. {target === "approved" ? "سيُعتمد العقد الجديد مباشرة." : "سيُحفظ العقد الجديد بانتظار الاعتماد وفق السياسة."}
        </p>
        <label className="flex items-center gap-(--ui-space-2) text-(length:--ui-font-size-control)">
          <input type="checkbox" className="h-4 w-4 accent-primary-700" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          راجعت البيانات وأؤكد تنفيذ التجديد
        </label>
      </div>
    </Modal>
  );
}

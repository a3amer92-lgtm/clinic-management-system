import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { Badge, Button, Modal, Textarea } from "../../../../shared/ui";
import { useAuth } from "../../../../auth/AuthContext";
import type { ContractPolicy } from "../../services/contractPolicyStore";
import type { ContractPerms } from "../../services/contractPermissions";
import {
  LOG_LABEL, approveContract, changedFieldLabels, deleteDraft, getContract, logOfContract, returnToDraft, totalMonthly,
  type WorkerContract,
} from "../../services/workerContractsStore";
import { STATUS_LABEL, contractStatus, displayRemainingDays, expiringThresholdDays, toRow } from "../../services/workerContractsView";
import { money, renderContractClause, slash } from "../../services/workerContractPrint";
import { Grid, ReadonlyField, Section, cardClass } from "./contractUi";

interface Props {
  id: string;
  policy: ContractPolicy;
  perms: ContractPerms;
  today: string;
  onClose: () => void;
  onPrint: (c: WorkerContract) => void;
  /** يُستدعى بعد أي تغيير (اعتماد/إرجاع/حذف) ليُحدِّث الأب الجدول. */
  onChanged: (message: string, tone: "ok" | "error") => void;
}

const TONE = { draft: "slate", pending: "sky", terminated: "rose", renewed: "violet", active: "emerald", expiring: "amber", expired: "slate" } as const;

/** تفاصيل العقد كاملة + سجل العمليات والتعديلات + إجراءات الاعتماد حسب الصلاحية. */
export default function ContractDetailsDialog({ id, policy, perms, today, onClose, onPrint, onChanged }: Props) {
  const { user } = useAuth();
  const actor = useMemo(() => ({ username: user?.username ?? "", name: user?.name ?? "", role: user?.role ?? "" }), [user]);
  const [tick, setTick] = useState(0);
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  // tick يعيد القراءة بعد كل عملية من داخل النافذة.
  const contract = useMemo(() => { void tick; return getContract(id); }, [id, tick]);
  const log = useMemo(() => { void tick; return logOfContract(id); }, [id, tick]);
  const prev = useMemo(() => (contract?.renewedFromId ? getContract(contract.renewedFromId) : null), [contract]);
  const next = useMemo(() => (contract?.renewedToId ? getContract(contract.renewedToId) : null), [contract]);

  if (!contract) return null;
  const row = toRow(contract);
  const status = contractStatus(row, today, expiringThresholdDays(policy));
  const left = displayRemainingDays(row, today);

  function approve() {
    const res = approveContract(id, actor, policy);
    if (!res.ok) { setError(res.error); return; }
    onChanged(`تم اعتماد العقد ${res.value.contractNumber}.`, "ok");
    setTick((n) => n + 1);
  }
  function giveBack() {
    const res = returnToDraft(id, actor, note);
    if (!res.ok) { setError(res.error); return; }
    setReturning(false); setNote("");
    onChanged(`أُعيد العقد ${res.value.contractNumber} إلى المسودة.`, "ok");
    setTick((n) => n + 1);
  }
  function remove() {
    const res = deleteDraft(id, actor);
    if (!res.ok) { setError(res.error); return; }
    onChanged(`حُذفت المسودة ${contract!.contractNumber}.`, "ok");
    onClose();
  }

  // «ما الذي تغيّر» في كل تعديل: مقارنة نسخة ما قبل التعديل بالنسخة التي تليها (أو الحالية).
  const edits = log.filter((e) => e.before);
  const afterOf = (i: number): WorkerContract => edits[i + 1]?.before ?? contract;

  return (
    <Modal open onClose={onClose} size="full" title={`العقد ${contract.contractNumber}`} subtitle={`${contract.employeeName} — ${contract.typeName}`}
      footer={
        <>
          {contract.state === "pending" && perms.approve && !returning && (
            <>
              <Button variant="success" onClick={approve}>اعتماد</Button>
              <Button variant="outline" onClick={() => { setReturning(true); setError(""); }}>إرجاع للمسودة</Button>
            </>
          )}
          {contract.state === "draft" && perms.edit && (
            confirmDelete
              ? <><Button variant="danger" onClick={remove}>تأكيد حذف المسودة</Button><Button variant="outline" onClick={() => setConfirmDelete(false)}>تراجع</Button></>
              : <Button variant="outline" onClick={() => setConfirmDelete(true)}>حذف المسودة</Button>
          )}
          <Button variant="outline" icon={<Printer aria-hidden="true" className="h-4 w-4" />} onClick={() => onPrint(contract)}>طباعة</Button>
          <Button variant="primary" onClick={onClose}>إغلاق</Button>
        </>
      }>
      <div className="flex flex-col gap-(--ui-section-gap)">
        {error && <p role="alert" className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</p>}
        {returning && (
          <div className={`${cardClass} flex flex-col gap-(--ui-space-2)`}>
            <Textarea label="سبب الإرجاع (اختياري)" value={note} rows={2} onChange={(e) => setNote(e.target.value)} />
            <div className="flex gap-(--ui-space-2)"><Button onClick={giveBack}>تأكيد الإرجاع</Button><Button variant="outline" onClick={() => setReturning(false)}>تراجع</Button></div>
          </div>
        )}

        <Section title="الموظف والعقد">
          <Grid>
            <ReadonlyField label="الموظف" value={contract.employeeName} />
            <ReadonlyField label="الرقم الوظيفي" value={contract.employeeCode} />
            <ReadonlyField label="القسم" value={contract.department} />
            <ReadonlyField label="المسمى الوظيفي" value={contract.jobTitle} />
            <ReadonlyField label="رقم العقد" value={contract.contractNumber} />
            <ReadonlyField label="نوع العقد" value={contract.typeName} />
            <ReadonlyField label="تاريخ البداية" value={slash(contract.startDate)} />
            <ReadonlyField label="تاريخ النهاية" value={contract.endDate ? slash(contract.endDate) : "غير محدد المدة"} />
            <ReadonlyField label="فترة الاختبار" value={contract.probationDays !== null ? `${contract.probationDays} يوماً` : "لا توجد"} />
            <ReadonlyField label="المدة المتبقية" value={left !== null ? `${left} يوم` : "—"} />
            <div>
              <span className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">الحالة</span>
              <Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>
            </div>
            <ReadonlyField label="إصدار السياسة وقت الإنشاء" value={String(contract.policyVersion)} />
          </Grid>
          {contract.termination && (
            <p className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
              أُنهي العقد بتاريخ {slash(contract.termination.date)} — السبب: {contract.termination.reason}
            </p>
          )}
          {(prev || next) && (
            <p className="text-(length:--ui-font-size-helper) text-slate-600 dark:text-slate-300">
              {prev && <>تجديد للعقد السابق: <b dir="ltr">{prev.contractNumber}</b>. </>}
              {next && <>جُدِّد بالعقد: <b dir="ltr">{next.contractNumber}</b>.</>}
            </p>
          )}
        </Section>

        <Section title="البيانات المالية (شهرياً)">
          <ul className="grid grid-cols-1 gap-(--ui-space-2) sm:grid-cols-2">
            <li className="flex justify-between border-b border-slate-100 py-1 dark:border-slate-800"><span>الراتب الأساسي</span><b dir="ltr">{money(contract.baseSalary)}</b></li>
            {contract.allowances.map((m) => <li key={m.id} className="flex justify-between border-b border-slate-100 py-1 dark:border-slate-800"><span>{m.name} (بدل)</span><b dir="ltr">{money(m.amount)}</b></li>)}
            {contract.benefits.map((m) => <li key={m.id} className="flex justify-between border-b border-slate-100 py-1 dark:border-slate-800"><span>{m.name}</span><b dir="ltr">{money(m.amount)}</b></li>)}
            <li className="flex justify-between py-1 font-bold"><span>الإجمالي</span><span dir="ltr">{money(totalMonthly(contract))}</span></li>
          </ul>
        </Section>

        <Section title="الشروط والملاحظات">
          {contract.clauses.filter((c) => c.included).length === 0 && <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد بنود.</p>}
          <ol className="list-decimal ps-5">
            {contract.clauses.filter((c) => c.included).map((c) => (
              <li key={c.id} className="mb-(--ui-space-2)">
                <b>{c.title}</b>
                <p className="whitespace-pre-wrap text-(length:--ui-font-size-control) text-slate-700 dark:text-slate-300">{renderContractClause(contract, c.body)}</p>
              </li>
            ))}
          </ol>
          {contract.notes && <p className="whitespace-pre-wrap rounded-(--ui-radius-md) border border-dashed border-slate-300 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-control) dark:border-slate-700">{contract.notes}</p>}
        </Section>

        <Section title="سجل العمليات والتعديلات">
          {log.length === 0 && <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد عمليات مسجلة.</p>}
          <ul className="flex flex-col gap-(--ui-space-2)">
            {[...log].reverse().map((e) => {
              const ei = edits.indexOf(e);
              const changed = e.action === "edit" && e.before && ei >= 0 ? changedFieldLabels(e.before, afterOf(ei)) : [];
              return (
                <li key={e.id} className="flex flex-wrap items-baseline gap-x-(--ui-space-3) border-b border-slate-100 pb-(--ui-space-2) text-(length:--ui-font-size-control) dark:border-slate-800">
                  <b>{LOG_LABEL[e.action]}</b>
                  <span className="tabular-nums text-slate-500" dir="ltr">{e.at.slice(0, 16).replace("T", " ")}</span>
                  <span className="text-slate-600 dark:text-slate-300">بواسطة {e.by || "—"}</span>
                  {e.note && <span className="text-slate-600 dark:text-slate-300">— {e.note}</span>}
                  {changed.length > 0 && <span className="text-slate-500">(تغيّر: {changed.join("، ")})</span>}
                </li>
              );
            })}
          </ul>
          <p className="text-(length:--ui-font-size-helper) text-slate-500">كل تعديل يحفظ نسخة العقد السابقة في السجل، فلا تضيع البيانات القديمة.</p>
        </Section>
      </div>
    </Modal>
  );
}

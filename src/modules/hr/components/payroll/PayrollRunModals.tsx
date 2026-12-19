/**
 * نوافذ مراحل ما بعد الاحتساب في مسير الرواتب: الاعتماد الاستثنائي، الإرسال للصرف، تسجيل الصرف، الإغلاق،
 * وبطاقة تفاصيل الاعتماد. كلها واجهة فوق دوال payrollRunsStore (لا منطق مالي هنا).
 * تتبع تصميم نافذة «مراجعة واعتماد المسير» نفسه (Modal + بطاقات ملخص + ألوان التنبيه).
 */
import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Archive, ClipboardCheck, FileX2, Send, ShieldAlert, Wallet } from "lucide-react";
import { Badge, Button, Input, Modal, Select, Textarea } from "../../../../shared/ui";
import { CALC_STATUS_LABEL, summarizePayroll, type EmployeePayroll } from "../../services/payrollCalc";
import {
  DISBURSEMENT_METHOD_LABEL, applyManualSalaries, exceptionalApprovalErrors, needsManualAmount, runStatusLabel,
  type DisbursementMethod, type ManualInputs, type PayrollRunSnapshot,
} from "../../services/payrollRunsStore";
import { monthLabel } from "../../services/payrollPrint";
import { fmtMoney } from "../../services/salaryCalc";
import { Money } from "./payrollUi";
import { STATUS_TONE } from "./payrollUiHelpers";

function Stat({ label, value, tone = "slate" }: { label: string; value: ReactNode; tone?: "slate" | "primary" | "amber" }) {
  const cls = tone === "primary" ? "border-primary-200 bg-primary-50 dark:border-primary-800 dark:bg-primary-950/30"
    : tone === "amber" ? "border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30"
      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
  return (
    <div className={`rounded-(--ui-radius-lg) border px-(--ui-card-padding) py-(--ui-space-3) ${cls}`}>
      <div className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-(--ui-space-1) text-(length:--ui-font-size-section-title) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">{value}</div>
    </div>
  );
}

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("ar-EG");

/* ====================== الاعتماد الاستثنائي ====================== */

export function ExceptionalApprovalModal({ open, employees, year, month, currency, actor, onClose, onConfirm }: {
  open: boolean; employees: EmployeePayroll[]; year: number; month: number; currency: string; actor: string;
  onClose: () => void;
  onConfirm: (input: { reason: string; acknowledged: boolean; manualSalaries: ManualInputs }) => void;
}) {
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [manual, setManual] = useState<ManualInputs>({});

  const cases = useMemo(() => employees.filter((e) => e.status !== "eligible"), [employees]);
  const base = useMemo(() => summarizePayroll(employees), [employees]);
  const nowIso = useMemo(() => new Date().toISOString(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const applied = useMemo(() => applyManualSalaries(employees, manual, actor, nowIso).employees, [employees, manual, actor, nowIso]);
  const totals = useMemo(() => summarizePayroll(applied), [applied]);
  const errors = useMemo(() => exceptionalApprovalErrors(employees, { reason, acknowledged: ack, manualSalaries: manual }, actor, nowIso),
    [employees, reason, ack, manual, actor, nowIso]);
  const manualCount = applied.filter((e) => e.manual).length;
  const unresolved = employees.filter(needsManualAmount).length - manualCount;

  const setField = (id: string, k: "amount" | "source" | "reason", v: string) =>
    setManual((m) => ({ ...m, [id]: { amount: m[id]?.amount ?? "", source: m[id]?.source ?? "", reason: m[id]?.reason ?? "", [k]: v } }));

  return (
    <Modal open={open} onClose={onClose} size="xl" title="اعتماد استثنائي للرواتب" subtitle={monthLabel(year, month)} icon={<ShieldAlert className="size-4" aria-hidden />}
      footer={<>
        <Button variant="outline" onClick={onClose}>رجوع</Button>
        <Button variant="danger" icon={<ShieldAlert className="size-4" aria-hidden />} disabled={errors.length > 0}
          onClick={() => onConfirm({ reason: reason.trim(), acknowledged: ack, manualSalaries: manual })}>تأكيد الاعتماد الاستثنائي</Button>
      </>}>
      <div className="flex flex-col gap-(--ui-section-gap) text-(length:--ui-font-size-control)">
        <p className="rounded-(--ui-radius-md) border border-amber-200 bg-amber-50 px-(--ui-space-3) py-(--ui-space-2) text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          الاعتماد الاستثنائي يشمل الرواتب كلها، ويُعتمد فيه كل راتب محسوب كما هو مع ملاحظاته. أما من تعذّر احتساب راتبه فيلزم إدخال مبلغ صريح بمصدره وسببه؛ لا يُعتمد مبلغ مجهول ولا يُستخدم صفر بديلاً.
        </p>

        <div className="grid grid-cols-2 gap-(--ui-component-gap) sm:grid-cols-4">
          <Stat label="الفترة" value={monthLabel(year, month)} />
          <Stat label="عدد الموظفين" value={<span className="tabular-nums">{base.employees}</span>} />
          <Stat tone="amber" label="لديهم ملاحظات" value={<span className="tabular-nums">{base.review}</span>} />
          <Stat tone="amber" label="غير مؤهلين للاحتساب" value={<span className="tabular-nums">{base.ineligible}</span>} />
        </div>
        <div className="grid grid-cols-3 gap-(--ui-component-gap)">
          <Stat label={`المستحقات (${currency})`} value={<Money value={totals.calculated ? totals.earnings : null} />} />
          <Stat label={`الاستقطاعات (${currency})`} value={<Money value={totals.calculated ? totals.deductions : null} />} />
          <Stat tone="primary" label={`صافي الرواتب (${currency})`} value={<Money value={totals.calculated ? totals.net : null} />} />
        </div>
        {(manualCount > 0 || unresolved > 0) && (
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
            الإجماليات تشمل {totals.calculated} من {totals.employees} موظف
            {manualCount > 0 && <> منهم <b>{manualCount}</b> بمبلغ يدوي</>}
            {unresolved > 0 && <>، ويبقى <b className="text-amber-700 dark:text-amber-400">{unresolved}</b> بلا مبلغ فلا يدخلون الإجماليات حتى تُدخل قيمهم</>}.
          </p>
        )}

        <section aria-label="الحالات التي سيتم تجاوزها">
          <h4 className="mb-(--ui-space-1) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-700 dark:text-slate-200">
            الحالات التي سيتم تجاوز موانعها ({cases.length})
          </h4>
          <ul className="flex max-h-72 flex-col gap-(--ui-space-2) overflow-auto">
            {cases.map((e) => {
              const m = needsManualAmount(e);
              const inp = manual[e.employeeId];
              return (
                <li key={e.employeeId} className="rounded-(--ui-radius-md) border border-slate-200 p-(--ui-space-2) dark:border-slate-700">
                  <div className="flex flex-wrap items-center gap-(--ui-space-2)">
                    <b>{e.name}</b><span className="text-slate-400 tabular-nums" dir="ltr">{e.zkCode}</span>
                    <Badge tone={STATUS_TONE[e.status]} size="sm" dot>{CALC_STATUS_LABEL[e.status]}</Badge>
                    {!m && e.net !== null && <span className="ms-auto text-(length:--ui-font-size-helper) text-slate-500">صافيه المحسوب: <Money value={e.net} /></span>}
                    {m && <span className="ms-auto text-(length:--ui-font-size-helper) text-amber-700 dark:text-amber-400">{e.net === null ? "الراتب غير قابل للاحتساب" : "الصافي سالب"} — يلزم مبلغ صريح</span>}
                  </div>
                  <ul className="mt-(--ui-space-1) list-disc ps-(--ui-space-5) text-(length:--ui-font-size-helper) text-slate-600 dark:text-slate-300">
                    {e.issues.map((i, k) => <li key={k} className={i.level === "blocking" ? "text-rose-700 dark:text-rose-400" : ""}>{i.message}</li>)}
                  </ul>
                  {m && (
                    <div className="mt-(--ui-space-2) grid gap-(--ui-component-gap) sm:grid-cols-3">
                      <Input label="صافي الراتب اليدوي" required inputMode="decimal" value={String(inp?.amount ?? "")} placeholder="0.00"
                        onChange={(ev) => setField(e.employeeId, "amount", ev.target.value)} />
                      <Input label="مصدر المبلغ" required value={inp?.source ?? ""} placeholder="مثال: عقد العمل / كشف سابق"
                        onChange={(ev) => setField(e.employeeId, "source", ev.target.value)} />
                      <Input label="سبب استخدامه" required value={inp?.reason ?? ""} placeholder="لماذا لم يُحسب تلقائياً"
                        onChange={(ev) => setField(e.employeeId, "reason", ev.target.value)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <Textarea label="سبب الاعتماد الاستثنائي" required rows={3} value={reason} onChange={(ev) => setReason(ev.target.value)}
          placeholder="اكتب سبب اعتماد الرواتب رغم الملاحظات (يُحفظ في سجل الرواتب)" />

        <label className="flex items-start gap-(--ui-space-2)">
          <input type="checkbox" className="mt-1 size-4 accent-primary-700" checked={ack} onChange={(ev) => setAck(ev.target.checked)} />
          <span>راجعت جميع الحالات والنتائج أعلاه، وأوافق على اعتماد هذه الرواتب اعتماداً استثنائياً وأتحمل مسؤولية ذلك.</span>
        </label>

        {errors.length > 0 && (
          <ul className="list-disc ps-(--ui-space-5) text-(length:--ui-font-size-helper) text-amber-800 dark:text-amber-300" aria-live="polite">
            {errors.slice(0, 6).map((er, k) => <li key={k}>{er}</li>)}
            {errors.length > 6 && <li>… و{errors.length - 6} متطلبات أخرى.</li>}
          </ul>
        )}
        <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
          الاعتماد محلي في هذا المتصفح ولا يتزامن بين الأجهزة، وليس اعتماداً مركزياً آمناً. يُسجَّل باسم المستخدم «{actor}» وبالتاريخ والوقت الحاليين.
        </p>
      </div>
    </Modal>
  );
}

/* ====================== الإرسال للصرف ====================== */

export function SendToDisbursementModal({ open, run, onClose, onConfirm }: {
  open: boolean; run: PayrollRunSnapshot | null; onClose: () => void; onConfirm: (exceptionalAcknowledged: boolean) => void;
}) {
  const [ack, setAck] = useState(false);
  if (!run) return null;
  const exc = run.approvalType === "exceptional";
  return (
    <Modal open={open} onClose={onClose} size="lg" title="إرسال الرواتب للصرف" subtitle={monthLabel(run.year, run.month)} icon={<Send className="size-4" aria-hidden />}
      footer={<>
        <Button variant="outline" onClick={onClose}>رجوع</Button>
        <Button icon={<Send className="size-4" aria-hidden />} disabled={exc && !ack} onClick={() => onConfirm(exc ? ack : false)}>إرسال للصرف</Button>
      </>}>
      <div className="flex flex-col gap-(--ui-section-gap) text-(length:--ui-font-size-control)">
        <div className="grid grid-cols-3 gap-(--ui-component-gap)">
          <Stat label="الموظفون" value={<span className="tabular-nums">{run.totals.employees}</span>} />
          <Stat label="الحالة" value={<span className="text-(length:--ui-font-size-control)">{runStatusLabel(run)}</span>} />
          <Stat tone="primary" label="صافي الرواتب" value={<Money value={run.totals.net} />} />
        </div>
        {exc && (
          <div role="alert" className="rounded-(--ui-radius-md) border border-amber-200 bg-amber-50 px-(--ui-space-3) py-(--ui-space-2) text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-center gap-(--ui-space-2) font-(weight:--ui-font-weight-semibold)"><AlertTriangle className="size-4" aria-hidden />هذه الرواتب معتمدة استثنائياً وتحتوي على حالات استثنائية</div>
            <p className="mt-(--ui-space-1)"><b>السبب:</b> {run.approval.reason}</p>
            <p className="mt-(--ui-space-1)">{run.approval.overridden.length} حالة تم تجاوزها{run.approval.manualCount > 0 ? `، منها ${run.approval.manualCount} بمبلغ يدوي (${fmtMoney(run.approval.manualTotal)})` : ""}.</p>
            <label className="mt-(--ui-space-2) flex items-start gap-(--ui-space-2)">
              <input type="checkbox" className="mt-1 size-4 accent-primary-700" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>أؤكد علمي بأن الرواتب تحتوي على حالات استثنائية وأرغب في إرسالها للصرف.</span>
            </label>
          </div>
        )}
        <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
          الإرسال يغيّر حالة الرواتب إلى «بانتظار الصرف» ويسجّل المستخدم والوقت. لا يعني ذلك أن الرواتب دُفعت؛ تسجيل الصرف الفعلي إجراء مستقل لاحق.
        </p>
      </div>
    </Modal>
  );
}

/* ====================== تسجيل الصرف الفعلي ====================== */

export function RecordDisbursementModal({ open, run, onClose, onConfirm }: {
  open: boolean; run: PayrollRunSnapshot | null; onClose: () => void;
  onConfirm: (v: { paidDate: string; method: DisbursementMethod; reference: string; note: string }) => void;
}) {
  const [paidDate, setPaidDate] = useState("");
  const [method, setMethod] = useState<DisbursementMethod>("bank");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  if (!run) return null;
  return (
    <Modal open={open} onClose={onClose} size="lg" title="تسجيل الصرف الفعلي" subtitle={monthLabel(run.year, run.month)} icon={<Wallet className="size-4" aria-hidden />}
      footer={<>
        <Button variant="outline" onClick={onClose}>رجوع</Button>
        <Button variant="success" icon={<Wallet className="size-4" aria-hidden />} disabled={!paidDate} onClick={() => onConfirm({ paidDate, method, reference, note })}>تسجيل الصرف</Button>
      </>}>
      <div className="flex flex-col gap-(--ui-component-gap) text-(length:--ui-font-size-control)">
        <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">سجّل هذا الإجراء بعد صرف الرواتب فعلياً. تُحفظ بيانات الاعتماد والإرسال والصرف معاً ولا يُحذف منها شيء.</p>
        <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
          <Input label="تاريخ الصرف الفعلي" required type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
          <Select label="طريقة الصرف" value={method} onChange={(e) => setMethod(e.target.value as DisbursementMethod)}
            options={(Object.keys(DISBURSEMENT_METHOD_LABEL) as DisbursementMethod[]).map((k) => ({ value: k, label: DISBURSEMENT_METHOD_LABEL[k] }))} />
        </div>
        <Input label="مرجع العملية" value={reference} placeholder="رقم التحويل / الإيصال (اختياري)" onChange={(e) => setReference(e.target.value)} />
        <Textarea label="ملاحظات" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
}

/* ====================== الإغلاق ====================== */

export function CloseRunModal({ open, run, onClose, onConfirm }: { open: boolean; run: PayrollRunSnapshot | null; onClose: () => void; onConfirm: () => void }) {
  if (!run) return null;
  return (
    <Modal open={open} onClose={onClose} size="sm" title="إغلاق الرواتب" subtitle={monthLabel(run.year, run.month)} icon={<Archive className="size-4" aria-hidden />}
      footer={<><Button variant="outline" onClick={onClose}>رجوع</Button><Button icon={<Archive className="size-4" aria-hidden />} onClick={onConfirm}>إغلاق الرواتب</Button></>}>
      <p className="text-(length:--ui-font-size-control)">ستُغلق الرواتب بعد تسجيل صرفها. يبقى سجل الاعتماد (ومنه سبب الاعتماد الاستثنائي إن وُجد) وسجل الصرف محفوظين.</p>
    </Modal>
  );
}

/* ====================== ملخص الرواتب المعتمدة (نافذة من زر «الملخص») ====================== */

const HISTORY_LABEL = { approved: "اعتماد", sent_to_disbursement: "إرسال للصرف", disbursement_recorded: "تسجيل الصرف", closed: "إغلاق" } as const;
const MODAL_VARS = "[--ui-button-height-sm:1.75rem] [--ui-font-size-control:11.5px]";

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-2 py-1 text-xs">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-end font-(weight:--ui-font-weight-medium) text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

/** نافذة صغيرة بتفاصيل اعتماد مسير الفترة المحددة (قراءة فقط من لقطة المسير؛ لا تغيّر أي بيانات). run = null: لا مسير معتمد للفترة. */
export function ApprovedRunSummaryModal({ open, run, year, month, onClose }: {
  open: boolean; run: PayrollRunSnapshot | null; year: number; month: number; onClose: () => void;
}) {
  const a = run?.approval;
  const exc = run?.approvalType === "exceptional";
  return (
    <Modal open={open} onClose={onClose} size="lg" title="ملخص الرواتب المعتمدة" subtitle={monthLabel(year, month)} icon={<ClipboardCheck className="size-4" aria-hidden />}>
      {!run || !a ? (
        <div role="status" className="flex flex-col items-center gap-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          <FileX2 className="size-8 text-slate-300 dark:text-slate-600" aria-hidden />
          <p className="text-sm font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-200">لا يوجد مسير معتمد لهذه الفترة</p>
          <p>{monthLabel(year, month)}</p>
        </div>
      ) : (
        <div className={`flex flex-col gap-2 ${MODAL_VARS}`}>
          <section aria-label="بيانات المسير المعتمد" className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <h4 className="border-b border-slate-200 bg-slate-50 px-2 py-1 text-xs font-(weight:--ui-font-weight-semibold) text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100">بيانات المسير المعتمد</h4>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800">
              <InfoRow label="الشهر والسنة">{monthLabel(run.year, run.month)}</InfoRow>
              <InfoRow label="حالة المسير"><Badge tone={run.status === "closed" ? "slate" : run.status === "pending_disbursement" ? "sky" : "emerald"} size="sm" dot>{runStatusLabel(run)}</Badge></InfoRow>
              <InfoRow label="نوع الاعتماد"><Badge tone={exc ? "amber" : "emerald"} size="sm">{exc ? "اعتماد استثنائي" : "اعتماد عادي"}</Badge></InfoRow>
              <InfoRow label="تاريخ الاعتماد"><span className="tabular-nums">{fmtDateTime(a.at)}</span></InfoRow>
              <InfoRow label="المعتمِد">{a.by ?? "غير مسجّل"}</InfoRow>
              {run.sentToDisbursement && <InfoRow label="أُرسل للصرف">{run.sentToDisbursement.by} — <span className="tabular-nums">{fmtDateTime(run.sentToDisbursement.at)}</span></InfoRow>}
              {run.disbursement && <InfoRow label="الصرف الفعلي">{run.disbursement.paidDate} ({DISBURSEMENT_METHOD_LABEL[run.disbursement.method]}{run.disbursement.reference ? ` — ${run.disbursement.reference}` : ""}) — {run.disbursement.by}</InfoRow>}
              {run.closedAt && <InfoRow label="أُغلق">{run.closedBy} — <span className="tabular-nums">{fmtDateTime(run.closedAt)}</span></InfoRow>}
            </dl>
          </section>

          {exc && (
            <section aria-label="اعتماد استثنائي" className="rounded-lg border border-amber-200 bg-amber-50/60 px-2 py-1.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-100">
              <h4 className="flex items-center gap-1.5 font-(weight:--ui-font-weight-semibold)"><ShieldAlert className="size-3.5" aria-hidden />اعتماد استثنائي</h4>
              <dl className="mt-1 flex flex-col gap-0.5">
                <div><dt className="inline font-(weight:--ui-font-weight-semibold)">السبب: </dt><dd className="inline">{a.reason}</dd></div>
                <div><dt className="inline font-(weight:--ui-font-weight-semibold)">الملاحظات التي تم تجاوزها: </dt><dd className="inline tabular-nums">{a.overridden.length}</dd></div>
                <div><dt className="inline font-(weight:--ui-font-weight-semibold)">المعتمِد: </dt><dd className="inline">{a.by ?? "غير مسجّل"}</dd> — <span className="tabular-nums">{fmtDateTime(a.at)}</span></div>
              </dl>
              {a.overridden.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer font-(weight:--ui-font-weight-semibold)">تفاصيل الملاحظات ({a.overridden.length} موظف)</summary>
                  <ul className="mt-1 flex max-h-48 flex-col gap-1 overflow-auto">
                    {a.overridden.map((c) => (
                      <li key={c.employeeId} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                        <b>{c.name}</b> <span className="text-slate-400" dir="ltr">{c.zkCode}</span> — {CALC_STATUS_LABEL[c.status]}
                        <ul className="list-disc ps-4 text-slate-600 dark:text-slate-300">{c.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
                        {c.manual && <p className="text-amber-800 dark:text-amber-300">مبلغ يدوي: {fmtMoney(c.manual.amount)} — المصدر: {c.manual.source} — السبب: {c.manual.reason} (أدخله {c.manual.enteredBy})</p>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          <details className="rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-800">
            <summary className="cursor-pointer font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">سجل الأحداث ({run.history.length})</summary>
            <ol className="mt-1 max-h-48 list-decimal overflow-auto ps-4 text-slate-700 dark:text-slate-300">
              {run.history.map((h, k) => (
                <li key={k}>{fmtDateTime(h.at)} — {HISTORY_LABEL[h.action]}{h.by ? ` — ${h.by}` : ""}{h.detail ? ` (${h.detail})` : ""}</li>
              ))}
            </ol>
          </details>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{run.note}</p>
        </div>
      )}
    </Modal>
  );
}

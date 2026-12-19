import { useMemo, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import {
  Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CircleX, Eye, FileSignature, Filter, Info,
  Pencil, Plus, Printer, RefreshCw, Search, UserRound,
} from "lucide-react";
import { Badge, Button, Input, SearchableSelect } from "../../../shared/ui";
import PageHeader from "../../../shared/ui/PageHeader";
import { useAuth } from "../../../auth/AuthContext";
import { usedValues } from "../services/employeeCardStore";
import { listClassifications } from "../services/employeeDirectory";
import { loadContractPolicy } from "../services/contractPolicyStore";
import { contractPermissions } from "../services/contractPermissions";
import {
  editBlocker, getContract, listContracts, renewalBlocker, suggestRenewal, terminationBlocker,
  type RenewalSuggestion, type WorkerContract,
} from "../services/workerContractsStore";
import {
  EMPTY_FILTERS, PAGE_SIZES, STATUS_LABEL, actionState, contractStatus, displayRemainingDays, expiringThresholdDays,
  filterContracts, pageButtons, pageWindow, slashDate, toRow,
  type ContractFilters, type ContractStatus, type WorkerContractRow,
} from "../services/workerContractsView";
import { contractToHtml } from "../services/workerContractPrint";
import { printHtml } from "../services/employeeProfileExport";
import { tdClass as baseTd, thClass as baseTh, todayIso } from "../components/ledgerStyles";
import ContractFormDialog from "../components/workerContracts/ContractFormDialog";
import ContractDetailsDialog from "../components/workerContracts/ContractDetailsDialog";
import ContractRenewDialog from "../components/workerContracts/ContractRenewDialog";
import ContractTerminateDialog from "../components/workerContracts/ContractTerminateDialog";
import EmployeeContractsHistoryDialog from "../components/workerContracts/EmployeeContractsHistoryDialog";

/**
 * عقود العاملين — المرحلة 2: الوظائف على الواجهة المعتمدة في المرحلة 1 (الفلاتر والأعمدة والتصميم كما هي).
 * العقود الفعلية من workerContractsStore، والإعدادات من «سياسة عقود العاملين». التخزين محلي (لا Backend بعد).
 */

const STATUS_TONE: Record<ContractStatus, "emerald" | "amber" | "slate" | "sky" | "rose" | "violet"> = {
  active: "emerald", expiring: "amber", expired: "slate", draft: "slate", pending: "sky", terminated: "rose", renewed: "violet",
};

type Notice = { text: string; tone: "info" | "ok" | "error" };
const NOTICE_CLASS: Record<Notice["tone"], string> = {
  info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200",
  ok: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200",
  error: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200",
};

const thClass = `${baseTh} h-(--ui-table-header-height-comfortable) px-1.5! py-0! text-(length:--ui-font-size-table-header)!`;
const tdClass = `${baseTd} h-(--ui-table-row-height-comfortable) px-1.5! py-(--ui-table-cell-padding-y)! text-(length:--ui-font-size-table-cell)! text-center`;

const dateFieldClass =
  "h-(--ui-input-height) w-full rounded-(--ui-radius-md) border border-slate-300 bg-white px-(--ui-control-padding-x) text-(length:--ui-font-size-control) text-slate-800 tabular-nums " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600";
const labelClass = "mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-500 dark:text-slate-400";
const iconBtn =
  "inline-flex h-7 w-6 items-center justify-center rounded-(--ui-radius-md) text-primary-700 transition-colors hover:bg-primary-50 " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-primary-300 dark:hover:bg-slate-800";
const pageBtn =
  "inline-flex h-8 min-w-8 items-center justify-center rounded-(--ui-radius-md) border border-slate-200 bg-white px-(--ui-space-2) text-(length:--ui-font-size-control) text-slate-700 tabular-nums transition-colors " +
  "hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

const unique = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
const toOptions = (values: string[]) => values.map((v) => ({ value: v, label: v }));

export default function WorkerContractsPage() {
  const { user } = useAuth();
  const today = useMemo(() => todayIso(), []);
  /** يزداد بعد كل عملية حفظ ليُعاد تحميل العقود والسياسة من التخزين. */
  const [rev, setRev] = useState(0);
  const policy = useMemo(() => { void rev; return loadContractPolicy(); }, [rev]);
  const perms = useMemo(() => contractPermissions(policy, user?.role ?? ""), [policy, user]);
  const expiringDays = useMemo(() => expiringThresholdDays(policy), [policy]);
  const stored = useMemo(() => { void rev; return listContracts(); }, [rev]);
  const contracts = useMemo(() => stored.map(toRow), [stored]);

  const [draft, setDraft] = useState<ContractFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ContractFilters>(EMPTY_FILTERS);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNoticeState] = useState<Notice | null>(null);
  const [formFor, setFormFor] = useState<{ contract: WorkerContract | null } | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [renewing, setRenewing] = useState<{ contract: WorkerContract; suggestion: RenewalSuggestion } | null>(null);
  const [terminating, setTerminating] = useState<WorkerContract | null>(null);
  const [historyFor, setHistoryFor] = useState<{ employeeId: string; employeeName: string } | null>(null);

  const setField = <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) => setDraft((d) => ({ ...d, [key]: value }));

  // خيارات الفلاتر من مصادر النظام (التصنيفات، الأقسام في كروت الموظفين، أنواع السياسة) مع قيم الصفوف المعروضة.
  const classificationOptions = useMemo(() => toOptions(unique([...listClassifications(), ...contracts.map((c) => c.classification)])), [contracts]);
  const departmentOptions = useMemo(() => toOptions(unique([...usedValues("section"), ...contracts.map((c) => c.department)])), [contracts]);
  const typeOptions = useMemo(
    () => policy.types.map((t) => ({ value: t.id, label: t.enabled ? t.name : `${t.name} (معطّل)` })),
    [policy],
  );

  const rows = useMemo(() => filterContracts(contracts, applied), [contracts, applied]);
  const win = pageWindow(rows.length, page, pageSize);
  const pageRows = rows.slice(win.start, win.end);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const selectedStatus = selected ? contractStatus(selected, today, expiringDays) : null;
  const actions = actionState(selected, selectedStatus);

  function applyFilters(e?: FormEvent) {
    e?.preventDefault();
    setApplied(draft);
    setPage(1);
    setNotice("");
  }

  const setNotice = (text: string, tone: Notice["tone"] = "info") => setNoticeState(text ? { text, tone } : null);
  const refresh = (message?: string, tone: Notice["tone"] = "ok") => { setRev((n) => n + 1); if (message) setNotice(message, tone); };

  function openNew() {
    if (!perms.create) return setNotice("لا تملك صلاحية إنشاء العقود.", "error");
    setNotice("");
    setFormFor({ contract: null });
  }
  function openEdit(id: string) {
    const c = getContract(id);
    if (!c) return setNotice("العقد غير موجود.", "error");
    if (!perms.edit) return setNotice("لا تملك صلاحية تعديل العقود.", "error");
    const blocked = editBlocker(c);
    if (blocked) return setNotice(blocked, "error");
    setNotice("");
    setFormFor({ contract: c });
  }
  function openRenew(id: string) {
    const c = getContract(id);
    if (!c) return setNotice("العقد غير موجود.", "error");
    if (!perms.renew) return setNotice("لا تملك صلاحية تجديد العقود.", "error");
    const blocked = renewalBlocker(c, policy);
    const s = suggestRenewal(c, policy);
    if (blocked || !s.ok) return setNotice(blocked ?? (s.ok ? "" : s.error), "error");
    setNotice("");
    setRenewing({ contract: c, suggestion: s.value });
  }
  function openTerminate(id: string) {
    const c = getContract(id);
    if (!c) return setNotice("العقد غير موجود.", "error");
    if (!perms.terminate) return setNotice("لا تملك صلاحية إنهاء العقود.", "error");
    const blocked = terminationBlocker(c, today);
    if (blocked) return setNotice(blocked, "error");
    setNotice("");
    setTerminating(c);
  }
  function printContract(c: WorkerContract | null) {
    if (!c) return setNotice("حدد عقداً من الجدول أولاً ثم اضغط طباعة.");
    printHtml(contractToHtml(c));
  }

  function selectRow(r: WorkerContractRow) { setSelectedId((cur) => (cur === r.id ? null : r.id)); }
  const onRowKey = (r: WorkerContractRow) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectRow(r); }
  };
  const stop = (e: MouseEvent) => e.stopPropagation();

  const toolBtn = (label: string, icon: ReactNode, onClick: () => void, opts: { primary?: boolean; disabled?: boolean } = {}) => (
    <Button variant={opts.primary ? "primary" : "outline"} icon={icon} disabled={opts.disabled} onClick={onClick}>{label}</Button>
  );

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] flex-col gap-(--ui-section-gap)">
      <PageHeader
        stacked
        title="عقود العاملين"
        subtitle="إدارة جميع عقود موظفي المؤسسة ومتابعة حالتها"
        icon={<span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-(--ui-radius-lg) bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300"><FileSignature className="h-5 w-5" /></span>}
      />

      <p role="note" className="flex items-center gap-(--ui-space-2) rounded-(--ui-radius-md) border border-amber-200 bg-amber-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <Info aria-hidden="true" className="h-4 w-4 shrink-0" />
        العقود تُحفظ محلياً في هذا المتصفح فقط (لا يوجد خادم بعد)؛ لا تتزامن بين الأجهزة أو المستخدمين.
      </p>

      {/* الفلاتر: من اليمين لليسار — البحث، النوع، القسم، نوع العقد، من تاريخ، إلى تاريخ، زر بحث */}
      <form onSubmit={applyFilters} aria-label="فلاتر عقود العاملين"
        className="flex flex-wrap items-end gap-(--ui-component-gap) rounded-(--ui-radius-lg) border border-slate-200 bg-white p-(--ui-card-padding) dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-40 flex-[2_1_11rem]">
          <Input label="بحث" type="search" placeholder="اسم الموظف أو الرقم الوظيفي أو رقم العقد" value={draft.search}
            onChange={(e) => setField("search", e.target.value)} icon={<Search aria-hidden="true" className="h-4 w-4" />} />
        </div>
        <SearchableSelect className="min-w-28 flex-[1_1_7rem]" label="النوع" allLabel="الكل" value={draft.classification} options={classificationOptions} onChange={(v) => setField("classification", v)} />
        <SearchableSelect className="min-w-28 flex-[1_1_7rem]" label="القسم" allLabel="الكل" value={draft.department} options={departmentOptions} onChange={(v) => setField("department", v)} />
        <SearchableSelect className="min-w-28 flex-[1_1_7rem]" label="نوع العقد" allLabel="الكل" value={draft.typeId} options={typeOptions} onChange={(v) => setField("typeId", v)} />
        <div className="min-w-32 flex-[1_1_8rem]">
          <label htmlFor="wc-from" className={labelClass}>من تاريخ</label>
          <input id="wc-from" type="date" dir="ltr" className={dateFieldClass} value={draft.from} max={draft.to || undefined} onChange={(e) => setField("from", e.target.value)} />
        </div>
        <div className="min-w-32 flex-[1_1_8rem]">
          <label htmlFor="wc-to" className={labelClass}>إلى تاريخ</label>
          <input id="wc-to" type="date" dir="ltr" className={dateFieldClass} value={draft.to} min={draft.from || undefined} onChange={(e) => setField("to", e.target.value)} />
        </div>
        <Button type="submit" variant="primary" icon={<Filter aria-hidden="true" className="h-4 w-4" />}>بحث</Button>
      </form>

      {/* شريط الإجراءات: كما في الصورة المرجعية — «عقد جديد» أقصى اليمين و«عرض سجل العقود للموظف» أقصى اليسار */}
      <section aria-label="شريط الإجراءات" className="flex flex-wrap items-center gap-(--ui-component-gap)">
        {toolBtn("عقد جديد", <Plus aria-hidden="true" className="h-4 w-4" />, openNew, { primary: true, disabled: !perms.create })}
        {toolBtn("طباعة", <Printer aria-hidden="true" className="h-4 w-4" />, () => printContract(selected ? getContract(selected.id) : null))}
        {toolBtn("تجديد العقد", <RefreshCw aria-hidden="true" className="h-4 w-4" />, () => selected && openRenew(selected.id), { disabled: !actions.renew || !perms.renew })}
        {toolBtn("إنهاء العقد", <CircleX aria-hidden="true" className="h-4 w-4" />, () => selected && openTerminate(selected.id), { disabled: !actions.end || !perms.terminate })}
        <div className="ms-auto">
          {toolBtn("عرض سجل العقود للموظف", <UserRound aria-hidden="true" className="h-4 w-4" />, () => selected && setHistoryFor({ employeeId: selected.employeeId, employeeName: selected.employeeName }), { disabled: !actions.history })}
        </div>
      </section>

      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`rounded-(--ui-radius-md) border px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) ${NOTICE_CLASS[notice.tone]}`}>{notice.text}</p>
      )}

      {/* الجدول: الأعمدة من اليمين لليسار (لا عمود للفرع) */}
      <section aria-label="جدول عقود العاملين"
        className="min-h-60 flex-1 overflow-auto rounded-(--ui-radius-lg) border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[900px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-12`}>م</th>
              <th scope="col" className={`${thClass} w-28`}>رقم العقد</th>
              <th scope="col" className={`${thClass} min-w-28`}>الموظف</th>
              <th scope="col" className={`${thClass} w-28`}>القسم</th>
              <th scope="col" className={`${thClass} min-w-24`}>المسمى الوظيفي</th>
              <th scope="col" className={`${thClass} min-w-24`}>نوع العقد</th>
              <th scope="col" className={`${thClass} w-28`}>تاريخ البداية</th>
              <th scope="col" className={`${thClass} w-28`}>تاريخ النهاية</th>
              <th scope="col" className={`${thClass} w-28`}>المدة المتبقية</th>
              <th scope="col" className={`${thClass} w-32`}>الحالة</th>
              <th scope="col" className={`${thClass} w-24`}>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-16 text-center text-(length:--ui-font-size-control) text-slate-500 dark:text-slate-400">
                  {contracts.length === 0 ? "لا توجد عقود لعرضها." : "لا توجد عقود مطابقة للفلاتر الحالية."}
                </td>
              </tr>
            ) : pageRows.map((r, i) => {
              const status = contractStatus(r, today, expiringDays);
              const left = displayRemainingDays(r, today);
              const on = r.id === selectedId;
              return (
                <tr key={r.id} tabIndex={0} aria-selected={on} onClick={() => selectRow(r)} onKeyDown={onRowKey(r)}
                  className={`cursor-pointer border-y border-slate-200/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 ${
                    on ? "bg-primary-50 dark:bg-primary-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} tabular-nums`}>{win.start + i + 1}</td>
                  <td className={`${tdClass} tabular-nums whitespace-nowrap`}><span dir="ltr">{r.contractNumber}</span></td>
                  <td className={`${tdClass} font-(weight:--ui-font-weight-semibold) text-slate-900 dark:text-slate-50`}><EmployeeNameLink employeeId={r.employeeId}>{r.employeeName}</EmployeeNameLink></td>
                  <td className={tdClass}>{r.department}</td>
                  <td className={tdClass}>{r.jobTitle}</td>
                  <td className={`${tdClass} leading-tight`}>{r.typeName}</td>
                  <td className={`${tdClass} tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(r.startDate)}</span></td>
                  <td className={`${tdClass} tabular-nums whitespace-nowrap`}>{r.endDate ? <span dir="ltr">{slashDate(r.endDate)}</span> : "—"}</td>
                  <td className={`${tdClass} tabular-nums whitespace-nowrap ${status === "expiring" ? "font-(weight:--ui-font-weight-semibold) text-rose-600 dark:text-rose-400" : ""}`}>
                    {left !== null ? `${left} يوم` : "—"}
                  </td>
                  <td className={tdClass}>
                    <Badge tone={STATUS_TONE[status]} dot={status !== "active"}>
                      {status === "active" && <Check aria-hidden="true" className="h-3 w-3" />}
                      {STATUS_LABEL[status]}
                    </Badge>
                  </td>
                  <td className={tdClass} onClick={stop}>
                    <div className="inline-flex items-center gap-(--ui-space-1)">
                      <button type="button" className={iconBtn} title="عرض" aria-label={`عرض عقد ${r.employeeName}`} onClick={() => setDetailsId(r.id)}><Eye aria-hidden="true" className="h-4 w-4" /></button>
                      <button type="button" className={iconBtn} title="تعديل" aria-label={`تعديل عقد ${r.employeeName}`} onClick={() => openEdit(r.id)}><Pencil aria-hidden="true" className="h-4 w-4" /></button>
                      <button type="button" className={iconBtn} title={r.open ? "غير محدد المدة: لا يُجدَّد" : "تجديد"} aria-label={`تجديد عقد ${r.employeeName}`} disabled={!(r.state === "approved" && !r.open && !r.renewed)} onClick={() => openRenew(r.id)}><RefreshCw aria-hidden="true" className="h-4 w-4" /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* ترقيم الصفحات */}
      <nav aria-label="ترقيم الصفحات"
        className="flex flex-wrap items-center gap-x-(--ui-space-4) gap-y-(--ui-space-2) rounded-(--ui-radius-lg) border border-slate-200 bg-white px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-control) text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <label className="inline-flex items-center gap-(--ui-space-2)">
          إظهار
          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="عدد السجلات في الصفحة"
            className="h-8 rounded-(--ui-radius-md) border border-slate-300 bg-white px-(--ui-space-2) text-(length:--ui-font-size-control) tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-slate-600 dark:bg-slate-800">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="tabular-nums" aria-live="polite">
          {rows.length === 0 ? "لا توجد عقود" : `عرض ${win.start + 1}–${win.end} من أصل ${rows.length} عقد`}
        </span>
        <div className="ms-auto flex items-center gap-(--ui-space-1)">
          <button type="button" className={pageBtn} aria-label="الصفحة الأولى" title="الصفحة الأولى" disabled={win.page <= 1} onClick={() => setPage(1)}><ChevronsRight aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" className={pageBtn} aria-label="الصفحة السابقة" title="الصفحة السابقة" disabled={win.page <= 1} onClick={() => setPage(win.page - 1)}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
          {pageButtons(win.page, win.pages).map((n, i) => n === null
            ? <span key={`gap-${i}`} aria-hidden="true" className="px-(--ui-space-1) text-slate-400">…</span>
            : (
              <button key={n} type="button" aria-label={`الصفحة ${n}`} aria-current={n === win.page ? "page" : undefined} onClick={() => setPage(n)}
                className={`${pageBtn} ${n === win.page ? "border-primary-700! bg-primary-700! font-(weight:--ui-font-weight-semibold) text-white! dark:border-primary-600! dark:bg-primary-600!" : ""}`}>{n}</button>
            ))}
          <button type="button" className={pageBtn} aria-label="الصفحة التالية" title="الصفحة التالية" disabled={win.page >= win.pages} onClick={() => setPage(win.page + 1)}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" className={pageBtn} aria-label="الصفحة الأخيرة" title="الصفحة الأخيرة" disabled={win.page >= win.pages} onClick={() => setPage(win.pages)}><ChevronsLeft aria-hidden="true" className="h-4 w-4" /></button>
        </div>
      </nav>
      {formFor && (
        <ContractFormDialog contract={formFor.contract} policy={policy} perms={perms} onClose={() => setFormFor(null)}
          onSaved={(c, message) => { setFormFor(null); setSelectedId(c.id); refresh(message); }} />
      )}
      {detailsId && (
        <ContractDetailsDialog id={detailsId} policy={policy} perms={perms} today={today} onClose={() => setDetailsId(null)}
          onPrint={printContract} onChanged={(m, tone) => refresh(m, tone)} />
      )}
      {renewing && (
        <ContractRenewDialog contract={renewing.contract} suggestion={renewing.suggestion} policy={policy} perms={perms} onClose={() => setRenewing(null)}
          onRenewed={(c, message) => { setRenewing(null); setSelectedId(c.id); refresh(message); }} />
      )}
      {terminating && (
        <ContractTerminateDialog contract={terminating} today={today} onClose={() => setTerminating(null)}
          onTerminated={(_c, message) => { setTerminating(null); refresh(message); }} />
      )}
      {historyFor && (
        <EmployeeContractsHistoryDialog employeeId={historyFor.employeeId} employeeName={historyFor.employeeName} policy={policy} today={today}
          onClose={() => setHistoryFor(null)} onOpen={(cid) => { setHistoryFor(null); setDetailsId(cid); }} />
      )}
    </div>
  );
}

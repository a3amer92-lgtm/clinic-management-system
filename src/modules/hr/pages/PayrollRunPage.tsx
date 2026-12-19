import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import { Link } from "react-router-dom";
import {
  AlertTriangle, Archive, BarChart3, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ClipboardCheck, FileSpreadsheet, History, Info, Lock, Printer,
  ReceiptText, RefreshCw, Search, Send, ShieldAlert, Wallet,
} from "lucide-react";
import RowContextMenu, { type CloseReason, type ContextMenuItem } from "../components/RowContextMenu";
import { Badge, Button, Input, Modal, Select } from "../../../shared/ui";
import { useAuth } from "../../../auth/AuthContext";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { ARABIC_MONTHS } from "../services/attendanceDetails";
import { buildPayroll, loadPayrollSources } from "../services/payrollData";
import {
  CALC_STATUS_LABEL, approvalBlockers, summarizePayroll, type CalcStatus, type EmployeePayroll,
} from "../services/payrollCalc";
import {
  approvePayrollRun, approvePayrollRunExceptionally, closePayrollRun, listPayrollRuns, liveRunStatus, LIVE_RUN_STATUS_LABEL,
  recordRunDisbursement, runStatusLabel, sendRunToDisbursement, type PayrollRunSnapshot,
} from "../services/payrollRunsStore";
import { currencyLabel, monthLabel, payslipHtml, registerHtml, type PrintMeta } from "../services/payrollPrint";
import { downloadPayrollXlsx } from "../services/payrollExport";
import { printHtml, tdClass as baseTd, thClass as baseTh } from "../components/ledgerStyles";
import PayslipModal from "../components/payroll/PayslipModal";
import { RESPONSIBLE_LABEL, resolveStageResponsible, type PayrollStage } from "../services/payrollSettingsStore";
import { Money, StatusBadge, Tip } from "../components/payroll/payrollUi";
import {
  ApprovedRunSummaryModal, CloseRunModal, ExceptionalApprovalModal, RecordDisbursementModal, SendToDisbursementModal,
} from "../components/payroll/PayrollRunModals";
import { fmtMoney } from "../services/salaryCalc";

type SortKey = "zk" | "name" | "dept" | "job" | "base" | "earn" | "ded" | "net" | "status";
type StatusFilter = "all" | "eligible" | "ineligible";
const STATUS_RANK: Record<CalcStatus, number> = { eligible: 0, review: 1, ineligible: 2 };
const PAGE_SIZES = [25, 50, 100];

/** إظهار/إخفاء الملخص: نفس آلية شاشة الحضور والانصراف (مفتاح تخزين محلي، والافتراضي مخفي). */
const SUMMARY_KEY = "clinic.hr.payroll.showSummary";
function readShowSummary(): boolean {
  try { return localStorage.getItem(SUMMARY_KEY) === "1"; } catch { return false; }
}
/** نفس زر «الملخص» في شاشة الحضور والانصراف، بارتفاع أزرار هذا الشريط (28px). */
const SUMMARY_BTN =
  "h-7 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 " +
  "text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:pointer-events-none " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400";

/** إجراءات المسير. حالياً أي مستخدم مسجَّل (admin) يملك كل الإجراءات؛ هذه الدالة هي نقطة الربط المستقبلية بنظام الأدوار والصلاحيات. */
type PayrollAction = "approve" | "approveExceptional" | "sendToDisbursement" | "recordDisbursement" | "close";
const STAGE_TONE: Record<PayrollRunSnapshot["status"], "emerald" | "sky" | "slate"> = { approved: "emerald", pending_disbursement: "sky", disbursed: "emerald", closed: "slate" };

const sortValue = (e: EmployeePayroll, k: SortKey): string | number => {
  switch (k) {
    case "zk": return Number.isFinite(Number(e.zkCode)) && e.zkCode.trim() !== "" ? Number(e.zkCode) : e.zkCode;
    case "name": return e.name;
    case "dept": return e.department;
    case "job": return e.jobTitle;
    case "base": return e.baseSalary ?? Number.NEGATIVE_INFINITY;
    case "earn": return e.totalEarnings ?? Number.NEGATIVE_INFINITY;
    case "ded": return e.totalDeductions ?? Number.NEGATIVE_INFINITY;
    case "net": return e.net ?? Number.NEGATIVE_INFINITY;
    case "status": return STATUS_RANK[e.status];
  }
};

function SummaryCard({ label, value, hint, tone = "slate", unconfigured = false, compact = false }: {
  label: string; value: React.ReactNode; hint?: string; tone?: "slate" | "primary"; unconfigured?: boolean; compact?: boolean;
}) {
  return (
    <div className={`border ${compact ? "rounded-xl px-3 py-1.5" : "rounded-(--ui-radius-lg) px-(--ui-card-padding) py-(--ui-space-3)"} ${tone === "primary"
      ? "border-primary-200 bg-primary-50 dark:border-primary-800 dark:bg-primary-950/30" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"}`}>
      <div className={`${compact ? "text-[11.5px] leading-4" : "text-(length:--ui-font-size-helper)"} text-slate-500 dark:text-slate-400`}>{label}</div>
      <div className={`${compact ? "mt-0.5 text-sm leading-5 whitespace-nowrap" : "mt-(--ui-space-1) text-(length:--ui-font-size-section-title)"} font-(weight:--ui-font-weight-semibold) ${unconfigured ? "text-amber-700 dark:text-amber-400" : "text-slate-800 dark:text-slate-100"}`}>{value}</div>
      {hint && <div className={`${compact ? "mt-0.5 leading-4" : "mt-(--ui-space-1)"} text-(length:--ui-font-size-caption) text-slate-400 dark:text-slate-500`}>{hint}</div>}
    </div>
  );
}

/** مقاسات الشاشة المرجعية «الخصومات والإضافات»: أزرار وحقول بارتفاع 28px ونص 11.5px (تُطبَّق محلياً على هذه الشاشة فقط). */
const COMPACT_VARS = "[--ui-button-height-sm:1.75rem] [--ui-input-height:1.75rem] [--ui-select-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-control-padding-x:0.5rem]";

export default function PayrollRunPage() {
  const { user } = useAuth();
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [sources, setSources] = useState(loadPayrollSources);
  // النافذة تبقى مركّبة وهي مخفية (Activity)؛ فتُعاد قراءة المصادر الحالية (الكارت/الحركات/البنود/الإعدادات) كلما ظهرت،
  // وإلا ظلّت لقطة لحظة الفتح الأولى ولم تظهر أي حركة أو تعديل كارت تم بعدها. (القراءة فقط، والحساب دالة نقية فلا تكرار.)
  useEffect(() => { setSources(loadPayrollSources()); }, []);
  const [runsVersion, setRunsVersion] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // الفلاتر
  const [dept, setDept] = useState("");
  const [qName, setQName] = useState("");
  const [qCode, setQCode] = useState("");
  const [qNid, setQNid] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "zk", dir: 1 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showSummary, setShowSummary] = useState(readShowSummary);
  const [summaryMenu, setSummaryMenu] = useState<{ x: number; y: number } | null>(null);
  const summaryClosedAt = useRef(0);
  const [approvedSummaryOpen, setApprovedSummaryOpen] = useState(false);
  function toggleSummary() {
    const next = !showSummary;
    setShowSummary(next);
    try { localStorage.setItem(SUMMARY_KEY, next ? "1" : "0"); } catch { /* التخزين غير متاح */ }
  }

  // النوافذ
  const [slipId, setSlipId] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [runsOpen, setRunsOpen] = useState(false);
  // قائمة إجراءات أيقونة التفاصيل (زر الماوس الأيمن)
  const [excOpen, setExcOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState<{ emp: EmployeePayroll; x: number; y: number; anchor: HTMLElement } | null>(null);

  const runs = useMemo(() => listPayrollRuns(), [runsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const approved = useMemo(() => runs.find((r) => r.year === year && r.month === month) ?? null, [runs, year, month]);
  /** المسير المعتمد لا يُعاد احتسابه: يُعرض من لقطته الثابتة. */
  const live = useMemo(() => (approved ? null : buildPayroll(sources, year, month)), [approved, sources, year, month]);
  const all = useMemo(() => (approved ? approved.employees : live?.employees ?? []), [approved, live]);
  const settings = approved ? approved.settings : sources.settings;
  const excludedInactive = live?.excludedInactive ?? 0;
  const cur = currencyLabel(settings.general.currency);

  const departments = useMemo(() => [...new Set(all.map((e) => e.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")), [all]);
  const years = useMemo(() => {
    const set = new Set<number>([today.getFullYear() - 2, today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1, year, ...runs.map((r) => r.year)]);
    return [...set].sort((a, b) => b - a);
  }, [runs, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const n = normalizeArabic(qName);
    const list = all.filter((e) => {
      if (dept && e.department !== dept) return false;
      if (n && !normalizeArabic(e.name).includes(n)) return false;
      if (qCode.trim() && !e.zkCode.includes(qCode.trim())) return false;
      if (qNid.trim() && !e.nationalId.includes(qNid.trim())) return false;
      if (statusFilter === "eligible" && e.status !== "eligible") return false;
      if (statusFilter === "ineligible" && e.status === "eligible") return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const x = sortValue(a, sort.key), y = sortValue(b, sort.key);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ar", { numeric: true });
      return c * sort.dir || a.name.localeCompare(b.name, "ar");
    });
  }, [all, dept, qName, qCode, qNid, statusFilter, sort]);

  const totals = useMemo(() => summarizePayroll(filtered), [filtered]);
  const wholeTotals = useMemo(() => summarizePayroll(all), [all]);
  const blockers = useMemo(() => approvalBlockers(all), [all]);
  const runStatus = approved ? runStatusLabel(approved) : LIVE_RUN_STATUS_LABEL[liveRunStatus(all)];
  const runTone = approved
    ? STAGE_TONE[approved.status]
    : ({ draft: "slate", needsReview: "amber", ready: "sky" } as const)[liveRunStatus(all)];

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages);
  const rows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const from = filtered.length ? (safePage - 1) * pageSize + 1 : 0;
  const to = Math.min(safePage * pageSize, filtered.length);

  const f = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const toggleExpand = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const expandRow = (id: string) => setExpanded((s) => (s.has(id) ? s : new Set(s).add(id)));

  /** بعد حذف عمود السهم: نقر الصف (أو Enter/Space عليه) يفتح/يغلق بنود الراتب، وتُستثنى الأزرار والروابط داخله. */
  const rowToggleProps = (id: string, open: boolean) => ({
    "aria-expanded": open,
    tabIndex: 0,
    onClick: (ev: MouseEvent<HTMLTableRowElement>) => {
      if ((ev.target as HTMLElement).closest("button, a, input, select")) return;
      toggleExpand(id);
    },
    onKeyDown: (ev: KeyboardEvent<HTMLTableRowElement>) => {
      if (ev.target !== ev.currentTarget) return;
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggleExpand(id); }
    },
  });

  // ── قائمة الإجراءات: «مراجعة» تفتح بنود الراتب للموظف نفسه، و«اعتماد» واجهة فقط (لا اعتماد فردي في النظام الحالي) ──
  const can = (_action: PayrollAction) => !!user; // eslint-disable-line @typescript-eslint/no-unused-vars
  const actor = user?.name || user?.username || "admin";
  const canDecide = can("approve");
  /** تلميح الجهة المسؤولة عن المرحلة (من إعدادات الاعتماد والصرف الحالية). معلوماتي فقط: لا يمنع أي إجراء. */
  const stageHint = (stage: PayrollStage) => {
    const r = resolveStageResponsible(sources.settings, stage);
    return r ? `المسؤول عن هذه المرحلة: ${RESPONSIBLE_LABEL[r]}` : undefined;
  };
  function openRowMenu(ev: MouseEvent<HTMLElement>, emp: EmployeePayroll) {
    ev.preventDefault();
    ev.stopPropagation();
    setRowMenu({ emp, x: ev.clientX, y: ev.clientY, anchor: ev.currentTarget });
  }
  function openRowMenuByKey(ev: KeyboardEvent<HTMLElement>, emp: EmployeePayroll) {
    if (ev.key !== "ContextMenu" && !(ev.shiftKey && ev.key === "F10")) return;
    ev.preventDefault();
    ev.stopPropagation();
    const r = ev.currentTarget.getBoundingClientRect();
    setRowMenu({ emp, x: r.left + r.width / 2, y: r.top + r.height / 2, anchor: ev.currentTarget });
  }
  function closeRowMenu(reason: CloseReason) {
    const anchor = rowMenu?.anchor;
    setRowMenu(null);
    if (reason === "escape") anchor?.focus({ preventScroll: true });
  }
  function rowMenuItems(emp: EmployeePayroll): ContextMenuItem[] {
    const locked = !!approved;
    return [
      {
        key: "review", label: "مراجعة", icon: <ClipboardCheck />,
        disabled: locked, hint: "الرواتب معتمدة ولا تُعدَّل",
        onSelect: () => expandRow(emp.employeeId),
      },
      {
        key: "approve", label: "اعتماد", icon: <CheckCircle2 />,
        disabled: locked || !canDecide || emp.status !== "eligible",
        hint: locked ? "الرواتب معتمدة ولا تُعدَّل" : !canDecide ? "ليست لديك صلاحية الاعتماد" : `الحالة: ${CALC_STATUS_LABEL[emp.status]}`,
        onSelect: () => setNotice({ ok: false, text: `اعتماد راتب «${emp.name}» منفرداً غير مفعّل بعد؛ تُعتمد الرواتب كاملة من زر «مراجعة واعتماد الرواتب».` }),
      },
    ];
  }

  const meta: PrintMeta = useMemo(() => ({
    year, month, settings, approved: !!approved, approvedAt: approved?.approvedAt, approvedBy: approved?.approvedBy,
  }), [year, month, settings, approved]);

  function recalc() {
    setSources(loadPayrollSources());
    setNotice({ ok: true, text: "تمت إعادة احتساب الرواتب من البيانات الحالية." });
  }

  function approve() {
    if (approved) return;
    let src = sources;
    if (sources.settings.approval.recalcBeforeApproval) { src = loadPayrollSources(); setSources(src); }
    const fresh = buildPayroll(src, year, month);
    const res = approvePayrollRun({
      year, month, employees: fresh.employees, settings: fresh.settings,
      approver: src.settings.approval.recordApprover ? (user?.name ?? "") : null,
    });
    if (!res.ok) { setNotice({ ok: false, text: res.error }); setReviewOpen(false); return; }
    setRunsVersion((v) => v + 1);
    setReviewOpen(false); setConfirmed(false);
    setNotice({ ok: true, text: `تم اعتماد رواتب ${monthLabel(year, month)} وحفظ نسخة ثابتة محلياً.` });
  }

  /** يعيد احتساب المسير من أحدث البيانات قبل الاعتماد إن كان الإعداد مفعّلاً (كما في الاعتماد العادي). */
  function freshForApproval() {
    let src = sources;
    if (sources.settings.approval.recalcBeforeApproval) { src = loadPayrollSources(); setSources(src); }
    return { src, fresh: buildPayroll(src, year, month) };
  }

  function approveExceptionally(input: { reason: string; acknowledged: boolean; manualSalaries: Record<string, { amount: number | string; source: string; reason: string }> }) {
    if (approved || !can("approveExceptional")) return;
    const { fresh } = freshForApproval();
    const res = approvePayrollRunExceptionally({
      year, month, employees: fresh.employees, settings: fresh.settings,
      approver: actor, reason: input.reason, acknowledged: input.acknowledged, manualSalaries: input.manualSalaries,
    });
    if (!res.ok) { setNotice({ ok: false, text: res.error }); return; }
    setRunsVersion((v) => v + 1);
    setExcOpen(false); setReviewOpen(false);
    setNotice({ ok: true, text: `تم اعتماد رواتب ${monthLabel(year, month)} اعتماداً استثنائياً وحفظ نسخة ثابتة وسبب الاعتماد محلياً.` });
  }

  function sendToDisbursement(exceptionalAcknowledged: boolean) {
    if (!approved || !can("sendToDisbursement")) return;
    const res = sendRunToDisbursement({ runId: approved.id, by: actor, exceptionalAcknowledged });
    setSendOpen(false);
    if (!res.ok) { setNotice({ ok: false, text: res.error }); return; }
    setRunsVersion((v) => v + 1);
    setNotice({ ok: true, text: "أُرسلت الرواتب للصرف وحالته «بانتظار الصرف». لم تُسجَّل رواتب مدفوعة بعد." });
  }

  function recordDisbursement(v: { paidDate: string; method: "cash" | "bank" | "other"; reference: string; note: string }) {
    if (!approved || !can("recordDisbursement")) return;
    const res = recordRunDisbursement({ runId: approved.id, by: actor, ...v });
    if (!res.ok) { setNotice({ ok: false, text: res.error }); return; }
    setPayOpen(false);
    setRunsVersion((n) => n + 1);
    setNotice({ ok: true, text: "تم تسجيل الصرف الفعلي للرواتب." });
  }

  function closeRun() {
    if (!approved || !can("close")) return;
    const res = closePayrollRun({ runId: approved.id, by: actor });
    setCloseOpen(false);
    if (!res.ok) { setNotice({ ok: false, text: res.error }); return; }
    setRunsVersion((n) => n + 1);
    setNotice({ ok: true, text: "تم إغلاق الرواتب." });
  }

  const slipEmployee = slipId ? all.find((e) => e.employeeId === slipId) ?? null : null;
  /** نفس خلايا الشاشة المرجعية: رأس px-1.5/py-1.5/11.5px، وبيانات px-1.5/py-1/12px. */
  const th = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
  const td = `${baseTd} px-1.5! py-1! text-xs!`;
  const sortHead = (key: SortKey, label: string, cls = "") => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={`${th} ${cls}`}>
      <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
        {label}
        {sort.key === key ? (sort.dir === 1 ? <ChevronUp className="size-3" aria-hidden /> : <ChevronDown className="size-3" aria-hidden />) : <ChevronDown className="size-3 opacity-30" aria-hidden />}
      </button>
    </th>
  );

  const pageNumbers = useMemo(() => {
    const start = Math.max(1, Math.min(safePage - 2, pages - 4));
    return Array.from({ length: Math.min(5, pages) }, (_, i) => start + i);
  }, [safePage, pages]);

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] flex-col gap-2">
      {/* الإجراءات */}
      <div className={`flex flex-wrap items-center gap-1.5 ${COMPACT_VARS}`}>
        <Badge tone={runTone} size="sm" dot>{`الرواتب: ${runStatus}`}</Badge>
        <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
          {approved ? `اعتُمد ${new Date(approved.approvedAt).toLocaleString("ar-EG")}${approved.approvedBy ? ` — ${approved.approvedBy}` : ""}` : `${monthLabel(year, month)} — احتساب تجريبي من البيانات الحالية، وليس اعتماداً مالياً`}
        </span>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" icon={<History className="size-3.5" aria-hidden />} onClick={() => setRunsOpen(true)}>الرواتب السابقة{runs.length ? ` (${runs.length})` : ""}</Button>
          <Button size="sm" variant="outline" icon={<RefreshCw className="size-3.5" aria-hidden />} onClick={recalc} disabled={!!approved} title={approved ? "الرواتب المعتمدة ثابتة ولا يُعاد احتسابها" : undefined}>إعادة الاحتساب</Button>
          <Button size="sm" variant="outline" icon={<FileSpreadsheet className="size-3.5" aria-hidden />}
            onClick={() => { downloadPayrollXlsx(filtered, meta).catch(() => setNotice({ ok: false, text: "تعذّر إنشاء ملف Excel." })); }} disabled={filtered.length === 0}>تصدير Excel</Button>
          <Button size="sm" variant="outline" icon={<Printer className="size-3.5" aria-hidden />} onClick={() => printHtml(registerHtml(filtered, meta))} disabled={filtered.length === 0}>طباعة</Button>
          <Button size="sm" icon={approved ? <Lock className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />} onClick={() => { setConfirmed(false); setReviewOpen(true); }} disabled={!!approved || all.length === 0} title={approved ? undefined : stageHint("review")}>
            {approved ? "الرواتب معتمدة" : "مراجعة واعتماد الرواتب"}
          </Button>
          {!approved && blockers.length > 0 && all.length > 0 && (
            <Button size="sm" variant="outline" icon={<ShieldAlert className="size-3.5 text-amber-600" aria-hidden />} onClick={() => setExcOpen(true)} title={stageHint("review")}>اعتماد استثنائي</Button>
          )}
          <button type="button" aria-haspopup="menu" aria-expanded={!!summaryMenu} className={SUMMARY_BTN} title="الملخص" aria-label="الملخص"
            onClick={(ev) => {
              if (performance.now() - summaryClosedAt.current < 200) return; // الضغط على الزر نفسه أثناء فتح القائمة يغلقها فقط
              const r = ev.currentTarget.getBoundingClientRect();
              setSummaryMenu({ x: r.left, y: r.bottom });
            }}>
            <BarChart3 aria-hidden="true" className="size-3.5" />الملخص
            <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${summaryMenu ? "rotate-180" : ""}`} />
          </button>
          {approved?.status === "approved" && <Button size="sm" icon={<Send className="size-3.5" aria-hidden />} onClick={() => setSendOpen(true)} title={stageHint("send")}>إرسال للصرف</Button>}
          {approved?.status === "pending_disbursement" && <Button size="sm" variant="success" icon={<Wallet className="size-3.5" aria-hidden />} onClick={() => setPayOpen(true)} title={stageHint("disburse")}>تسجيل الصرف</Button>}
          {approved?.status === "disbursed" && <Button size="sm" variant="outline" icon={<Archive className="size-3.5" aria-hidden />} onClick={() => setCloseOpen(true)}>إغلاق الرواتب</Button>}
        </div>
      </div>

      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-3 py-1.5 text-xs ${notice.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"}`}>{notice.text}</div>
      )}
      {!approved && !settings.updatedAt && (
        <div role="note" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>لم تُحفظ إعدادات الرواتب بعد، فلا تُطبَّق سياسات الخصم والإضافي، وأي غياب أو تأخير سيُعلَّم «يحتاج مراجعة». <Link to="/settings/hr/payroll-settings" className="font-(weight:--ui-font-weight-semibold) underline">فتح إعدادات الرواتب</Link></span>
        </div>
      )}

      {/* الفلاتر */}
      <section aria-label="الفلاتر" className={`grid gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 dark:border-slate-800 dark:bg-slate-900 ${COMPACT_VARS} [--ui-font-size-helper:11px] [&_label]:mb-0.5`}>
        <Select label="السنة" value={String(year)} options={years.map((y) => ({ value: String(y), label: String(y) }))} onChange={(e) => { setYear(Number(e.target.value)); setPage(1); }} />
        <Select label="الشهر" value={String(month)} options={ARABIC_MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} onChange={(e) => { setMonth(Number(e.target.value)); setPage(1); }} />
        <Select label="القسم" value={dept} placeholder="جميع الأقسام" options={departments.map((d) => ({ value: d, label: d }))} onChange={(e) => f(setDept)(e.target.value)} />
        <Input label="اسم الموظف" value={qName} placeholder="بحث بالاسم" icon={<Search className="size-4" aria-hidden />} onChange={(e) => f(setQName)(e.target.value)} />
        <Input label="كود الموظف" value={qCode} inputMode="numeric" placeholder="كود ZK" onChange={(e) => f(setQCode)(e.target.value)} />
        <Input label="الرقم القومي" value={qNid} inputMode="numeric" placeholder="الرقم القومي" onChange={(e) => f(setQNid)(e.target.value)} />
        <Select label="الحالة" value={statusFilter}
          options={[{ value: "all", label: "الكل" }, { value: "eligible", label: "مؤهل للصرف" }, { value: "ineligible", label: "غير مؤهل للصرف" }]}
          onChange={(e) => f(setStatusFilter)(e.target.value as StatusFilter)} />
      </section>

      {/* بطاقات الملخص */}
      {showSummary && <section id="payroll-summary" aria-label="ملخص الرواتب" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <SummaryCard compact label="عدد الموظفين" value={<span className="tabular-nums">{totals.employees}</span>} hint={`${totals.eligible} مؤهل — ${totals.employees - totals.eligible} غير مؤهل`} />
        <SummaryCard compact label="إجمالي المستحقات" value={<Money value={totals.calculated ? totals.earnings : null} />} hint={`محسوب لـ ${totals.calculated} من ${totals.employees} (${cur})`} />
        <SummaryCard compact label="إجمالي الاستقطاعات" value={<Money value={totals.calculated ? totals.deductions : null} />} hint={`محسوب لـ ${totals.calculated} من ${totals.employees} (${cur})`} />
        <SummaryCard compact tone="primary" label="صافي الرواتب" value={<Money value={totals.calculated ? totals.net : null} />} hint={`محسوب لـ ${totals.calculated} من ${totals.employees} (${cur})`} />
        <SummaryCard compact label="التأمينات" value="غير مُعدّة" unconfigured hint="لا قواعد ولا مصادر بيانات" />
        <SummaryCard compact label="الضرائب" value="غير مُعدّة" unconfigured hint="لا قواعد ولا مصادر بيانات" />
      </section>}
      {excludedInactive > 0 && <p className="text-[11.5px] text-slate-500 dark:text-slate-400">استُبعد {excludedInactive} موظف غير نشط (كارت الموظف) من الرواتب.</p>}

      {/* الجدول */}
      <section aria-label="جدول الرواتب" className="min-h-[320px] flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[1040px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              {sortHead("zk", "كود ZK", "w-[70px]")}
              {sortHead("name", "اسم الموظف", "min-w-40")}
              {sortHead("dept", "القسم")}
              {sortHead("job", "المسمى الوظيفي")}
              {sortHead("base", "الراتب الأساسي")}
              {sortHead("earn", "إجمالي المستحقات")}
              {sortHead("ded", "إجمالي الاستقطاعات")}
              {sortHead("net", "صافي الراتب")}
              {sortHead("status", approved ? "حالة الاعتماد" : "حالة الاحتساب")}
              <th scope="col" className={`${th} w-10 px-0!`}><span className="sr-only">قسيمة الراتب</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={10} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                {all.length === 0 ? "لا يوجد موظفون لاحتساب رواتبهم. أضف الموظفين من الإعدادات ← الموارد البشرية." : "لا توجد نتائج مطابقة للفلاتر الحالية."}
              </td></tr>
            ) : rows.map((e) => {
              const open = expanded.has(e.employeeId);
              return (
                <Fragment key={e.employeeId}>
                  <tr {...rowToggleProps(e.employeeId, open)} title="اضغط على الصف لعرض بنود الراتب"
                    className="cursor-pointer border-y border-slate-200/80 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 dark:hover:bg-slate-800/40">
                    <td className={`${td} text-center tabular-nums`}><span dir="ltr">{e.zkCode}</span></td>
                    <td className={`${td} whitespace-nowrap font-(weight:--ui-font-weight-semibold) text-slate-900 dark:text-slate-50`}><EmployeeNameLink employeeId={e.employeeId} onSingleClick={() => toggleExpand(e.employeeId)}>{e.name}</EmployeeNameLink></td>
                    <td className={td}>{e.department || "—"}</td>
                    <td className={td}>{e.jobTitle || "—"}</td>
                    <td className={`${td} whitespace-nowrap text-center`}><Money value={e.baseSalary} /></td>
                    <td className={`${td} whitespace-nowrap text-center`}><Money value={e.totalEarnings} /></td>
                    <td className={`${td} whitespace-nowrap text-center`}><Money value={e.totalDeductions} /></td>
                    <td className={`${td} whitespace-nowrap text-center`}>
                      <Money value={e.net} strong />
                      {e.manual && <Badge tone="amber" size="sm" className="ms-(--ui-space-1)">مبلغ يدوي</Badge>}
                    </td>
                    <td className={`${td} text-center`}>
                      {approved
                        ? <span title={`حالة الاحتساب وقت الاعتماد: ${CALC_STATUS_LABEL[e.status]}`}><Badge tone="emerald" size="sm" dot>معتمد</Badge></span>
                        : <StatusBadge status={e.status} />}
                    </td>
                    <td className={`${td} px-0! text-center align-middle`}>
                      <Tip label="عرض قسيمة الراتب">
                        <button type="button" aria-label={`عرض قسيمة الراتب: ${e.name}`} aria-haspopup="menu" aria-expanded={rowMenu?.emp.employeeId === e.employeeId}
                          title="زر الماوس الأيمن للإجراءات"
                          onClick={() => setSlipId(e.employeeId)}
                          onContextMenu={(ev) => openRowMenu(ev, e)}
                          onKeyDown={(ev) => openRowMenuByKey(ev, e)}
                          className="inline-flex size-6 items-center justify-center rounded-md text-primary-700 hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-primary-300 dark:hover:bg-primary-950/40">
                          <ReceiptText className="size-3.5" aria-hidden />
                        </button>
                      </Tip>
                    </td>
                  </tr>
                  {open && (
                    <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                      <td colSpan={10} className="px-3 py-2">
                        <div className="grid gap-(--ui-section-gap) md:grid-cols-2">
                          <div>
                            <h4 className="mb-(--ui-space-1) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-700 dark:text-slate-200">بنود الراتب</h4>
                            {e.lines.length === 0 ? <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد بنود محتسبة.</p> : (
                              <ul className="divide-y divide-slate-200 text-(length:--ui-font-size-control) dark:divide-slate-700">
                                {e.lines.map((l, k) => (
                                  <li key={k} className="flex justify-between gap-(--ui-space-3) py-(--ui-space-1)">
                                    <span>{l.label} <span className="text-(length:--ui-font-size-caption) text-slate-400">({l.group === "earning" ? "مستحق" : "استقطاع"} — {l.detail})</span></span>
                                    <Money value={l.amount} />
                                  </li>
                                ))}
                              </ul>
                            )}
                            <p className="mt-(--ui-space-1) text-(length:--ui-font-size-caption) text-amber-700 dark:text-amber-400">{e.notConfigured.join("، ")}: غير مُعدّة ولم تدخل الحساب.</p>
                            {e.manual && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-amber-800 dark:text-amber-300">صافٍ يدوي معتمد: <Money value={e.manual.amount} /> — المصدر: {e.manual.source} — السبب: {e.manual.reason} (أدخله {e.manual.enteredBy}).</p>}
                          </div>
                          <div>
                            <h4 className="mb-(--ui-space-1) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-700 dark:text-slate-200">{CALC_STATUS_LABEL[e.status]}</h4>
                            {e.issues.length === 0 ? <p className="text-(length:--ui-font-size-helper) text-slate-500">لا توجد ملاحظات.</p> : (
                              <ul className="list-disc ps-(--ui-space-5) text-(length:--ui-font-size-helper) text-slate-700 dark:text-slate-300">
                                {e.issues.map((i, k) => <li key={k} className={i.level === "blocking" ? "text-rose-700 dark:text-rose-400" : ""}>{i.message}</li>)}
                              </ul>
                            )}
                            {e.notes.length > 0 && <ul className="mt-(--ui-space-1) list-disc ps-(--ui-space-5) text-(length:--ui-font-size-caption) text-slate-500">{e.notes.map((n, k) => <li key={k}>{n}</li>)}</ul>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr className="bg-slate-100 font-(weight:--ui-font-weight-semibold) dark:bg-slate-800">
                <td colSpan={4} className={`${td} text-start`}>الإجمالي ({totals.calculated} من {totals.employees} موظف محسوب) — {cur}</td>
                <td className={`${td} text-center`}><Money value={totals.calculated ? totals.base : null} strong /></td>
                <td className={`${td} text-center`}><Money value={totals.calculated ? totals.earnings : null} strong /></td>
                <td className={`${td} text-center`}><Money value={totals.calculated ? totals.deductions : null} strong /></td>
                <td className={`${td} text-center`}><Money value={totals.calculated ? totals.net : null} strong /></td>
                <td className={td} />
                <td className={`${td} px-0!`} />
              </tr>
            </tfoot>
          )}
        </table>
      </section>

      {/* الترقيم */}
      <nav aria-label="الترقيم" className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 ${COMPACT_VARS}`}>
        <span className="tabular-nums" aria-live="polite">عرض {from} - {to} من {filtered.length} موظف</span>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" aria-label="الصفحة السابقة" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} icon={<ChevronRight className="size-3.5" aria-hidden />}><span className="sr-only">السابق</span></Button>
          {pageNumbers.map((n) => (
            <Button key={n} variant={n === safePage ? "primary" : "outline"} size="sm" aria-current={n === safePage ? "page" : undefined} onClick={() => setPage(n)}>{n}</Button>
          ))}
          <Button variant="outline" size="sm" aria-label="الصفحة التالية" disabled={safePage >= pages} onClick={() => setPage(safePage + 1)} icon={<ChevronLeft className="size-3.5" aria-hidden />}><span className="sr-only">التالي</span></Button>
        </div>
        <label className="flex items-center gap-2">
          <span>الصفوف في الصفحة</span>
          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="h-7 rounded-lg border border-slate-300 bg-white px-1.5 text-xs dark:border-slate-600 dark:bg-slate-800">
            {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </nav>

      {excOpen && !approved && (
        <ExceptionalApprovalModal open employees={all} year={year} month={month} currency={cur} actor={actor} onClose={() => setExcOpen(false)} onConfirm={approveExceptionally} />
      )}
      {sendOpen && approved && <SendToDisbursementModal open run={approved} onClose={() => setSendOpen(false)} onConfirm={sendToDisbursement} />}
      {payOpen && approved && <RecordDisbursementModal open run={approved} onClose={() => setPayOpen(false)} onConfirm={recordDisbursement} />}
      {closeOpen && approved && <CloseRunModal open run={approved} onClose={() => setCloseOpen(false)} onConfirm={closeRun} />}

      {summaryMenu && (
        <RowContextMenu x={summaryMenu.x} y={summaryMenu.y} label="قائمة الملخص"
          onClose={(reason) => { if (reason === "outside") summaryClosedAt.current = performance.now(); setSummaryMenu(null); }}
          items={[
            { key: "monthly", label: showSummary ? "الملخص الشهري (ظاهر)" : "الملخص الشهري", icon: <BarChart3 className="size-3.5" aria-hidden />, onSelect: toggleSummary },
            { key: "approved", label: "ملخص الرواتب المعتمدة", icon: <ClipboardCheck className="size-3.5" aria-hidden />, onSelect: () => setApprovedSummaryOpen(true) },
          ]} />
      )}
      <ApprovedRunSummaryModal open={approvedSummaryOpen} run={approved} year={year} month={month} onClose={() => setApprovedSummaryOpen(false)} />

      {rowMenu && (
        <RowContextMenu x={rowMenu.x} y={rowMenu.y} label={`إجراءات الموظف ${rowMenu.emp.name}`} onClose={closeRowMenu} items={rowMenuItems(rowMenu.emp)} />
      )}

      {/* قسيمة الراتب: Modal داخل نفس الشاشة، فتبقى الفلاتر وموضع الجدول كما هما */}
      <PayslipModal key={slipId ?? "none"} employee={slipEmployee} meta={{ year, month, settings, approved: !!approved }} onClose={() => setSlipId(null)}
        onPrint={(e) => printHtml(payslipHtml(e, meta))} />

      {/* مراجعة واعتماد */}
      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} size="xl" title="مراجعة واعتماد الرواتب" subtitle={monthLabel(year, month)} icon={<CheckCircle2 className="size-4" aria-hidden />}
        footer={<>
          <Button variant="outline" onClick={() => setReviewOpen(false)}>رجوع</Button>
          {blockers.length > 0 && <Button variant="outline" icon={<ShieldAlert className="size-4 text-amber-600" aria-hidden />} onClick={() => { setReviewOpen(false); setExcOpen(true); }}>اعتماد استثنائي</Button>}
          <Button icon={<Lock className="size-4" aria-hidden />} onClick={approve}
            disabled={blockers.length > 0 || (settings.approval.requireConfirmation && !confirmed)}>اعتماد الرواتب</Button>
        </>}>
        <div className="flex flex-col gap-2 text-xs">
          <div className="grid grid-cols-2 gap-(--ui-component-gap) sm:grid-cols-4">
            <SummaryCard compact label="الموظفون" value={<span className="tabular-nums">{wholeTotals.employees}</span>} />
            <SummaryCard compact label="مؤهل" value={<span className="tabular-nums">{wholeTotals.eligible}</span>} />
            <SummaryCard compact label="يحتاج مراجعة" value={<span className="tabular-nums">{wholeTotals.review}</span>} />
            <SummaryCard compact label="غير مؤهل" value={<span className="tabular-nums">{wholeTotals.ineligible}</span>} />
          </div>
          <div className="grid grid-cols-3 gap-(--ui-component-gap)">
            <SummaryCard compact label="المستحقات" value={<Money value={wholeTotals.calculated ? wholeTotals.earnings : null} />} />
            <SummaryCard compact label="الاستقطاعات" value={<Money value={wholeTotals.calculated ? wholeTotals.deductions : null} />} />
            <SummaryCard compact tone="primary" label="الصافي" value={<Money value={wholeTotals.calculated ? wholeTotals.net : null} />} />
          </div>
          {blockers.length > 0 ? (
            <div role="alert" className="rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
              <div className="flex items-center gap-(--ui-space-2) font-(weight:--ui-font-weight-semibold)"><AlertTriangle className="size-4" aria-hidden />لا يمكن اعتماد رواتب بنتائج غير مكتملة</div>
              <p className="mt-(--ui-space-1)">{blockers.join(" ")} يمكنك بعد مراجعة الحالات اعتماد الرواتب كاملة استثنائياً بسبب وإقرار.</p>
              <ul className="mt-(--ui-space-2) max-h-52 list-disc overflow-auto ps-(--ui-space-5) text-(length:--ui-font-size-helper)">
                {all.filter((e) => e.status !== "eligible").slice(0, 40).map((e) => (
                  <li key={e.employeeId}><b>{e.name}</b> ({CALC_STATUS_LABEL[e.status]}): {e.issues.slice(0, 2).map((i) => i.message).join(" — ")}</li>
                ))}
              </ul>
              {all.filter((e) => e.status !== "eligible").length > 40 && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper)">… وغيرهم. صفِّ الجدول بحالة «غير مؤهل للصرف» لمراجعتهم.</p>}
            </div>
          ) : (
            <p className="rounded-(--ui-radius-md) border border-emerald-200 bg-emerald-50 px-(--ui-space-3) py-(--ui-space-2) text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">كل الموظفين مؤهلون للاحتساب. التأمينات والضرائب والسلف غير مُعدّة ولن تدخل الرواتب.</p>
          )}
          <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">النظام يعمل على تخزين المتصفح فقط: الاعتماد محلي لهذا المتصفح ولا يتزامن بين الأجهزة، وليس اعتماداً مركزياً آمناً. بعد الاعتماد تُحفظ نسخة ثابتة ولا يمكن تعديل الرواتب من الواجهة.</p>
          {settings.approval.requireConfirmation && (
            <label className="flex items-center gap-(--ui-space-2)">
              <input type="checkbox" className="size-4 accent-primary-700" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              راجعت النتائج وأؤكد اعتماد الرواتب نهائياً.
            </label>
          )}
        </div>
      </Modal>

      {/* الرواتب السابقة */}
      <Modal open={runsOpen} onClose={() => setRunsOpen(false)} size="xl" title="الرواتب السابقة" subtitle="الرواتب المعتمدة المحفوظة في هذا المتصفح" icon={<History className="size-4" aria-hidden />}>
        {runs.length === 0 ? <p className="py-(--ui-space-6) text-center text-slate-500">لا توجد رواتب معتمدة بعد.</p> : (
          <table className="w-full border-collapse text-xs">
            <thead><tr>{["الشهر", "النوع", "الحالة", "تاريخ الاعتماد", "المعتمِد", "الموظفون", "الصافي", ""].map((h) => <th key={h} className={`${baseTh} px-1.5! py-1.5! text-[11.5px]!`}>{h}</th>)}</tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800">
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center`}>{monthLabel(r.year, r.month)}</td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center`}><Badge tone={r.approvalType === "exceptional" ? "amber" : "emerald"} size="sm">{r.approvalType === "exceptional" ? "استثنائي" : "عادي"}</Badge></td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center`}><Badge tone={STAGE_TONE[r.status]} size="sm" dot>{runStatusLabel(r)}</Badge></td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center tabular-nums`}>{new Date(r.approvedAt).toLocaleString("ar-EG")}</td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center`}>{r.approvedBy || "—"}</td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center tabular-nums`}>{r.totals.employees}</td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center tabular-nums`} dir="ltr">{fmtMoney(r.totals.net)} {currencyLabel(r.currency)}</td>
                  <td className={`${baseTd} px-1.5! py-1! text-xs! text-center`}>
                    <Button size="sm" variant="outline" className="h-6! px-2!" onClick={() => { setYear(r.year); setMonth(r.month); setPage(1); setRunsOpen(false); }}>عرض</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}

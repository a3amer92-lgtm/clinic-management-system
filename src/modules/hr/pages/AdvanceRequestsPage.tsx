import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, CheckCircle2, Clock, Eye, FilePlus2, Pencil, Search, Wallet, XCircle, X } from "lucide-react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useAuth } from "../../../auth/AuthContext";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { fieldClass, tdClass, thClass } from "../components/ledgerStyles";
import { listEmployees } from "../services/employeeDirectory";
import { MAX_INSTALLMENTS, MONTH_NAMES, parseMoney } from "../services/advancesStore";
import { advanceRequestPermissions, effectiveEmployeeId, type AdvanceActor } from "../services/advanceRequestPermissions";
import {
  REQUEST_ACTION_LABEL, REQUEST_STATUS_LABEL, approveRequest, cancelRequest, countForValue, disburseRequest, editRequest, installmentValue, isoDate, listRequests,
  rejectRequest, submitRequest, type AdvanceRequest, type RequestInput, type RequestStatus,
} from "../services/advanceRequestsStore";
import { employeeFinancialSummary } from "../services/advanceRequestFinance";
import { fmtDate, fmtMoney } from "../services/advancesView";

const TH = `${thClass} sticky top-0 z-10 px-1! text-[12.5px]! whitespace-normal! leading-tight`;
const TD = `${tdClass} px-1! text-[12.5px] text-center tabular-nums`;
const TABLE_BOX = "overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const IDENTITY_KEY = "cms.advances.viewerEmployee";

const COLS = [
  ["seq", "رقم الطلب", 8], ["emp", "الموظف", 19], ["date", "تاريخ الطلب", 10], ["amount", "المبلغ المطلوب", 11],
  ["count", "الأقساط المقترحة", 9], ["approved", "المبلغ المعتمد", 11], ["status", "حالة الطلب", 12], ["notes", "ملاحظات", 20],
] as const;

const STATUS_STYLE: Record<RequestStatus, { cls: string; Icon: typeof Clock }> = {
  pending: { cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800", Icon: Clock },
  approved: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800", Icon: CheckCircle2 },
  rejected: { cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800", Icon: XCircle },
  disbursed: { cls: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600", Icon: Wallet },
  cancelled: { cls: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800", Icon: Ban },
};
/** عمود الملاحظات: سبب الرفض للمرفوض، وإلا ملاحظات الطلب. */
const noteOf = (r: AdvanceRequest) => (r.status === "rejected" && r.rejection ? r.rejection.reason : r.notes);

function Pill({ status }: { status: RequestStatus }) {
  const { cls, Icon } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${cls}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden />{REQUEST_STATUS_LABEL[status]}
    </span>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-0.5"><span className="text-[11px] text-slate-500 dark:text-slate-400">{label}</span><span className="text-sm font-medium break-words">{children}</span></div>
);
const when = (iso: string) => (iso ? `${iso.slice(11, 16)} ${fmtDate(iso)}` : "—");
const nullMoney = (n: number | null) => (n === null ? "غير متاح" : fmtMoney(n));

type ApproveFields = { amount: string; count: string; value: string; notes: string };
/** يحدّث حقول الاعتماد: تغيير العدد يعيد حساب القسط، وتغيير القسط يحدّد العدد، وتغيير المبلغ يعيد حساب القسط. */
function nextApprove(prev: ApproveFields, p: Partial<ApproveFields>): ApproveFields {
  const a = { ...prev, ...p };
  const amt = parseMoney(a.amount);
  if (!amt) return a;
  const c = Number(a.count);
  const countOk = Number.isInteger(c) && c >= 1 && c <= MAX_INSTALLMENTS && Math.round(amt * 100) >= c;
  if ("value" in p && !("count" in p)) { const v = parseMoney(a.value); const n = v ? countForValue(amt, v) : null; if (n) a.count = String(n); }
  else if (countOk) a.value = installmentValue(amt, c).toFixed(2);
  return a;
}
const approveFor = (r: AdvanceRequest): ApproveFields => ({ amount: String(r.amount), count: String(r.proposedCount), value: installmentValue(r.amount, r.proposedCount).toFixed(2), notes: "" });

type Dialog =
  | { kind: "form"; id: string | null; values: RequestInput; error: string }
  | { kind: "detail"; id: string; action: null | "approve" | "reject" | "disburse"; error: string;
      approve: { amount: string; count: string; value: string; notes: string }; reject: string; disburse: { startMonth: string; startYear: string; bank: string } };

export default function AdvanceRequestsPage() {
  const { user } = useAuth();
  const [viewerId, setViewerId] = useState<string>(() => { try { return sessionStorage.getItem(IDENTITY_KEY) ?? ""; } catch { return ""; } });
  const actor: AdvanceActor = useMemo(() => ({
    username: user?.username ?? "", name: user?.name ?? "", role: user?.role ?? "", employeeId: user?.employeeId ?? null, viewerEmployeeId: viewerId,
  }), [user, viewerId]);
  const perms = advanceRequestPermissions(actor.role);
  const linked = !!actor.employeeId;
  const myId = effectiveEmployeeId(actor);

  const [rows, setRows] = useState<AdvanceRequest[]>(() => listRequests(actor));
  const [employees, setEmployees] = useState(listEmployees);
  const [filters, setFilters] = useState({ query: "", status: "" as "" | RequestStatus, from: "", to: "" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [quick, setQuick] = useState<{ id: string; fields: ApproveFields; error: string } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { menu, rowProps, closeMenu } = useRowContextMenu<AdvanceRequest>();

  const reload = useCallback(() => setRows(listRequests(actor)), [actor]);
  useEffect(reload, [reload]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const chooseIdentity = (id: string) => { setViewerId(id); try { sessionStorage.setItem(IDENTITY_KEY, id); } catch { /* التخزين غير متاح */ } };

  const q = normalizeArabic(filters.query);
  const filtered = rows.filter((r) =>
    (!q || normalizeArabic(r.employeeName).includes(q) || normalizeArabic(r.employeeCode).includes(q)) &&
    (!filters.status || r.status === filters.status) && (!filters.from || r.requestDate >= filters.from) && (!filters.to || r.requestDate <= filters.to));
  const empOptions = employees.map((e) => ({ value: e.id, label: `${e.name} — ${e.zkCode}` }));

  /* ---------- تقديم / تعديل ---------- */
  const openNew = useCallback(() => {
    setEmployees(listEmployees());
    setDialog({ kind: "form", id: null, error: "", values: { employeeId: myId, amount: "", count: "1", notes: "" } });
  }, [myId]);
  const openEdit = (r: AdvanceRequest) => setDialog({ kind: "form", id: r.id, error: "", values: { employeeId: r.employeeId, amount: String(r.amount), count: String(r.proposedCount), notes: r.notes } });

  function submitForm() {
    if (dialog?.kind !== "form") return;
    const res = dialog.id ? editRequest(actor, dialog.id, dialog.values) : submitRequest(actor, dialog.values);
    if (!res.ok) return setDialog({ ...dialog, error: res.error });
    // لا ربط تلقائي بعد: الموظف المختار في النموذج يصبح هوية صاحب الطلبات في هذه الجلسة (لغير HR).
    const owned = !perms.viewAll && !linked;
    if (owned) chooseIdentity(res.value.employeeId);
    setRows(listRequests(owned ? { ...actor, viewerEmployeeId: res.value.employeeId } : actor));
    setSelectedId(res.value.id); setDialog(null);
    setNotice({ ok: true, text: dialog.id ? `تم تعديل الطلب رقم ${res.value.seq}.` : `تم تقديم الطلب رقم ${res.value.seq} وهو الآن قيد المراجعة.` });
  }

  /* ---------- التفاصيل وإجراءات HR ---------- */
  const openDetail = useCallback((r: AdvanceRequest, action: "approve" | "reject" | "disburse" | null = null) => {
    const d = new Date(); const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    setSelectedId(r.id);
    setDialog({
      kind: "detail", id: r.id, action, error: "", reject: "",
      approve: approveFor(r),
      disburse: { startMonth: String(next.getMonth() + 1), startYear: String(next.getFullYear()), bank: "" },
    });
  }, []);

  const detailReq = dialog?.kind === "detail" ? rows.find((r) => r.id === dialog.id) ?? null : null;
  const finance = useMemo(() => (dialog?.kind === "detail" && detailReq && perms.review ? employeeFinancialSummary(detailReq.employeeId, new Date(), detailReq.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dialog?.kind === "detail" ? dialog.id : null, detailReq?.status, perms.review]);

  function runAction() {
    if (dialog?.kind !== "detail" || !dialog.action) return;
    const res = dialog.action === "approve" ? approveRequest(actor, dialog.id, dialog.approve)
      : dialog.action === "reject" ? rejectRequest(actor, dialog.id, dialog.reject)
      : disburseRequest(actor, dialog.id, dialog.disburse);
    if (!res.ok) { reload(); return setDialog({ ...dialog, error: res.error }); }
    reload();
    setDialog({ ...dialog, action: null, error: "" });
    setNotice({ ok: true, text: dialog.action === "approve" ? "تمت الموافقة على الطلب." : dialog.action === "reject" ? "تم رفض الطلب." : "تم تسجيل الصرف وإنشاء السلفة وجدول الأقساط." });
  }

  function doCancel(r: AdvanceRequest) {
    if (!window.confirm(`إلغاء طلب السلفة رقم ${r.seq} للموظف «${r.employeeName}»؟`)) return;
    const res = cancelRequest(actor, r.id);
    reload();
    setNotice(res.ok ? { ok: true, text: `تم إلغاء الطلب رقم ${r.seq}.` } : { ok: false, text: res.error });
  }

  /* ---------- الهيدر ---------- */
  const focusSearch = useCallback(() => { searchRef.current?.focus(); searchRef.current?.select(); }, []);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: FilePlus2, shortcut: "Alt+N", onClick: () => openNew() },
    { id: "search", label: "بحث", icon: Search, shortcut: "Alt+F", onClick: focusSearch },
  ], [focusSearch, openNew]);
  useHeaderShortcuts({ add: openNew, search: focusSearch }, !dialog && !quick);

  const emptyText = !perms.viewAll && !myId ? "اختر الموظف لعرض طلباتك، أو قدّم طلباً جديداً من «إضافة»."
    : rows.length === 0 ? "لا توجد طلبات سلف. استخدم «إضافة» لتقديم طلب." : "لا توجد طلبات مطابقة للفلاتر.";

  const setApprove = (p: Partial<ApproveFields>) => {
    if (dialog?.kind !== "detail") return;
    setDialog({ ...dialog, approve: nextApprove(dialog.approve, p), error: "" });
  };

  /* ---------- موافقة سريعة (من القائمة): إدخال المبلغ المعتمد مباشرة ---------- */
  const quickReq = quick ? rows.find((r) => r.id === quick.id) ?? null : null;
  function submitQuick() {
    if (!quick) return;
    const res = approveRequest(actor, quick.id, quick.fields);
    reload();
    if (!res.ok) return setQuick({ ...quick, error: res.error });
    setQuick(null);
    setNotice({ ok: true, text: `تمت الموافقة على الطلب رقم ${res.value.seq} بمبلغ ${fmtMoney(res.value.approval!.amount)}.` });
  }

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] flex-col gap-2">
      <section aria-label="فلاتر طلبات السلف"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 xl:flex-nowrap [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0">
        {perms.viewAll ? (
          <div className="min-w-40 flex-[1.4_1_12rem]">
            <Input ref={searchRef} aria-label="كود الموظف / الاسم" title="كود الموظف / الاسم" type="search" placeholder="ابحث عن موظف..." autoComplete="off"
              value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} icon={<Search aria-hidden="true" className="h-3.5 w-3.5" />} />
          </div>
        ) : !linked ? (
          <SearchableSelect className="min-w-44 flex-[1.4_1_12rem] [&>label]:sr-only" label="الموظف (مؤقتاً حتى ربط الحساب بسجل الموظف)" allLabel="اختر الموظف لعرض طلباتي" value={viewerId}
            options={empOptions} onChange={chooseIdentity} />
        ) : <div className="flex-[1.4_1_12rem]" />}
        <SearchableSelect className="min-w-28 flex-1 [&>label]:sr-only" label="حالة الطلب" allLabel="جميع الحالات" value={filters.status}
          options={(Object.keys(REQUEST_STATUS_LABEL) as RequestStatus[]).map((s) => ({ value: s, label: REQUEST_STATUS_LABEL[s] }))}
          onChange={(v) => setFilters({ ...filters, status: v as "" | RequestStatus })} />
        {([["من تاريخ", "من", "from"], ["إلى تاريخ", "إلى", "to"]] as const).map(([label, short, key]) => (
          <div key={key} className="flex shrink-0 items-center">
            <span className="me-1 text-[11px] text-slate-500 dark:text-slate-400">{short}</span>
            <input type="date" dir="ltr" className={`${fieldClass} h-7! w-32 px-1! text-[11.5px]!`} value={filters[key]} aria-label={label} title={label}
              onChange={(e) => setFilters({ ...filters, [key]: e.target.value })} />
          </div>
        ))}
        <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="إعادة ضبط الفلاتر" title="إعادة ضبط الفلاتر" onClick={() => setFilters({ query: "", status: "", from: "", to: "" })}>
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </Button>
      </section>

      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-3 py-2 text-sm ${notice.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>{notice.text}</div>
      )}

      <section aria-label="طلبات السلف" className={`${TABLE_BOX} min-w-0 flex-1`}>
        <table className="w-full min-w-[900px] table-fixed border-collapse">
          <colgroup>{COLS.map(([id, , w]) => <col key={id} style={{ width: `${w}%` }} />)}</colgroup>
          <thead><tr>{COLS.map(([id, label]) => <th key={id} scope="col" className={TH}>{label}</th>)}</tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={COLS.length} className={`${TD} py-16 text-sm text-slate-500 dark:text-slate-400`}>{emptyText}</td></tr>
            ) : filtered.map((r) => (
              <tr key={r.id} aria-selected={r.id === selectedId} {...rowProps(r)} tabIndex={0} onClick={() => setSelectedId(r.id)} onDoubleClick={() => openDetail(r)}
                onKeyDown={(e) => { if (e.key === "Enter") openDetail(r); }}
                className={`cursor-pointer border-y border-slate-200/80 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 ${r.id === selectedId ? "bg-sky-50 dark:bg-sky-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                <td className={TD}>{r.seq}</td>
                <td className={`${TD} whitespace-normal break-words font-medium`}>{r.employeeName || "—"} <span className="text-slate-500">({r.employeeCode})</span></td>
                <td className={TD}>{fmtDate(r.requestDate)}</td>
                <td className={TD}>{fmtMoney(r.amount)}</td>
                <td className={TD}>{r.proposedCount}</td>
                <td className={TD}>{r.approval ? fmtMoney(r.approval.amount) : "—"}</td>
                <td className={TD}><Pill status={r.status} /></td>
                <td className={`${TD} truncate`} title={noteOf(r)}>{noteOf(r) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {menu && (() => {
        const r = menu.item;
        const pending = r.status === "pending";
        const mine = !!myId && r.employeeId === myId;
        const canCancel = (perms.review && (pending || r.status === "approved")) || (mine && pending);
        return (
          <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات الطلب ${r.seq}`} onClose={closeMenu} items={[
            { key: "view", label: "عرض التفاصيل", icon: <Eye className="size-4" aria-hidden />, onSelect: () => openDetail(r) },
            { key: "approve", label: "موافقة", icon: <CheckCircle2 className="size-4" aria-hidden />, onSelect: () => setQuick({ id: r.id, fields: approveFor(r), error: "" }), disabled: !perms.review || !pending, hint: !perms.review ? "صلاحية الموارد البشرية" : !pending ? "غير متاح في هذه الحالة" : undefined },
            { key: "reject", label: "رفض", icon: <XCircle className="size-4" aria-hidden />, onSelect: () => openDetail(r, "reject"), disabled: !perms.review || !pending, hint: !perms.review ? "صلاحية الموارد البشرية" : !pending ? "غير متاح في هذه الحالة" : undefined },
            { key: "disburse", label: "إذن صرف", icon: <Wallet className="size-4" aria-hidden />, onSelect: () => openDetail(r, "disburse"), disabled: !perms.disburse || r.status !== "approved", hint: !perms.disburse ? "صلاحية الموارد البشرية" : r.status !== "approved" ? "يلزم أن تكون الحالة «تمت الموافقة»" : undefined },
            { key: "cancel", label: "إلغاء الطلب", icon: <Ban className="size-4" aria-hidden />, danger: true, separatorBefore: true, onSelect: () => doCancel(r), disabled: !canCancel, hint: !canCancel ? "غير متاح في هذه الحالة" : undefined },
          ]} />
        );
      })()}

      {/* موافقة سريعة بإدخال المبلغ المعتمد */}
      <Modal open={!!quick && !!quickReq} onClose={() => setQuick(null)} size="md" title={quickReq ? `الموافقة على طلب رقم ${quickReq.seq}` : "الموافقة على الطلب"} icon={<CheckCircle2 className="size-5" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setQuick(null)}>إلغاء</Button><Button onClick={submitQuick}>تأكيد الموافقة</Button></>}>
        {quick && quickReq && (
          <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
            <p className="text-sm text-slate-600 sm:col-span-2 dark:text-slate-300">{quickReq.employeeName} ({quickReq.employeeCode}) — المبلغ المطلوب: <b>{fmtMoney(quickReq.amount)}</b> — الأقساط المقترحة: {quickReq.proposedCount}</p>
            <div className="sm:col-span-2">
              <Input label="المبلغ المعتمد" aria-label="المبلغ المعتمد" inputMode="decimal" autoFocus value={quick.fields.amount}
                onChange={(e) => setQuick({ ...quick, fields: nextApprove(quick.fields, { amount: e.target.value }), error: "" })} />
              <p className="mt-1 text-xs text-slate-500">يمكن اعتماد المبلغ المطلوب كاملاً أو مبلغ أقل منه.</p>
            </div>
            <Input label="عدد الأقساط المعتمد" aria-label="عدد الأقساط المعتمد" type="number" min={1} max={MAX_INSTALLMENTS} value={quick.fields.count}
              onChange={(e) => setQuick({ ...quick, fields: nextApprove(quick.fields, { count: e.target.value }), error: "" })} />
            <Input label="قيمة القسط" aria-label="قيمة القسط" inputMode="decimal" value={quick.fields.value}
              onChange={(e) => setQuick({ ...quick, fields: nextApprove(quick.fields, { value: e.target.value }), error: "" })} />
            <div className="sm:col-span-2"><Textarea label="ملاحظات الاعتماد" aria-label="ملاحظات الاعتماد" value={quick.fields.notes}
              onChange={(e) => setQuick({ ...quick, fields: { ...quick.fields, notes: e.target.value }, error: "" })} /></div>
            {quick.error && <p role="alert" className="text-sm text-rose-600 sm:col-span-2">{quick.error}</p>}
          </div>
        )}
      </Modal>

      {/* نموذج طلب سلفة */}
      <Modal open={dialog?.kind === "form"} onClose={() => setDialog(null)} size="xl" title={dialog?.kind === "form" && dialog.id ? "تعديل طلب سلفة" : "طلب سلفة جديد"} icon={<FilePlus2 className="size-5" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setDialog(null)}>إلغاء</Button><Button onClick={submitForm}>{dialog?.kind === "form" && dialog.id ? "حفظ التعديل" : "تقديم الطلب"}</Button></>}>
        {dialog?.kind === "form" && (() => {
          const v = dialog.values;
          const set = (p: Partial<RequestInput>) => setDialog({ ...dialog, values: { ...v, ...p }, error: "" });
          const amt = parseMoney(v.amount), cnt = Number(v.count);
          const per = amt && amt > 0 && Number.isInteger(cnt) && cnt >= 1 && cnt <= MAX_INSTALLMENTS && Math.round(amt * 100) >= cnt ? installmentValue(amt, cnt) : null;
          const lockEmp = linked || !!dialog.id;
          return (
            <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
              <div className="sm:col-span-2">
                {lockEmp ? <Input label="الموظف مقدم الطلب" aria-label="الموظف مقدم الطلب" value={empOptions.find((o) => o.value === v.employeeId)?.label ?? ""} disabled />
                  : <SearchableSelect label="الموظف مقدم الطلب" allLabel="اختر الموظف" value={v.employeeId} options={empOptions} onChange={(x) => set({ employeeId: x })} />}
              </div>
              <Input label="تاريخ تقديم الطلب" aria-label="تاريخ تقديم الطلب" type="date" value={dialog.id ? (rows.find((r) => r.id === dialog.id)?.requestDate ?? isoDate(new Date())) : isoDate(new Date())} disabled />
              <Input label="مبلغ السلفة المطلوب" aria-label="مبلغ السلفة المطلوب" inputMode="decimal" value={v.amount} onChange={(e) => set({ amount: e.target.value })} />
              <Input label="عدد الأقساط المقترح" aria-label="عدد الأقساط المقترح" type="number" min={1} max={MAX_INSTALLMENTS} value={v.count} onChange={(e) => set({ count: e.target.value })} />
              <Input label="قيمة القسط المقترح" aria-label="قيمة القسط المقترح" value={per === null ? "" : fmtMoney(per)} disabled />
              <div className="sm:col-span-2"><Textarea label="ملاحظات إضافية" aria-label="ملاحظات إضافية" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
              <p className="text-xs text-slate-500 sm:col-span-2">يُحفظ الطلب بحالة «قيد المراجعة» ولا يُعتبر سلفة فعلية ولا يدخل في مستحقات واستقطاعات الموظف قبل موافقة الموارد البشرية وتسجيل الصرف.</p>
              {dialog.error && <p role="alert" className="text-sm text-rose-600 sm:col-span-2">{dialog.error}</p>}
            </div>
          );
        })()}
      </Modal>

      {/* تفاصيل الطلب */}
      <Modal open={dialog?.kind === "detail" && !!detailReq} onClose={() => setDialog(null)} size="xl" title={detailReq ? `طلب سلفة رقم ${detailReq.seq}` : "طلب سلفة"} icon={<Eye className="size-5" aria-hidden />}
        footer={dialog?.kind === "detail" && detailReq ? (
          dialog.action ? (
            <><Button variant="outline" onClick={() => setDialog({ ...dialog, action: null, error: "" })}>رجوع</Button>
              <Button onClick={runAction}>{dialog.action === "approve" ? "تأكيد الموافقة" : dialog.action === "reject" ? "تأكيد الرفض" : "تسجيل الصرف"}</Button></>
          ) : (
            <><Button variant="outline" onClick={() => setDialog(null)}>إغلاق</Button>
              {detailReq.status === "pending" && myId === detailReq.employeeId && (
                <Button variant="outline" onClick={() => openEdit(detailReq)}><Pencil className="size-4" aria-hidden /> تعديل</Button>)}
              {perms.review && detailReq.status === "pending" && (
                <><Button variant="outline" onClick={() => setDialog({ ...dialog, action: "reject", error: "" })}>رفض</Button>
                  <Button onClick={() => setDialog({ ...dialog, action: "approve", error: "" })}>قبول</Button></>)}
              {perms.disburse && detailReq.status === "approved" && <Button onClick={() => setDialog({ ...dialog, action: "disburse", error: "" })}>تسجيل الصرف</Button>}</>
          )
        ) : undefined}>
        {dialog?.kind === "detail" && detailReq && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Row label="الموظف">{detailReq.employeeName} ({detailReq.employeeCode})</Row>
              <Row label="تاريخ الطلب">{fmtDate(detailReq.requestDate)}</Row>
              <Row label="المبلغ المطلوب">{fmtMoney(detailReq.amount)}</Row>
              <Row label="حالة الطلب"><Pill status={detailReq.status} /></Row>
              <Row label="الأقساط المقترحة">{detailReq.proposedCount} × {fmtMoney(detailReq.proposedValue)}</Row>
              {detailReq.notes && <div className="col-span-2 sm:col-span-4"><Row label="ملاحظات">{detailReq.notes}</Row></div>}
            </div>

            {detailReq.approval && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Row label="المبلغ المعتمد">{fmtMoney(detailReq.approval.amount)}</Row>
                  <Row label="الأقساط المعتمدة">{detailReq.approval.count} × {fmtMoney(detailReq.approval.value)}</Row>
                  <Row label="اعتمده">{detailReq.approval.by}</Row>
                  <Row label="تاريخ ووقت الاعتماد">{when(detailReq.approval.at)}</Row>
                  {detailReq.approval.notes && <div className="col-span-2 sm:col-span-4"><Row label="ملاحظات الاعتماد">{detailReq.approval.notes}</Row></div>}
                </div>
              </div>
            )}
            {detailReq.rejection && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900 dark:bg-rose-950/20">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="col-span-2 sm:col-span-2"><Row label="سبب الرفض">{detailReq.rejection.reason}</Row></div>
                  <Row label="رفضه">{detailReq.rejection.by}</Row>
                  <Row label="تاريخ ووقت الرفض">{when(detailReq.rejection.at)}</Row>
                </div>
              </div>
            )}
            {detailReq.cancellation && (
              <p className="text-sm text-amber-800 dark:text-amber-300">تم إلغاء الطلب بواسطة {detailReq.cancellation.by} — {when(detailReq.cancellation.at)}.</p>
            )}
            {detailReq.disbursement && (
              <p className="text-sm text-slate-600 dark:text-slate-300">تم الصرف بواسطة {detailReq.disbursement.by} — {when(detailReq.disbursement.at)} — أول قسط {MONTH_NAMES[detailReq.disbursement.startMonth - 1]} {detailReq.disbursement.startYear}.</p>
            )}

            {finance && (
              <section aria-label="البيانات المالية للموظف" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <h3 className="mb-2 text-sm font-bold">البيانات المالية للموظف</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Row label="الراتب الأساسي">{nullMoney(finance.baseSalary)}</Row>
                  <Row label="إجمالي المستحقات (الشهر الحالي)">{nullMoney(finance.totalEarnings)}</Row>
                  <Row label="الاستقطاعات الحالية">{nullMoney(finance.currentDeductions)}</Row>
                  <Row label="المبلغ المطلوب">{fmtMoney(detailReq.amount)}</Row>
                  <Row label="السلف السابقة">{finance.previousAdvancesCount} — {fmtMoney(finance.previousAdvancesTotal)}</Row>
                  <Row label="المتبقي من السلف السابقة">{fmtMoney(finance.remainingBalance)}</Row>
                  <Row label="الأقساط المتبقية">{finance.remainingInstallments}</Row>
                </div>
                {finance.payrollNote && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{finance.payrollNote}</p>}
              </section>
            )}

            {perms.review && dialog.action === "approve" && (
              <section aria-label="اعتماد الطلب" className="grid gap-(--ui-component-gap) rounded-xl border border-slate-200 p-3 sm:grid-cols-3 dark:border-slate-700">
                <Input label="المبلغ المعتمد" aria-label="المبلغ المعتمد" inputMode="decimal" value={dialog.approve.amount} onChange={(e) => setApprove({ amount: e.target.value })} />
                <Input label="عدد الأقساط المعتمد" aria-label="عدد الأقساط المعتمد" type="number" min={1} max={MAX_INSTALLMENTS} value={dialog.approve.count} onChange={(e) => setApprove({ count: e.target.value })} />
                <Input label="قيمة القسط" aria-label="قيمة القسط" inputMode="decimal" value={dialog.approve.value} onChange={(e) => setApprove({ value: e.target.value })} />
                <div className="sm:col-span-3"><Textarea label="ملاحظات الاعتماد" aria-label="ملاحظات الاعتماد" value={dialog.approve.notes} onChange={(e) => setApprove({ notes: e.target.value })} /></div>
                <p className="text-xs text-slate-500 sm:col-span-3">المبلغ المعتمد مساوٍ للمطلوب أو أقل. تغيير قيمة القسط يحدّد عدد الأقساط تلقائياً (والعكس)، والفرق الناتج عن التقريب يُضاف لآخر قسط.</p>
              </section>
            )}
            {perms.review && dialog.action === "reject" && (
              <section aria-label="رفض الطلب" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <Textarea label="سبب الرفض (إلزامي)" aria-label="سبب الرفض" value={dialog.reject} onChange={(e) => setDialog({ ...dialog, reject: e.target.value, error: "" })} />
              </section>
            )}
            {perms.disburse && dialog.action === "disburse" && (
              <section aria-label="تسجيل الصرف" className="grid gap-(--ui-component-gap) rounded-xl border border-slate-200 p-3 sm:grid-cols-3 dark:border-slate-700">
                <Select label="شهر القسط الأول" aria-label="شهر القسط الأول" value={dialog.disburse.startMonth} options={MONTH_NAMES.map((n, i) => ({ value: String(i + 1), label: n }))}
                  onChange={(e) => setDialog({ ...dialog, disburse: { ...dialog.disburse, startMonth: e.target.value }, error: "" })} />
                <Input label="سنة القسط الأول" aria-label="سنة القسط الأول" type="number" value={dialog.disburse.startYear} onChange={(e) => setDialog({ ...dialog, disburse: { ...dialog.disburse, startYear: e.target.value }, error: "" })} />
                <Input label="البنك / جهة الصرف" aria-label="البنك / جهة الصرف" value={dialog.disburse.bank} onChange={(e) => setDialog({ ...dialog, disburse: { ...dialog.disburse, bank: e.target.value }, error: "" })} />
                <p className="text-xs text-slate-500 sm:col-span-3">عند التسجيل تُنشأ السلفة وجدول أقساطها، وتصبح الأقساط متاحة للربط مع الرواتب.</p>
              </section>
            )}
            {dialog.error && <p role="alert" className="text-sm text-rose-600">{dialog.error}</p>}

            <section aria-label="سجل الإجراءات">
              <h3 className="mb-1 text-sm font-bold">سجل الإجراءات</h3>
              <ul className="flex flex-col gap-0.5 text-xs text-slate-600 dark:text-slate-300">
                {detailReq.events.map((e, i) => <li key={i}>{when(e.at)} — {REQUEST_ACTION_LABEL[e.action] ?? e.action} — {e.by}{e.detail ? ` — ${e.detail}` : ""}</li>)}
              </ul>
            </section>
          </div>
        )}
      </Modal>
    </div>
  );
}

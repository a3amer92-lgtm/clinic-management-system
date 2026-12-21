import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Briefcase, CheckCircle2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Clock, Pencil, Plus, Trash2, X, XCircle } from "lucide-react";
import { Button, Modal, SearchableSelect } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useAuth } from "../../../auth/AuthContext";
import EmployeeNameLink from "../components/EmployeeNameLink";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import PermissionFormDialog, { type PermissionFormKind } from "../components/PermissionFormDialog";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { listEmployees } from "../services/employeeDirectory";
import { summarizeStoredMonth } from "../services/permissionCalc";
import { deletePermissionRecords, employeePermissionContext, setPermissionStatus } from "../services/permissionLedger";
import { hasFullAdvanceAccess } from "../services/advanceRequestPermissions";
import {
  EMPTY_FILTERS, PERMISSION_STATUSES, STATUS_APPROVED, STATUS_CANCELLED, STATUS_DONE, STATUS_REJECTED, STATUS_REQUEST, TYPE_MISSION,
  allowedStatusTargets, canEditPermission, filterPermissionRequests, listPermissionRequests, pageSlice, dec1, hhmm, slashDate, slashDateTime,
  type PermissionFilters, type PermissionRequest,
} from "../services/permissionRequestsStore";
import { TONE_CANCEL, TONE_REJECT, TONE_REQUEST, fieldClass, todayIso, tdClass as baseTd, thClass as baseTh } from "../components/ledgerStyles";

// نفس مقاييس جدول «الخصومات والإضافات»: ترويسة 11.5px وخلايا 12px بحشو مضغوط (الترويسة تلتف على سطرين عند الضيق).
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]! whitespace-normal! leading-tight`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs!`;
const navBtn = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-transparent px-2 text-sm text-primary-700 hover:bg-primary-50 disabled:pointer-events-none disabled:opacity-35 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-primary-300 dark:hover:bg-slate-800";
const opts = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")).map((v) => ({ value: v, label: v }));

/** ألوان شارة الحالة (نفس ألوان شاشة الحركات). */
const STATUS_BADGE: Record<string, string> = {
  [STATUS_REQUEST]: TONE_REQUEST.badge, [STATUS_REJECTED]: TONE_REJECT.badge, [STATUS_CANCELLED]: TONE_CANCEL.badge,
  [STATUS_APPROVED]: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  [STATUS_DONE]: "bg-white text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600",
};
const NO_ACCESS = "صلاحية الموارد البشرية";

/**
 * الموارد البشرية ← الأذونات والمأموريات: فلاتر في الأعلى وجدول بصفحات (20 سجلاً)، دون أزرار ولا عنوان داخل الصفحة.
 * الإضافة والحذف من أزرار الهيدر الرئيسي («إضافة» تسأل: إذن أم مأمورية، و«حذف» يحذف الصفوف المحددة بنقرها).
 */
export default function PermissionRequestsPage() {
  const { user } = useAuth();
  const username = user?.username ?? "";
  // الاعتماد (موافقة/رفض/تم بالفعل) لمن يملك صلاحية السلف: الموارد البشرية ومدير النظام.
  const canDecide = hasFullAdvanceAccess(user?.role ?? "");
  const { menu, rowProps, closeMenu } = useRowContextMenu<PermissionRequest>();
  const [all, setAll] = useState<PermissionRequest[]>(listPermissionRequests);
  const [employees, setEmployees] = useState(listEmployees);
  const [choose, setChoose] = useState(false);
  const [form, setForm] = useState<PermissionFormKind | null>(null);
  /** السجل قيد التعديل (يفتح نفس نموذج الإضافة). */
  const [editing, setEditing] = useState<PermissionRequest | null>(null);
  /** شهر عرض رصيد الموظف (YYYY-MM)، يظهر عند اختيار موظف في الفلاتر. */
  const [balMonth, setBalMonth] = useState(() => todayIso().slice(0, 7));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState<PermissionFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const set = <K extends keyof PermissionFilters>(k: K, v: PermissionFilters[K]) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };

  const nameOf = useMemo(() => {
    const dir = new Map(employees.map((e) => [e.id, e.name]));
    return (r: PermissionRequest) => dir.get(r.employeeId) ?? r.employeeName ?? r.employeeId;
  }, [employees]);

  const rows = useMemo(() => filterPermissionRequests(all, f), [all, f]);
  const pg = pageSlice(rows, page);

  // المحدد الظاهر فقط يُعتد به (بعد حذف أو تغيير فلاتر)، فلا يُحذف إلا ما يراه المستخدم محدداً.
  const visibleIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const chosen = useMemo(() => selected.filter((id) => visibleIds.has(id)), [selected, visibleIds]);
  /* ---------- أزرار الهيدر الرئيسي: إضافة / حذف ---------- */
  const openAdd = useCallback(() => { setNotice(null); setChoose(true); }, []);
  const askDelete = useCallback(() => { if (chosen.length > 0) setConfirmOpen(true); }, [chosen.length]);
  const openEdit = useCallback(() => {
    const rec = all.find((r) => r.id === chosen[0]);
    if (chosen.length !== 1 || !rec) return;
    if (!canEditPermission(rec, username, canDecide)) { setNotice({ ok: false, text: rec.status === STATUS_REJECTED || rec.status === STATUS_CANCELLED ? "لا يمكن تعديل سجل مرفوض أو ملغي." : "لا يمكنك تعديل هذا السجل بعد اعتماده." }); return; }
    setNotice(null); setEmployees(listEmployees()); setAll(listPermissionRequests());
    setEditing(rec); setForm(rec.permissionType === TYPE_MISSION ? "mission" : "permission");
  }, [all, chosen, username, canDecide]);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: openAdd, shortcut: "Alt+N" },
    { id: "edit", label: "تعديل", icon: Pencil, onClick: openEdit, disabled: chosen.length !== 1 },
    { id: "delete", label: "حذف", icon: Trash2, onClick: askDelete, disabled: chosen.length === 0 },
  ], [openAdd, openEdit, askDelete, chosen.length]);
  useHeaderShortcuts({ add: openAdd }, !choose && !form && !confirmOpen);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  /** نقر = تبديل التحديد، Shift+نقر = تحديد نطاق (بترتيب الجدول). */
  function clickRow(id: string, shift: boolean) {
    setNotice(null);
    if (shift && anchor.current) {
      const a = rows.findIndex((r) => r.id === anchor.current), b = rows.findIndex((r) => r.id === id);
      if (a >= 0 && b >= 0) {
        const range = rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id);
        setSelected((s) => [...new Set([...s, ...range])]);
        return;
      }
    }
    anchor.current = id;
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function reload() { setAll(listPermissionRequests()); setEmployees(listEmployees()); }

  function startForm(kind: PermissionFormKind) { setChoose(false); setEditing(null); setEmployees(listEmployees()); setAll(listPermissionRequests()); setForm(kind); }

  /** بعد الحفظ: يظهر السجل فوراً حتى لو كانت الفلاتر الحالية تخفيه (نمسحها ونُعلم المستخدم). */
  function onSaved(saved: PermissionRequest) {
    const list = listPermissionRequests();
    setAll(list);
    const visible = filterPermissionRequests([saved], f).length > 0;
    if (!visible) setF(EMPTY_FILTERS);
    setPage(1);
    setSelected([]);
    const wasEdit = editing !== null;
    setForm(null); setEditing(null);
    setNotice({ ok: true, text: `${wasEdit ? "تم تعديل" : "تم حفظ"} ${saved.permissionType === TYPE_MISSION ? "المأمورية" : "الإذن"}${visible ? "." : " (تم مسح الفلاتر لإظهاره)."}` });
  }

  /** تغيير الحالة من القائمة السياقية؛ الفحص الفعلي داخل setPermissionStatus. */
  function changeStatus(r: PermissionRequest, status: string) {
    const res = setPermissionStatus(r.id, status, { username, role: user?.role ?? "" });
    reload();
    setNotice(res.ok ? { ok: true, text: `تم تغيير حالة ${r.permissionType === TYPE_MISSION ? "المأمورية" : "الإذن"} إلى «${status}».` } : { ok: false, text: res.error });
  }

  function doDelete() {
    const ids = chosen; // المحدد الظاهر فقط
    setConfirmOpen(false);
    if (ids.length === 0) return;
    // الحذف يعيد احتساب رصيد وخصومات أشهر الموظفين المتأثرة، ولا يمس الأشهر ذات المسير المعتمد.
    const res = deletePermissionRecords(ids, user?.username ?? "");
    reload();
    setSelected([]);
    setNotice(res.deleted === ids.length
      ? { ok: true, text: res.deleted === 1 ? "تم حذف السجل المحدد وإعادة احتساب الرصيد." : `تم حذف ${res.deleted} سجلات وإعادة احتساب الرصيد.` }
      : { ok: false, text: `${res.deleted === 0 ? "تعذّر الحذف" : `حُذف ${res.deleted} من ${ids.length} سجلات فقط`}${res.error ? `: ${res.error}` : "."}` });
  }

  const employeeOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of employees) m.set(e.id, e.name);
    for (const r of all) if (r.employeeId && !m.has(r.employeeId)) m.set(r.employeeId, r.employeeName ?? r.employeeId);
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "ar"));
  }, [employees, all]);
  /** رصيد الموظف المختار في الفلاتر لشهر معيّن: من القيم المحفوظة فعلاً (نفس ما يُرحَّل للمرتب). */
  const balance = useMemo(() => {
    if (!f.employeeId) return null;
    const ctx = employeePermissionContext(f.employeeId);
    return { ctx, sum: summarizeStoredMonth(all, f.employeeId, balMonth, ctx.allowance) };
  }, [f.employeeId, balMonth, all]);
  const typeOptions = useMemo(() => opts(all.map((r) => r.permissionType)), [all]);
  const byOptions = useMemo(() => opts(all.map((r) => r.enteredBy)), [all]);
  const statusOptions = useMemo(() => opts([...PERMISSION_STATUSES, ...all.map((r) => r.status)]), [all]);

  /** صفحات مجاورة للحالية (أقصى 5 أرقام) كما في بقية الشاشات. */
  const numbers = useMemo(() => {
    const start = Math.max(1, Math.min(pg.cur - 2, pg.pages - 4));
    return Array.from({ length: Math.min(5, pg.pages) }, (_, i) => start + i);
  }, [pg.cur, pg.pages]);

    const dateInput = (label: string, value: string, key: "from" | "to") => (
    <input type="date" dir="ltr" aria-label={label} title={label} value={value} onChange={(e) => set(key, e.target.value)} className={`${fieldClass} h-7! w-28 px-1! text-[11.5px]!`} />
  );

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] flex-col gap-2">
      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-3 py-2 text-sm ${notice.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>{notice.text}</div>
      )}
      {/* شريط الفلاتر: سطر واحد على الشاشات المكتبية (نفس شريط «الخصومات والإضافات») */}
      <section aria-label="الفلاتر"
        className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0">
        <SearchableSelect className="min-w-32 flex-1 [&>label]:sr-only" label="الموظف" allLabel="... اختر الموظف ..." value={f.employeeId} options={employeeOptions} onChange={(v) => set("employeeId", v)} />
        <SearchableSelect className="min-w-28 flex-1 [&>label]:sr-only" label="نوع الإذن" allLabel="... اختر النوع ..." value={f.permissionType} options={typeOptions} onChange={(v) => set("permissionType", v)} />
        <SearchableSelect className="min-w-28 flex-1 [&>label]:sr-only" label="مدخل الطلب" allLabel="... مدخل الطلب ..." value={f.enteredBy} options={byOptions} onChange={(v) => set("enteredBy", v)} />
        <SearchableSelect className="min-w-28 flex-1 [&>label]:sr-only" label="الحالة" allLabel="... كل الحالات ..." value={f.status} options={statusOptions} onChange={(v) => set("status", v)} />
        <div className="flex shrink-0 items-center gap-1" role="group" aria-label="تاريخ الاستئذان">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">من</span>{dateInput("تاريخ الاستئذان من", f.from, "from")}
          <span className="text-[11px] text-slate-500 dark:text-slate-400">إلى</span>{dateInput("تاريخ الاستئذان إلى", f.to, "to")}
        </div>
        <Button variant="outline" size="sm" className="w-7 px-0! shrink-0" aria-label="مسح الفلاتر" title="مسح الفلاتر" onClick={() => { setF(EMPTY_FILTERS); setPage(1); }}
          disabled={JSON.stringify(f) === JSON.stringify(EMPTY_FILTERS)}>
          <X aria-hidden="true" className="w-3.5 h-3.5" />
        </Button>
      </section>

      {balance && (
        <section aria-label="رصيد الأذونات" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-primary-100 bg-white px-3 py-1.5 text-[11.5px] dark:border-slate-800 dark:bg-slate-900">
          <span className="font-semibold text-slate-800 dark:text-slate-100">رصيد الأذونات — {nameOf({ employeeId: f.employeeId } as PermissionRequest)}</span>
          <label className="flex items-center gap-1 text-slate-500">الشهر
            <input type="month" dir="ltr" aria-label="شهر الرصيد" value={balMonth} onChange={(e) => e.target.value && setBalMonth(e.target.value)} className={`${fieldClass} h-7 w-32 px-1.5 text-xs`} />
          </label>
          {([
            ["إجمالي الرصيد الشهري", balance.sum.allowance === null ? "غير محدد" : dec1(balance.sum.allowance)],
            ["المستخدم مجاناً", dec1(balance.sum.freeUsed)],
            ["الرصيد المتبقي", dec1(balance.sum.remaining)],
            ["ساعات الأذونات الإضافية", dec1(balance.sum.excessHours)],
            ["قيمة الخصومات", dec1(balance.sum.deduction)],
          ] as const).map(([k, v]) => (
            <span key={k} className="text-slate-500">{k}: <b className="tabular-nums text-slate-900 dark:text-slate-50" dir="ltr">{v}</b></span>
          ))}
          {balance.sum.allowance === null && <span className="text-amber-700 dark:text-amber-400">لا يوجد نظام استئذان مقروء الرصيد في كارت الموظف: تُحتسب كل الساعات خصماً.</span>}
        </section>
      )}

      <section aria-label="جدول الأذونات والمأموريات" className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[1100px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-28`}>تاريخ / وقت الإدخال</th>
              <th scope="col" className={`${thClass} w-20`}>مدخل الطلب</th>
              <th scope="col" className={`${thClass} w-20`}>نوع الإذن</th>
              <th scope="col" className={`${thClass} w-20`}>تاريخ الاستئذان</th>
              <th scope="col" className={`${thClass} min-w-44`}>الموظف</th>
              <th scope="col" className={`${thClass} w-20`}>الشيفت</th>
              <th scope="col" className={`${thClass} w-16`}>الساعة من</th>
              <th scope="col" className={`${thClass} w-16`}>الساعة إلى</th>
              <th scope="col" className={`${thClass} w-16`}>عدد ساعات</th>
              <th scope="col" className={`${thClass} w-20`}>قيمة خصم الاستئذان</th>
              <th scope="col" className={`${thClass} w-20`}>رصيد ساعات قبل</th>
              <th scope="col" className={`${thClass} w-20`}>رصيد ساعات بعد</th>
              <th scope="col" className={`${thClass} min-w-24`}>ملاحظات</th>
              <th scope="col" className={`${thClass} w-20`}>حالة الإذن</th>
            </tr>
          </thead>
          <tbody>
            {pg.items.length === 0 ? (
              <tr><td colSpan={14} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                <Clock aria-hidden="true" className="mx-auto mb-2 size-8 text-slate-300 dark:text-slate-600" />
                {all.length === 0 ? "لا توجد أذونات أو مأموريات مسجلة." : "لا توجد سجلات مطابقة للفلاتر الحالية."}
              </td></tr>
            ) : pg.items.map((r, i) => {
              const sel = chosen.includes(r.id);
              return (
              <tr key={r.id} {...rowProps(r)} data-selected={sel || undefined} aria-selected={sel} tabIndex={0}
                onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) clickRow(r.id, e.shiftKey); }}
                onKeyDown={(e) => { rowProps(r).onKeyDown(e); if (e.key === " " && e.target === e.currentTarget) { e.preventDefault(); clickRow(r.id, e.shiftKey); } }}
                className={`cursor-pointer border-y border-slate-200/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 ${sel ? "bg-blue-100 dark:bg-blue-950/50" : i % 2 ? "bg-blue-50/50 dark:bg-slate-800/40" : "bg-white dark:bg-slate-900"}`}>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDateTime(r.enteredAt)}</span></td>
                <td className={`${tdClass} text-center`}>{r.enteredBy}</td>
                <td className={`${tdClass} text-center whitespace-nowrap`}>
                  {r.permissionType === TYPE_MISSION
                    ? <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"><Briefcase aria-hidden="true" className="size-3" />{r.permissionType}</span>
                    : r.permissionType}
                </td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(r.permissionDate)}</span></td>
                <td className={`${tdClass} font-semibold text-slate-900 dark:text-slate-50`}><EmployeeNameLink employeeId={r.employeeId}>{nameOf(r)}</EmployeeNameLink></td>
                <td className={`${tdClass} text-center`}>{r.shift}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{hhmm(r.timeFrom)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{hhmm(r.timeTo)}</td>
                <td className={`${tdClass} text-center tabular-nums font-bold text-primary-700 dark:text-primary-300`}>{dec1(r.hours)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{dec1(r.deduction)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{dec1(r.balanceBefore)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{dec1(r.balanceAfter)}</td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{[r.details, r.notes].filter(Boolean).join(" — ")}</td>
                <td className={`${tdClass} text-center whitespace-nowrap`}>
                  <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${STATUS_BADGE[r.status] ?? "border-slate-300 bg-white text-primary-800 dark:border-slate-600 dark:bg-slate-900 dark:text-primary-300"}`}>{r.status}</span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <span className="tabular-nums text-slate-700 dark:text-slate-200" aria-live="polite">عرض {pg.from} - {pg.to} من {rows.length} سجل{chosen.length > 0 && <> — المحدد: <b>{chosen.length}</b></>}</span>
        <nav aria-label="ترقيم الصفحات" className="flex items-center gap-0.5">
          <button type="button" className={navBtn} onClick={() => setPage(1)} disabled={pg.cur === 1} aria-label="الصفحة الأولى"><ChevronsRight className="size-4" /></button>
          <button type="button" className={navBtn} onClick={() => setPage(pg.cur - 1)} disabled={pg.cur === 1} aria-label="الصفحة السابقة"><ChevronRight className="size-4" /></button>
          {numbers.map((n) => (
            <button key={n} type="button" aria-current={n === pg.cur ? "page" : undefined} onClick={() => setPage(n)}
              className={`${navBtn} tabular-nums ${n === pg.cur ? "bg-primary-700! text-white! font-bold" : ""}`}>{n}</button>
          ))}
          <button type="button" className={navBtn} onClick={() => setPage(pg.cur + 1)} disabled={pg.cur === pg.pages} aria-label="الصفحة التالية"><ChevronLeft className="size-4" /></button>
          <button type="button" className={navBtn} onClick={() => setPage(pg.pages)} disabled={pg.cur === pg.pages} aria-label="الصفحة الأخيرة"><ChevronsLeft className="size-4" /></button>
        </nav>
      </footer>

      {menu && (() => {
        const r = menu.item;
        const targets = allowedStatusTargets(r.status, canDecide, r.enteredBy === username);
        const item = (key: string, label: string, status: string, icon: React.ReactNode, extra: { danger?: boolean; separatorBefore?: boolean } = {}) => {
          const ok = targets.includes(status);
          const needsDecide = status !== STATUS_CANCELLED;
          return { key, label, icon, ...extra, disabled: !ok, onSelect: () => changeStatus(r, status),
            hint: ok ? undefined : !canDecide && needsDecide ? NO_ACCESS : "غير متاح في هذه الحالة" };
        };
        return (
          <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات ${r.permissionType} ${nameOf(r)}`} onClose={closeMenu} items={[
            item("approve", "موافقة", STATUS_APPROVED, <CheckCircle2 className="size-4" aria-hidden />),
            item("reject", "رفض", STATUS_REJECTED, <XCircle className="size-4" aria-hidden />),
            item("done", "تم بالفعل", STATUS_DONE, <Clock className="size-4" aria-hidden />),
            item("cancel", "إلغاء", STATUS_CANCELLED, <Ban className="size-4" aria-hidden />, { danger: true, separatorBefore: true }),
          ]} />
        );
      })()}

      <Modal open={choose} onClose={() => setChoose(false)} size="sm" title="إضافة" subtitle="الأذونات والمأموريات" icon={<Plus className="size-5" aria-hidden />}>
        <div className="grid grid-cols-2 gap-(--ui-component-gap)">
          {([["permission", "إضافة إذن", Clock], ["mission", "إضافة مأمورية", Briefcase]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" autoFocus={k === "permission"} onClick={() => startForm(k)}
              className="flex flex-col items-center gap-2 rounded-xl border border-primary-100 bg-white px-3 py-5 text-sm font-semibold text-primary-800 transition-colors hover:border-primary-300 hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:border-slate-700 dark:bg-slate-900 dark:text-primary-300 dark:hover:bg-slate-800">
              <Icon aria-hidden="true" className="size-6" strokeWidth={1.75} />{label}
            </button>
          ))}
        </div>
      </Modal>

      {form && <PermissionFormDialog key={editing?.id ?? "new"} kind={form} employees={employees} existing={all} editing={editing ?? undefined} onClose={() => { setForm(null); setEditing(null); }} onSaved={onSaved} />}

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="تأكيد الحذف" size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirmOpen(false)}>رجوع</Button><Button variant="danger" onClick={doDelete} disabled={chosen.length === 0}>حذف</Button></>}>
        <p className="text-sm text-slate-700 dark:text-slate-200">
          {chosen.length === 1 ? <>هل تريد حذف السجل المحدد؟</> : <>هل تريد حذف <b>{chosen.length}</b> سجلات محددة؟</>}
          {" "}لا يمكن التراجع عن هذا الإجراء.
        </p>
      </Modal>
    </div>
  );
}

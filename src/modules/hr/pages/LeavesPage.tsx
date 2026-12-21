import { useCallback, useEffect, useMemo, useState } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, Palmtree, Plus, Printer, RefreshCw, X } from "lucide-react";
import { Button, Modal, SearchableSelect } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { listEmployees } from "../services/employeeDirectory";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { useAuth } from "../../../auth/AuthContext";
import { openingBalanceFor } from "../services/leaveOpeningBalance";
import { shiftNameFor, shiftOptions, workingDays } from "../services/hrLookups";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { loadCardData, usedValues } from "../services/employeeCardStore";
import {
  LEAVE_STATUSES, STATUS_LABEL, availableLeaveTypes, deleteLeave, isApproved, leaveConsumesBalance, newLeaveId, previousBalanceAfter, indexOfLeave, saveLeave, convertApprovedLeavesToDone, filterLeaves, listLeaves, type HrLeave, type LeaveStatus,
} from "../services/leavesStore";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, addDays, esc, fieldClass, printHtml, stepBtn,
  tdClass as baseTd, thClass as baseTh, todayIso, type StatusTone,
} from "../components/ledgerStyles";

/** نطاق التاريخ الافتراضي كما في الشاشة المرجعية: من 2026/08/05 إلى 2026/12/03 = آخر 120 يوماً. */
const DEFAULT_RANGE_DAYS = 120;

/** ألوان حالات الإجازات: «موافقة» أخضر واضح، و«تمت بالفعل» أخضر فاتح. */
const STATUS_STYLE: Record<LeaveStatus, StatusTone> = {
  "رفض": TONE_REJECT,
  "إلغاء": TONE_CANCEL,
  "طلب": TONE_REQUEST,
  "قيد المراجعة": TONE_REQUEST,
  "موافقة": {
    row: "bg-emerald-100/70 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60",
    badge: "bg-emerald-200 text-emerald-900 border-emerald-500 dark:bg-emerald-900/70 dark:text-emerald-200 dark:border-emerald-600",
    swatch: "bg-emerald-300 border-emerald-500 dark:bg-emerald-700 dark:border-emerald-500",
  },
  "تمت بالفعل": {
    row: "bg-green-50/70 hover:bg-green-100/70 dark:bg-green-950/20 dark:hover:bg-green-950/40",
    badge: "bg-green-50 text-green-700 border-green-300 dark:bg-green-950/50 dark:text-green-300 dark:border-green-800",
    swatch: "bg-green-100 border-green-300 dark:bg-green-900 dark:border-green-700",
  },
};

/** ترتيب دليل الألوان كما في الشاشة المرجعية (من اليمين لليسار). */
const LEGEND_ORDER: LeaveStatus[] = ["طلب", "قيد المراجعة", "إلغاء", "رفض", "موافقة", "تمت بالفعل"];

/** yyyy/mm/dd كما في الشاشة المرجعية. */
/** خلايا أصغر خاصة بهذه الشاشة. */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs!`;
const slashDate = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");
const count = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const opts = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")).map((v) => ({ value: v, label: v }));

export default function LeavesPage() {
  const [leaves, setLeaves] = useState<HrLeave[]>(listLeaves);
  const [employees, setEmployees] = useState(listEmployees);

  const [from, setFrom] = useState(() => addDays(todayIso(), -DEFAULT_RANGE_DAYS));
  const [to, setTo] = useState(todayIso);
  const [leaveType, setLeaveType] = useState("");
  const [status, setStatus] = useState("");
  const [section, setSection] = useState("");
  const [unit, setUnit] = useState("");
  const [decidedBy, setDecidedBy] = useState("");
  const [employeeId, setEmployeeId] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  /** نموذج الإضافة/التعديل: initial=null طلب جديد. key يعيد تهيئة النموذج في كل فتح. */
  const [form, setForm] = useState<HrLeave | null>(null);
  const { user } = useAuth();
  const me = user?.username ?? "";
  const canDecide = user?.role === "مدير عام";
  const { menu, rowProps, closeMenu } = useRowContextMenu<HrLeave>();
  const [savedId, setSavedId] = useState<string | null>(null);

  const openAdd = useCallback(() => setForm({
    id: newLeaveId(), requestDate: todayIso(), enteredBy: me, employeeId: "", leaveType: availableLeaveTypes()[0] ?? "", from: "", to: "",
    days: 0, balanceBefore: NaN, balanceAfter: 0, officialHoliday: "", shift: "", reason: "", status: "طلب", decidedBy: "", comment: "",
  }), [me]);
  // زر «إضافة» الموجود في الهيدر العلوي يفتح نموذج طلب إجازة جديد (يُسجَّل طالما الشاشة ظاهرة فقط).
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: openAdd, shortcut: "Alt+N" }], [openAdd]);
  useHeaderShortcuts({ add: openAdd }, !form);

  const nameOf = useMemo(() => {
    const byId = new Map(employees.map((e) => [e.id, e.name]));
    return (l: HrLeave) => byId.get(l.employeeId) ?? l.employeeName ?? "—";
  }, [employees]);

  /** القسم والوحدة من كارت الموظف (قراءة فقط). */
  const orgOf = useMemo(() => {
    const cache = new Map<string, { section: string; unit: string }>();
    return (id: string) => {
      let v = cache.get(id);
      if (!v) { const c = loadCardData(id); v = { section: c.section.trim(), unit: c.unit.trim() }; cache.set(id, v); }
      return v;
    };
  }, [leaves, employees]); // eslint-disable-line react-hooks/exhaustive-deps

  const typeOptions = useMemo(() => opts(leaves.map((l) => l.leaveType)), [leaves]);
  const byOptions = useMemo(() => opts(leaves.map((l) => l.decidedBy)), [leaves]);
  const statusOptions = useMemo(() => LEAVE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] ?? s })), []);
  const sectionOptions = useMemo(() => opts(usedValues("section")), [leaves, employees]); // eslint-disable-line react-hooks/exhaustive-deps
  const unitOptions = useMemo(() => opts(usedValues("unit")), [leaves, employees]); // eslint-disable-line react-hooks/exhaustive-deps
  const employeeOptions = useMemo(
    () => [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name })),
    [employees],
  );

  // الترتيب كما هو محفوظ دون إعادة ترتيب.
  const rows = useMemo(
    () => filterLeaves(leaves, { leaveType, official: "", status, section, unit, decidedBy, employeeId, from, to }, orgOf),
    [leaves, leaveType, status, section, unit, decidedBy, employeeId, from, to, orgOf],
  );
  const approvedIds = useMemo(() => new Set(rows.filter((r) => r.status === "موافقة").map((r) => r.id)), [rows]);

  /** بعد الحفظ: يظهر السجل في الجدول فوراً حتى لو كانت الفلاتر الحالية تخفيه (نوسّعها ونُعلم المستخدم). */
  function onSaved(saved: HrLeave) {
    setLeaves(listLeaves());
    setEmployees(listEmployees());
    const visible = filterLeaves([saved], { leaveType, official: "", status, section, unit, decidedBy, employeeId, from, to }, orgOf).length > 0;
    if (!visible) {
      setLeaveType(""); setStatus(""); setSection(""); setUnit(""); setDecidedBy(""); setEmployeeId("");
      const day = saved.requestDate.slice(0, 10);
      if (from && day < from) setFrom(day);
      if (to && day > to) setTo(day);
    }
    setSavedId(saved.id);
    setNotice({ tone: "ok", text: `تم حفظ طلب الإجازة${visible ? "" : " (تم توسيع الفلاتر لإظهاره)"}. رصيد قبل ${count(saved.balanceBefore)} ← بعد ${count(saved.balanceAfter)}.` });
    setForm(null);
  }

  // يمرّر الجدول إلى الصف الذي حُفظ للتو.
  useEffect(() => {
    if (savedId) document.getElementById(`lv-row-${savedId}`)?.scrollIntoView({ block: "nearest" });
  }, [savedId, leaves]);

  /** «رصيد قبل» والأيام للسطر المفتوح. */
  function calc(d: HrLeave) {
    const at = indexOfLeave(d.id);
    const prev = d.employeeId ? previousBalanceAfter(d.employeeId, at >= 0 ? at : undefined) : null;
    const before = prev ?? (Number.isNaN(d.balanceBefore) ? openingBalanceFor(d.employeeId) ?? NaN : d.balanceBefore);
    const days = workingDays(employees.find((e) => e.id === d.employeeId), d.from, d.to);
    const after = leaveConsumesBalance(d.leaveType, d.status) ? before - days : before;
    return { prev, before, days, after };
  }

  function commit(d: HrLeave) {
    const { before, days, after } = calc(d);
    const fail = (text: string) => setNotice({ tone: "err", text });
    if (!d.employeeId || !d.leaveType) return fail("اختر الموظف ونوع الإجازة.");
    if (days <= 0) return fail("راجع التاريخين: لا توجد أيام عمل في الفترة.");
    if (Number.isNaN(before)) return fail("أدخل رصيد الموظف قبل الإجازة.");
    const res = saveLeave({ ...d, days, balanceBefore: before, balanceAfter: after, employeeName: nameOf(d) }, me, days);
    if (!res.ok) return fail(res.error);
    onSaved(res.saved);
  }

  function decide(l: HrLeave, status: LeaveStatus) {
    let comment = l.comment;
    if (status === "رفض") {
      const why = window.prompt("سبب الرفض:");
      if (why === null) return;
      comment = [comment, why.trim()].filter(Boolean).join(" — ");
    }
    const res = saveLeave({ ...l, status, comment, decidedBy: me }, me, l.days);
    if (!res.ok) return setNotice({ tone: "err", text: res.error });
    onSaved(res.saved);
  }

  function remove(l: HrLeave) {
    if (window.confirm(`حذف طلب إجازة «${nameOf(l)}»؟`) && deleteLeave(l.id, me)) setLeaves(listLeaves());
  }

  /** سطر الإدخال داخل الجدول بنفس ترتيب الأعمدة. */
  function editRow(d: HrLeave) {
    const set = (p: Partial<HrLeave>) => setForm({ ...d, ...p });
    const c = calc(d);
    const cell = `${fieldClass} h-8! w-full px-1! text-xs!`;
    const td = `${tdClass} px-1! text-center`;
    const select = (label: string, value: string, items: string[], on: (v: string) => void, width = "min-w-16") => (
      <select aria-label={label} className={`${cell} ${width}`} value={value} onChange={(e) => on(e.target.value)}>
        {[...new Set(["", value, ...items])].map((v) => <option key={v} value={v}>{STATUS_LABEL[v] ?? v}</option>)}
      </select>
    );
    const text = (label: string, value: string, on: (v: string) => void, type = "text") => (
      <input aria-label={label} type={type} size={3} className={`${cell} ${type === "date" ? "min-w-27 max-w-27" : "min-w-0"}`} value={value} onChange={(e) => on(e.target.value)} />
    );
    const auto = (employeeId: string, from: string) => shiftNameFor(employees.find((e) => e.id === employeeId), from || d.requestDate) || d.shift;
    return (
      <tr key="edit" className="bg-yellow-50 dark:bg-yellow-950/30"
        onKeyDown={(e) => { if (e.key === "Escape") setForm(null); if (e.key === "Enter" && e.target instanceof HTMLInputElement) commit(d); }}>
        <td className={td}>{text("تاريخ الطلب", d.requestDate, (v) => set({ requestDate: v }), "date")}</td>
        <td className={td}>{d.enteredBy}</td>
        <td className={td}>
          <SearchableSelect label="" value={d.employeeId} options={employeeOptions} allLabel="— الموظف —"
            onChange={(v) => set({ employeeId: v, balanceBefore: NaN, shift: auto(v, d.from) })} />
        </td>
        <td className={td}>{select("نوع الإجازة", d.leaveType, availableLeaveTypes(), (v) => set({ leaveType: v }), "min-w-26")}</td>
        <td className={td}>{text("تاريخ من", d.from, (v) => set({ from: v, shift: auto(d.employeeId, v) }), "date")}</td>
        <td className={td}>{text("تاريخ إلى", d.to, (v) => set({ to: v }), "date")}</td>
        <td className={td}>{c.days}</td>
        <td className={td}>
          {c.prev !== null ? count(c.prev) : text("رصيد قبل", Number.isNaN(c.before) ? "" : String(c.before), (v) => set({ balanceBefore: v === "" ? NaN : Number(v) }), "number")}
        </td>
        <td className={td}>{Number.isNaN(c.after) ? "" : count(c.after)}</td>
        <td className={td}>{select("الشيفت", d.shift, shiftOptions(d.shift), (v) => set({ shift: v }))}</td>
        <td className={td}>{text("سبب الإجازة", d.reason, (v) => set({ reason: v }))}</td>
        <td className={td}>{STATUS_LABEL[d.status] ?? d.status}</td>
        <td className={td}>{d.decidedBy}</td>
        <td className={td}>
          {text("تعليق", d.comment, (v) => set({ comment: v }))}
          <div className="flex justify-center gap-1 mt-1">
            <Button size="sm" onClick={() => commit(d)} aria-label="حفظ" title="حفظ">✓</Button>
            <Button size="sm" variant="outline" aria-label="إغلاق" onClick={() => setForm(null)}>✕</Button>
          </div>
        </td>
      </tr>
    );
  }

  function refresh() {
    setLeaves(listLeaves());
    setEmployees(listEmployees());
    setNotice(null);
    setSavedId(null);
  }

  function convertAll() {
    setConfirmOpen(false);
    const n = convertApprovedLeavesToDone(approvedIds);
    if (n === null) setNotice({ tone: "err", text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
    else setNotice({ tone: "ok", text: n > 0 ? `تم تحويل ${n} إجازة من «موافقة» إلى «تمت بالفعل».` : "لا توجد إجازات بحالة «موافقة» لتحويلها." });
    setLeaves(listLeaves());
  }

  function printReport() {
    const body = rows.map((l) =>
      `<tr class="s${LEAVE_STATUSES.indexOf(l.status)}"><td>${esc(slashDate(l.requestDate))}</td><td>${esc(l.enteredBy)}</td><td>${esc(nameOf(l))}</td>` +
      `<td>${esc(l.leaveType)}</td><td>${esc(slashDate(l.from))}</td><td>${esc(slashDate(l.to))}</td><td>${count(l.days)}</td>` +
      `<td>${count(l.balanceBefore)}</td><td>${count(l.balanceAfter)}</td><td>${esc(l.shift)}</td>` +
      `<td class="l">${esc(l.reason)}</td><td>${esc(STATUS_LABEL[l.status] ?? l.status)}</td><td>${esc(l.decidedBy)}</td><td class="l">${esc(l.comment)}</td></tr>`).join("");
    printHtml(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الإجازات</title>
<style>@page{size:A4 landscape}body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:12px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0 8px;font-size:12px;color:#475569}
table{width:100%;border-collapse:collapse;font-size:10px}th{background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e3a8a}td{padding:3px 4px;border:1px solid #cbd5e1;text-align:center}td.l{text-align:right}
tr{page-break-inside:avoid}.s0{background:#fef3c7}.s1{background:#e2e8f0}.s2{background:#ffe4e6}.s3{background:#a7f3d0}.s4{background:#f0fdf4}</style></head><body>
<h1>الإجازات</h1><p>عدد السجلات: ${rows.length} / ${leaves.length}</p>
<table><thead><tr><th>التاريخ</th><th>مدخل الطلب</th><th>طالب الإجازة</th><th>نوع الإجازة</th><th>تاريخ من</th><th>تاريخ إلى</th><th>أيام</th><th>رصيد قبل</th><th>رصيد بعد</th><th>الشيفت</th><th>سبب الإجازة</th><th>حالة الإجازة</th><th>بواسطة</th><th>تعليق على الإجازة</th></tr></thead><tbody>${body}</tbody></table></body></html>`);
  }

  /** حقل تاريخ مع زرّي اليوم السابق/التالي، وعنوانه بجانبه. */
  const dateField = (label: string, short: string, value: string, set: (v: string) => void) => (
    <div className="flex shrink-0 items-center">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 me-1">{short}</span>
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, -1))} disabled={!value}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-3 h-3" /></button>
      <input type="date" dir="ltr" className={`${fieldClass} h-7! px-1! text-[11.5px]! w-28`} value={value} aria-label={label} title={label} onChange={(e) => set(e.target.value)} />
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, 1))} disabled={!value}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-3 h-3" /></button>
    </div>
  );

  /** قائمة بلا عنوان ظاهر: نص «الكل» يوضّح الحقل، والعنوان يبقى لقارئ الشاشة. */
  const filterField = (label: string, all: string, value: string, options: { value: string; label: string }[], set: (v: string) => void) => (
    <SearchableSelect className="flex-1 min-w-24 [&>label]:sr-only" label={label} value={value} options={options} allLabel={all} onChange={set} />
  );
  const filtered = !!(leaveType || status || section || unit || decidedBy || employeeId);
  const clearFilters = () => { setLeaveType(""); setStatus(""); setSection(""); setUnit(""); setDecidedBy(""); setEmployeeId(""); };

  return (
    <div className="flex flex-col gap-2 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الفلاتر: سطر واحد على الشاشات المكتبية */}
      <section aria-label="الفلاتر وأدوات الشاشة"
        className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0">
          {dateField("تاريخ من", "من", from, setFrom)}
          {dateField("تاريخ إلى", "إلى", to, setTo)}
          {filterField("الموظف", "كل الموظفين", employeeId, employeeOptions, setEmployeeId)}
          {filterField("نوع الإجازة", "كل الأنواع", leaveType, typeOptions, setLeaveType)}
          {filterField("حالة الإجازة", "كل الحالات", status, statusOptions, setStatus)}
          {filterField("القسم", "كل الأقسام", section, sectionOptions, setSection)}
          {filterField("الوحدة", "كل الوحدات", unit, unitOptions, setUnit)}
          {filterField("بواسطة", "بواسطة: الكل", decidedBy, byOptions, setDecidedBy)}
        <div className="flex shrink-0 gap-1">
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="مسح الفلاتر" title="مسح الفلاتر" onClick={clearFilters} disabled={!filtered}>
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="تحديث" title="تحديث" onClick={refresh}>
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="طباعة" title="طباعة" onClick={printReport}>
            <Printer aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="primary" size="sm" className="w-7 px-0!" aria-label="تحويل جميع الموافقات إلى تم بالفعل" title="تحويل جميع الموافقات إلى تم بالفعل" onClick={() => setConfirmOpen(true)} disabled={approvedIds.size === 0}>
            <CheckCheck aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
        </div>
      </section>

      {notice && (
        <div role="status" className={`rounded-xl border px-3 py-2 text-sm ${notice.tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>
          {notice.text}
        </div>
      )}

      {/* الجدول */}
      <section aria-label="جدول الإجازات"
        className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[1100px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-20`}><CalendarDays aria-hidden="true" className="inline w-4 h-4 me-1.5" />التاريخ</th>
              <th scope="col" className={`${thClass} w-16`}>مدخل الطلب</th>
              <th scope="col" className={`${thClass} min-w-32`}>طالب الإجازة</th>
              <th scope="col" className={`${thClass} w-28`}>نوع الإجازة</th>
              <th scope="col" className={`${thClass} w-20`}>تاريخ من</th>
              <th scope="col" className={`${thClass} w-20`}>تاريخ إلى</th>
              <th scope="col" className={`${thClass} w-10`}>أيام</th>
              <th scope="col" className={`${thClass} w-16`}>رصيد قبل</th>
              <th scope="col" className={`${thClass} w-16`}>رصيد بعد</th>
              <th scope="col" className={`${thClass} w-20`}>الشيفت</th>
              <th scope="col" className={`${thClass} min-w-16`}>سبب الإجازة</th>
              <th scope="col" className={`${thClass} w-20`}>حالة الإجازة</th>
              <th scope="col" className={`${thClass} w-16`}>بواسطة</th>
              <th scope="col" className={`${thClass} min-w-20`}>تعليق على الإجازة</th>
            </tr>
          </thead>
          <tbody>
            {form && !rows.some((r) => r.id === form.id) && editRow(form)}
            {rows.length === 0 && !form ? (
              <tr>
                <td colSpan={14} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Palmtree aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {leaves.length === 0 ? "لا توجد إجازات مسجلة." : "لا توجد إجازات مطابقة للفلاتر الحالية."}
                </td>
              </tr>
            ) : rows.map((l) => form?.id === l.id ? editRow(form) : (
              <tr key={l.id} {...rowProps(l)} id={`lv-row-${l.id}`} tabIndex={0} title="زر الماوس الأيمن للإجراءات"
                className={`border-y border-slate-200/80 dark:border-slate-700/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 ${STATUS_STYLE[l.status].row} ${l.id === savedId ? "ring-2 ring-inset ring-primary-500" : ""}`}>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.requestDate)}</span></td>
                <td className={`${tdClass} text-center tabular-nums`}>{l.enteredBy}</td>
                <td className={`${tdClass} font-bold text-slate-900 dark:text-slate-50`}><EmployeeNameLink employeeId={l.employeeId}>{nameOf(l)}</EmployeeNameLink></td>
                <td className={`${tdClass} font-semibold text-primary-800 whitespace-nowrap dark:text-primary-300`}>{l.leaveType}</td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.from)}</span></td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.to)}</span></td>
                <td className={`${tdClass} text-center tabular-nums font-bold`}>{count(l.days)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{count(l.balanceBefore)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{count(l.balanceAfter)}</td>
                <td className={`${tdClass} text-center`}>{l.shift}</td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{l.reason}</td>
                <td className={`${tdClass} text-center`}>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLE[l.status].badge}`}>{STATUS_LABEL[l.status] ?? l.status}</span>
                </td>
                <td className={`${tdClass} text-center tabular-nums`}>{l.decidedBy}</td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{l.comment}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي: دليل ألوان الحالات + عدد السجلات */}
      <footer className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="دليل ألوان الحالات">
          {LEGEND_ORDER.map((s) => (
            <li key={s} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block h-4 w-6 rounded border ${STATUS_STYLE[s].swatch}`} />
              {STATUS_LABEL[s] ?? s}
            </li>
          ))}
        </ul>
        <span className="ms-auto tabular-nums" dir="ltr" aria-live="polite">
          Record : <b>{rows.length}</b> / <b>{leaves.length}</b>
        </span>
      </footer>

      {menu && (() => {
        const l = menu.item;
        const locked = isApproved(l.status);
        const open = l.status === "طلب" || l.status === "قيد المراجعة";
        return (
          <RowContextMenu x={menu.x} y={menu.y} label="إجراءات الإجازة" onClose={closeMenu} items={[
            { key: "edit", label: "تعديل", disabled: locked && !canDecide, onSelect: () => setForm(l) },
            { key: "review", label: "إرسال للمراجعة", disabled: l.status !== "طلب", onSelect: () => decide(l, "قيد المراجعة") },
            { key: "ok", label: "اعتماد", disabled: !canDecide || !open, onSelect: () => decide(l, "موافقة") },
            { key: "no", label: "رفض", disabled: !canDecide || !open, onSelect: () => decide(l, "رفض") },
            { key: "cancel", label: "إلغاء الإجازة", disabled: l.status === "إلغاء" || (locked && !canDecide), onSelect: () => decide(l, "إلغاء") },
            { key: "del", label: "حذف", danger: true, disabled: locked, onSelect: () => remove(l) },
          ]} />
        );
      })()}

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="تحويل جميع الموافقات إلى تم بالفعل" size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>رجوع</Button>
            <Button variant="primary" onClick={convertAll}>تحويل</Button>
          </>
        }>
        <p className="text-sm text-slate-700 dark:text-slate-200">
          سيتم تحويل <b className="tabular-nums">{approvedIds.size}</b> إجازة بحالة «موافقة» من الإجازات المعروضة حالياً إلى «تمت بالفعل». هل تريد المتابعة؟
        </p>
      </Modal>
    </div>
  );
}

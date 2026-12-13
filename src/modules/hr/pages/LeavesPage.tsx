import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, Palmtree, Plus, Printer, RefreshCw, X } from "lucide-react";
import { Button, Modal, SearchableSelect } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { listEmployees } from "../services/employeeDirectory";
import LeaveFormDialog from "../components/LeaveFormDialog";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { loadCardData, usedValues } from "../services/employeeCardStore";
import {
  LEAVE_STATUSES, convertApprovedLeavesToDone, filterLeaves, listLeaves, type HrLeave, type LeaveStatus,
} from "../services/leavesStore";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, addDays, clearBtn, esc, fieldClass, labelClass, printHtml, stepBtn,
  tdClass, thClass, todayIso, type StatusTone,
} from "../components/ledgerStyles";

/** نطاق التاريخ الافتراضي كما في الشاشة المرجعية: من 2026/08/05 إلى 2026/12/03 = آخر 120 يوماً. */
const DEFAULT_RANGE_DAYS = 120;

/** ألوان حالات الإجازات: «موافقة» أخضر واضح، و«تمت بالفعل» أخضر فاتح. */
const STATUS_STYLE: Record<LeaveStatus, StatusTone> = {
  "رفض": TONE_REJECT,
  "إلغاء": TONE_CANCEL,
  "طلب": TONE_REQUEST,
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
const LEGEND_ORDER: LeaveStatus[] = ["طلب", "إلغاء", "رفض", "موافقة", "تمت بالفعل"];

/** yyyy/mm/dd كما في الشاشة المرجعية. */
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
  const [official, setOfficial] = useState("");
  const [status, setStatus] = useState("");
  const [section, setSection] = useState("");
  const [unit, setUnit] = useState("");
  const [decidedBy, setDecidedBy] = useState("");
  const [employeeId, setEmployeeId] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  /** نموذج الإضافة/التعديل: initial=null طلب جديد. key يعيد تهيئة النموذج في كل فتح. */
  const [form, setForm] = useState<{ initial: HrLeave | null; key: string } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const openAdd = useCallback(() => setForm({ initial: null, key: `new-${Date.now()}` }), []);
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
  const officialOptions = useMemo(() => opts(leaves.map((l) => l.officialHoliday)), [leaves]);
  const byOptions = useMemo(() => opts(leaves.map((l) => l.decidedBy)), [leaves]);
  const statusOptions = useMemo(() => LEAVE_STATUSES.map((s) => ({ value: s, label: s })), []);
  const sectionOptions = useMemo(() => opts(usedValues("section")), [leaves, employees]); // eslint-disable-line react-hooks/exhaustive-deps
  const unitOptions = useMemo(() => opts(usedValues("unit")), [leaves, employees]); // eslint-disable-line react-hooks/exhaustive-deps
  const employeeOptions = useMemo(
    () => [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name })),
    [employees],
  );

  // الترتيب كما هو محفوظ دون إعادة ترتيب.
  const rows = useMemo(
    () => filterLeaves(leaves, { leaveType, official, status, section, unit, decidedBy, employeeId, from, to }, orgOf),
    [leaves, leaveType, official, status, section, unit, decidedBy, employeeId, from, to, orgOf],
  );
  const approvedIds = useMemo(() => new Set(rows.filter((r) => r.status === "موافقة").map((r) => r.id)), [rows]);

  /** بعد الحفظ: يظهر السجل في الجدول فوراً حتى لو كانت الفلاتر الحالية تخفيه (نوسّعها ونُعلم المستخدم). */
  function onSaved(saved: HrLeave) {
    setLeaves(listLeaves());
    setEmployees(listEmployees());
    const visible = filterLeaves([saved], { leaveType, official, status, section, unit, decidedBy, employeeId, from, to }, orgOf).length > 0;
    if (!visible) {
      setLeaveType(""); setOfficial(""); setStatus(""); setSection(""); setUnit(""); setDecidedBy(""); setEmployeeId("");
      const day = saved.requestDate.slice(0, 10);
      if (from && day < from) setFrom(day);
      if (to && day > to) setTo(day);
    }
    setSavedId(saved.id);
    setNotice({ tone: "ok", text: `${form?.initial ? "تم تعديل" : "تمت إضافة"} طلب الإجازة${visible ? "" : " (تم توسيع الفلاتر لإظهاره)"}. رصيد قبل ${count(saved.balanceBefore)} ← بعد ${count(saved.balanceAfter)}.` });
    setForm(null);
  }

  // يمرّر الجدول إلى الصف الذي حُفظ للتو.
  useEffect(() => {
    if (savedId) document.getElementById(`lv-row-${savedId}`)?.scrollIntoView({ block: "nearest" });
  }, [savedId, leaves]);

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
      `<td>${count(l.balanceBefore)}</td><td>${count(l.balanceAfter)}</td><td>${esc(l.officialHoliday)}</td><td>${esc(l.shift)}</td>` +
      `<td class="l">${esc(l.reason)}</td><td>${esc(l.status)}</td><td>${esc(l.decidedBy)}</td><td class="l">${esc(l.comment)}</td></tr>`).join("");
    printHtml(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الإجازات</title>
<style>@page{size:A4 landscape}body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:12px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0 8px;font-size:12px;color:#475569}
table{width:100%;border-collapse:collapse;font-size:10px}th{background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e3a8a}td{padding:3px 4px;border:1px solid #cbd5e1;text-align:center}td.l{text-align:right}
tr{page-break-inside:avoid}.s0{background:#fef3c7}.s1{background:#e2e8f0}.s2{background:#ffe4e6}.s3{background:#a7f3d0}.s4{background:#f0fdf4}</style></head><body>
<h1>الإجازات</h1><p>عدد السجلات: ${rows.length} / ${leaves.length}</p>
<table><thead><tr><th>التاريخ</th><th>مدخل الطلب</th><th>طالب الإجازة</th><th>نوع الإجازة</th><th>تاريخ من</th><th>تاريخ إلى</th><th>أيام</th><th>رصيد قبل</th><th>رصيد بعد</th><th>الإجازة الرسمية</th><th>الشيفت</th><th>سبب الإجازة</th><th>حالة الإجازة</th><th>بواسطة</th><th>تعليق على الإجازة</th></tr></thead><tbody>${body}</tbody></table></body></html>`);
  }

  /** حقل تاريخ مع زرّي اليوم السابق/التالي (الأسهم < > في الشاشة المرجعية). */
  const dateField = (label: string, value: string, set: (v: string) => void) => (
    <div className="flex items-center gap-1">
      <span className={`${labelClass} w-14`}>{label}</span>
      <button type="button" className={stepBtn} onClick={() => value && set(addDays(value, -1))} disabled={!value}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-4 h-4" /></button>
      <input type="date" dir="ltr" className={`${fieldClass} w-36`} value={value} aria-label={label} onChange={(e) => set(e.target.value)} />
      <button type="button" className={stepBtn} onClick={() => value && set(addDays(value, 1))} disabled={!value}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-4 h-4" /></button>
    </div>
  );

  /** حقل اختيار مع زر المسح (C في الشاشة المرجعية). */
  const filterField = (label: string, value: string, options: { value: string; label: string }[], set: (v: string) => void) => (
    <div className="flex items-end gap-2">
      <SearchableSelect className="flex-1" label={label} value={value} options={options} allLabel="الكل" onChange={set} />
      <button type="button" className={clearBtn} onClick={() => set("")} disabled={!value} aria-label={`مسح ${label}`} title={`مسح ${label}`}>
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );

  const colCls = "flex flex-col gap-2 w-full sm:w-56";

  return (
    <div className="flex flex-col gap-3 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الفلاتر والأدوات — نفس ترتيب الشاشة المرجعية من اليمين لليسار */}
      <section aria-label="الفلاتر وأدوات الشاشة"
        className="flex flex-wrap items-start gap-x-6 gap-y-4 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className={colCls}>
          {filterField("نوع الإجازة", leaveType, typeOptions, setLeaveType)}
          {filterField("إجازة رسمية", official, officialOptions, setOfficial)}
          {filterField("حالة الإجازة", status, statusOptions, setStatus)}
        </div>

        <div className={colCls}>
          {filterField("القسم", section, sectionOptions, setSection)}
          {filterField("الوحدة", unit, unitOptions, setUnit)}
        </div>

        <div className={colCls}>
          {filterField("بواسطة", decidedBy, byOptions, setDecidedBy)}
          {filterField("الموظف", employeeId, employeeOptions, setEmployeeId)}
        </div>

        <div className="flex flex-col gap-2 self-start">
          <Button variant="primary" size="sm" icon={<CheckCheck aria-hidden="true" className="w-4 h-4" />}
            onClick={() => setConfirmOpen(true)} disabled={approvedIds.size === 0}
            className="max-w-44 h-auto! py-1.5 leading-snug text-center">
            تحويل جميع الموافقات إلى تم بالفعل
          </Button>
          <Button variant="outline" size="sm" icon={<Printer aria-hidden="true" className="w-4 h-4" />} onClick={printReport}>طباعة</Button>
        </div>

        <div className="flex flex-col gap-2 ms-auto">
          {dateField("تاريخ من", from, setFrom)}
          {dateField("تاريخ إلى", to, setTo)}
          <div>
            <Button variant="outline" size="sm" icon={<RefreshCw aria-hidden="true" className="w-4 h-4" />} onClick={refresh}>Refresh</Button>
          </div>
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
        <table className="w-full min-w-[1600px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-32`}><CalendarDays aria-hidden="true" className="inline w-4 h-4 me-1.5" />التاريخ</th>
              <th scope="col" className={`${thClass} w-24`}>مدخل الطلب</th>
              <th scope="col" className={`${thClass} min-w-48`}>طالب الإجازة</th>
              <th scope="col" className={`${thClass} w-44`}>نوع الإجازة</th>
              <th scope="col" className={`${thClass} w-32`}>تاريخ من</th>
              <th scope="col" className={`${thClass} w-32`}>تاريخ إلى</th>
              <th scope="col" className={`${thClass} w-20`}>أيام</th>
              <th scope="col" className={`${thClass} w-24`}>رصيد قبل</th>
              <th scope="col" className={`${thClass} w-24`}>رصيد بعد</th>
              <th scope="col" className={`${thClass} w-36`}>الإجازة الرسمية</th>
              <th scope="col" className={`${thClass} w-28`}>الشيفت</th>
              <th scope="col" className={`${thClass} min-w-44`}>سبب الإجازة</th>
              <th scope="col" className={`${thClass} w-32`}>حالة الإجازة</th>
              <th scope="col" className={`${thClass} w-24`}>بواسطة</th>
              <th scope="col" className={`${thClass} min-w-48`}>تعليق على الإجازة</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={15} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Palmtree aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {leaves.length === 0 ? "لا توجد إجازات مسجلة." : "لا توجد إجازات مطابقة للفلاتر الحالية."}
                </td>
              </tr>
            ) : rows.map((l) => (
              <tr key={l.id} id={`lv-row-${l.id}`} tabIndex={0} title="انقر للتعديل" onClick={() => setForm({ initial: l, key: l.id })}
                onKeyDown={(e) => { if (e.key === "Enter") setForm({ initial: l, key: l.id }); }}
                className={`cursor-pointer border-y border-slate-200/80 dark:border-slate-700/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 ${STATUS_STYLE[l.status].row} ${l.id === savedId ? "ring-2 ring-inset ring-primary-500" : ""}`}>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.requestDate)}</span></td>
                <td className={`${tdClass} text-center tabular-nums`}>{l.enteredBy}</td>
                <td className={`${tdClass} font-bold text-slate-900 dark:text-slate-50`}>{nameOf(l)}</td>
                <td className={`${tdClass} font-semibold text-primary-800 whitespace-nowrap dark:text-primary-300`}>{l.leaveType}</td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.from)}</span></td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{slashDate(l.to)}</span></td>
                <td className={`${tdClass} text-center tabular-nums font-bold`}>{count(l.days)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{count(l.balanceBefore)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{count(l.balanceAfter)}</td>
                <td className={`${tdClass} text-center`}>{l.officialHoliday}</td>
                <td className={`${tdClass} text-center`}>{l.shift}</td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{l.reason}</td>
                <td className={`${tdClass} text-center`}>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLE[l.status].badge}`}>{l.status}</span>
                </td>
                <td className={`${tdClass} text-center tabular-nums`}>{l.decidedBy}</td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{l.comment}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي: دليل ألوان الحالات + عدد السجلات */}
      <footer className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="دليل ألوان الحالات">
          {LEGEND_ORDER.map((s) => (
            <li key={s} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block h-4 w-6 rounded border ${STATUS_STYLE[s].swatch}`} />
              {s}
            </li>
          ))}
        </ul>
        <span className="ms-auto tabular-nums" dir="ltr" aria-live="polite">
          Record : <b>{rows.length}</b> / <b>{leaves.length}</b>
        </span>
      </footer>

      {form && <LeaveFormDialog key={form.key} initial={form.initial} employees={employees} onClose={() => setForm(null)} onSaved={onSaved} />}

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

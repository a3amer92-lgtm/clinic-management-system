import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Users, ChevronRight, ChevronLeft, ChevronDown, CalendarDays, Layers, CheckCircle2, XCircle,
  Clock, Umbrella, Coffee, Hourglass, MinusCircle, Ban, PartyPopper, Printer, Download,
  FileSpreadsheet, FileText, RefreshCw, AlertTriangle, Info, LogIn, LogOut, Timer, User,
} from "lucide-react";
import { SearchableSelect } from "../../../shared/ui";
import { loadStoredAttendance } from "../services/attendanceRecords";
import { listEmployees } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import { employeeSchedule } from "../services/employeeSchedule";
import {
  ARABIC_MONTHS, DAY_STATUS_LABEL, SHIFT_STATUS_LABEL, buildMonthDetails, computeCoverage, formatHours,
  formatDuration, formatTime12, isoLocal, monthToCsv,
  type DayDetail, type DayStatus, type ShiftDetail, type ShiftStatus,
} from "../services/attendanceDetails";

/* ---------- ألوان وأيقونات الحالات ---------- */
const STATUS_STYLE: Record<DayStatus, { cls: string; icon: typeof CheckCircle2; iconCls: string }> = {
  present: { cls: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800", icon: CheckCircle2, iconCls: "text-emerald-600" },
  late: { cls: "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800", icon: Clock, iconCls: "text-orange-500" },
  absent: { cls: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800", icon: XCircle, iconCls: "text-rose-600" },
  leave: { cls: "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800", icon: Umbrella, iconCls: "text-violet-600" },
  rest: { cls: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700", icon: Coffee, iconCls: "text-slate-500" },
  holiday: { cls: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800", icon: PartyPopper, iconCls: "text-sky-600" },
  pending: { cls: "bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700", icon: Hourglass, iconCls: "text-slate-400" },
  nodata: { cls: "bg-slate-50 text-slate-500 border-slate-200 border-dashed dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700", icon: MinusCircle, iconCls: "text-slate-400" },
  noshift: { cls: "bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700", icon: Ban, iconCls: "text-slate-400" },
};

function StatusBadge({ status, label }: { status: DayStatus | ShiftStatus; label?: string }) {
  const st = STATUS_STYLE[status];
  const Icon = st.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border ps-2.5 pe-1.5 py-0.5 text-xs font-bold whitespace-nowrap ${st.cls}`}>
      {label ?? DAY_STATUS_LABEL[status as DayStatus]}
      <Icon aria-hidden="true" className={`w-4 h-4 ${st.iconCls}`} />
    </span>
  );
}

const STAT_CARDS = [
  { key: "workingDays", label: "إجمالي أيام الشهر", icon: CalendarDays, cls: "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-900", num: "text-blue-900 dark:text-blue-200", ico: "text-blue-600" },
  { key: "presentDays", label: "أيام الحضور", icon: CheckCircle2, cls: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900", num: "text-emerald-900 dark:text-emerald-200", ico: "text-emerald-600" },
  { key: "lateDays", label: "أيام التأخير", icon: Clock, cls: "bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:border-orange-900", num: "text-orange-900 dark:text-orange-200", ico: "text-orange-500" },
  { key: "absentDays", label: "أيام الغياب", icon: XCircle, cls: "bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-900", num: "text-rose-900 dark:text-rose-200", ico: "text-rose-600" },
  { key: "leaveDays", label: "أيام الإجازة", icon: Umbrella, cls: "bg-violet-50 border-violet-200 dark:bg-violet-950/30 dark:border-violet-900", num: "text-violet-900 dark:text-violet-200", ico: "text-violet-600" },
] as const;

/* كثافة موحّدة مع شاشة «حضور الموظفين»: رأس py-2 وخلايا px-3 بخط 14px. الخلايا py-1 لأن عمودي
   الشيفت والتاريخ يحويان سطرين (الاسم + الموعد) فيبقى ارتفاع الصف أقل ما يمكن دون قصّ المحتوى. */
const thClass = "px-3 py-2 text-sm font-bold text-start text-white bg-blue-900 dark:bg-blue-950 border-x border-blue-800/60";
const tdClass = "px-3 py-1 text-sm border-x border-slate-200/70 dark:border-slate-700/70";

/** «لم يحن» لأيام قادمة، و«لم يحضر بعد» لليوم الجاري الذي لم تُسجَّل فيه بصمة. */
function dayLabel(d: DayDetail, todayKey: string): string {
  return d.status === "pending" ? (d.date > todayKey ? "لم يحن" : "لم يحضر بعد") : DAY_STATUS_LABEL[d.status];
}
const shortRange = (s: ShiftDetail) => `${s.scheduledIn.slice(11, 16)}–${s.scheduledOut.slice(11, 16)}`;

function monthLabel(y: number, m: number) { return `${ARABIC_MONTHS[m - 1]} ${y}`; }
const slash = (d: string) => d.replace(/-/g, "/");
function longDate(d: DayDetail, y: number, m: number) { return `${d.dayOfMonth} ${ARABIC_MONTHS[m - 1]} ${y}`; }
const nextDayNote = (sched: string, actual: string | null) => (actual && actual.slice(0, 10) !== sched.slice(0, 10) ? " (اليوم التالي)" : "");

interface Dataset { records: ReturnType<typeof loadStoredAttendance>; employees: ReturnType<typeof listEmployees>; shifts: ReturnType<typeof listShifts>; now: string }
function loadDataset(): Dataset {
  return { records: loadStoredAttendance(), employees: listEmployees(), shifts: listShifts(), now: isoLocal(new Date()) };
}

export default function AttendanceDetailsPage() {
  const [data, setData] = useState<Dataset>(loadDataset);
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const sortedEmployees = useMemo(() => [...data.employees].sort((a, b) => a.name.localeCompare(b.name, "ar")), [data.employees]);
  const [employeeId, setEmployeeId] = useState<string>(() => sortedEmployees[0]?.id ?? "");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onDown = (e: MouseEvent) => { if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setExportOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [exportOpen]);

  const employee = data.employees.find((e) => e.id === employeeId);
  const schedule = useMemo(() => employeeSchedule(employee, data.shifts), [employee, data.shifts]);
  const hasSchedule = schedule.length > 0;
  const systemsLabel = hasSchedule ? [...new Set(schedule.map((x) => x.systemName))].join("، ") : "غير مسند";
  const coverage = useMemo(() => computeCoverage(data.records.map((r) => r.recordTime)), [data.records]);
  const employeePunches = useMemo(
    () => data.records.filter((r) => r.employeeId === employeeId).map((r) => r.recordTime),
    [data.records, employeeId],
  );
  const result = useMemo(
    () => buildMonthDetails({ year, month, schedule, punchTimes: employeePunches, coverage, now: data.now }),
    [year, month, schedule, employeePunches, coverage, data.now],
  );
  const { days, stats } = result;
  const monthPunchCount = employeePunches.filter((t) => t.startsWith(`${year}-${String(month).padStart(2, "0")}`)).length;
  const todayKey = data.now.slice(0, 10);

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear()); setMonth(d.getMonth() + 1); setOpen(new Set());
  }
  function toggle(date: string) {
    setOpen((prev) => { const n = new Set(prev); if (n.has(date)) n.delete(date); else n.add(date); return n; });
  }
  function refresh() {
    const fresh = loadDataset();
    setData(fresh);
    if (!fresh.employees.some((e) => e.id === employeeId)) setEmployeeId(fresh.employees[0]?.id ?? "");
  }

  function exportExcel() {
    setExportOpen(false);
    if (!employee) return;
    const blob = new Blob([monthToCsv(days)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-details_${employee.zkCode}_${year}-${String(month).padStart(2, "0")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  /** الطباعة / الحفظ كـ PDF: نافذة طباعة تحوي التقرير كاملاً (كل الأيام وتفاصيل الشيفتات). */
  function printReport() {
    setExportOpen(false);
    if (!employee) return;
    const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
    const rowsHtml = days.map((d) => {
      const det = d.shifts.length
        ? d.shifts.map((s) =>
          `<div>${esc(s.name)}: ${formatTime12(s.scheduledIn)} ← ${formatTime12(s.actualIn)} | ${formatTime12(s.scheduledOut)} ← ${formatTime12(s.actualOut)}${s.lateMinutes ? ` | تأخير ${s.lateMinutes} د` : ""}${s.earlyMinutes ? ` | خروج مبكر ${s.earlyMinutes} د` : ""}${s.overtimeMinutes ? ` | أوفر تايم ${s.overtimeMinutes} د` : ""}${s.missing ? ` | بصمة ${s.missing === "in" ? "حضور" : "انصراف"} غير مسجلة` : ""}</div>`).join("")
        : "—";
      return `<tr><td>${d.dayOfMonth}</td><td>${esc(d.weekday)}</td><td>${esc(DAY_STATUS_LABEL[d.status])}</td><td class="l">${det}</td><td>${formatHours(d.workedMinutes)}</td></tr>`;
    }).join("");
    const cards = STAT_CARDS.map((c) => `<div class="c"><b>${stats[c.key]}</b><span>${c.label}</span></div>`).join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تفاصيل الحضور والانصراف</title>
<style>body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:14px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0;font-size:12px;color:#475569}
.cs{display:flex;gap:8px;margin:10px 0}.c{flex:1;border:1px solid #cbd5e1;border-radius:6px;padding:6px;text-align:center}.c b{display:block;font-size:20px}.c span{font-size:11px}
table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e3a8a;color:#fff;padding:5px;border:1px solid #1e3a8a}td{padding:4px 5px;border:1px solid #cbd5e1;text-align:center;vertical-align:top}td.l{text-align:right}
tr{page-break-inside:avoid}tr:nth-child(even) td{background:#f1f5f9}</style></head><body>
<h1>تفاصيل الحضور والانصراف</h1><p>الموظف: <b>${esc(employee.name)}</b> (كود ${esc(employee.zkCode)}) — الشهر: <b>${esc(monthLabel(year, month))}</b></p>
<p>نظام الحضور: ${esc(systemsLabel)} — إجمالي ساعات العمل: ${formatHours(stats.workedMinutes)} — التأخير: ${stats.lateMinutes} د — الخروج المبكر: ${stats.earlyMinutes} د</p>
<div class="cs">${cards}</div>
<table><thead><tr><th>اليوم</th><th>اليوم (اسم)</th><th>الحالة</th><th>الشيفتات (المقرر ← الفعلي)</th><th>ساعات العمل</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`;
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    frame.srcdoc = html;
    frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); window.setTimeout(() => frame.remove(), 2000); };
    document.body.appendChild(frame);
  }

  const employeeOptions = useMemo(() => sortedEmployees.map((e) => ({ value: e.id, label: e.name })), [sortedEmployees]);
  const iconBtn =
    "w-9 h-9 inline-flex items-center justify-center bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 " +
    "hover:bg-blue-50 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400";

  return (
    <div className="flex flex-col gap-3">
      {/* الشريط العلوي */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-l from-blue-900 to-blue-700 px-4 py-1.5 text-white shadow-sm">
        <Users aria-hidden="true" className="w-6 h-6" />
        <h1 className="text-page-title">تفاصيل الحضور والانصراف</h1>
        <div className="ms-auto flex items-center gap-2">
          <button type="button" onClick={refresh} title="تحديث من آخر البصمات المحفوظة" aria-label="تحديث"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <RefreshCw aria-hidden="true" className="w-4 h-4" />
          </button>
          <button type="button" onClick={printReport} disabled={!employee}
            className="h-8 px-3 inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Printer aria-hidden="true" className="w-4 h-4" />طباعة
          </button>
          <div ref={exportRef} className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={exportOpen} disabled={!employee}
              onClick={() => setExportOpen((v) => !v)}
              className="h-8 px-3 inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <Download aria-hidden="true" className="w-4 h-4" />تصدير<ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
            {exportOpen && (
              <div role="menu" className="absolute end-0 mt-1 z-30 w-44 rounded-lg border border-slate-200 bg-white text-slate-700 shadow-lg py-1 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                <button role="menuitem" type="button" onClick={exportExcel} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700">
                  <FileSpreadsheet aria-hidden="true" className="w-4 h-4 text-emerald-600" />Excel (CSV)
                </button>
                <button role="menuitem" type="button" onClick={printReport} className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700">
                  <FileText aria-hidden="true" className="w-4 h-4 text-rose-600" />PDF (عبر الطباعة)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* الموظف والشهر */}
      <section aria-label="اختيار الموظف والشهر"
        className="flex flex-wrap items-end gap-x-4 gap-y-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
        <div className="w-full sm:w-72 flex items-end gap-2">
          <User aria-hidden="true" className="w-5 h-5 text-blue-800 dark:text-blue-300 mb-2 shrink-0" />
          <SearchableSelect className="flex-1" label="الموظف" value={employeeId} options={employeeOptions}
            allLabel="اختر موظفاً" onChange={(v) => { setEmployeeId(v); setOpen(new Set()); }} />
        </div>
        <div>
          <span className="block text-[11px] font-medium text-slate-500 mb-1">
            <CalendarDays aria-hidden="true" className="inline w-3.5 h-3.5 me-1 text-blue-800 dark:text-blue-300" />الشهر
          </span>
          <div className="inline-flex h-9 items-stretch rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden divide-x divide-x-reverse divide-slate-200 dark:divide-slate-700">
            <button type="button" className={iconBtn} onClick={() => shiftMonth(-1)} aria-label="الشهر السابق" title="الشهر السابق">
              <ChevronRight aria-hidden="true" className="w-4 h-4" />
            </button>
            <output aria-live="polite" className="min-w-36 px-3 inline-flex items-center justify-center text-sm font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 tabular-nums">
              {monthLabel(year, month)}
            </output>
            <button type="button" className={iconBtn} onClick={() => shiftMonth(1)} aria-label="الشهر التالي" title="الشهر التالي">
              <ChevronLeft aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>
        </div>
        {employee && (
          <p className="text-xs text-slate-500 ms-auto">
            نظام الحضور: <b className="text-slate-700 dark:text-slate-200">{systemsLabel}</b> · كود ZK: <b className="tabular-nums">{employee.zkCode}</b>
          </p>
        )}
      </section>

      {!employee ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-16 text-center text-sm text-slate-500">
          {data.employees.length === 0 ? "لا يوجد موظفون مسجلون بعد. أضف موظفاً من شاشة «إضافة موظف»." : "اختر موظفاً لعرض تفاصيل حضوره."}
        </div>
      ) : (
        <>
          {/* بطاقات الإحصائيات */}
          <section aria-label="إحصائيات الشهر" className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {STAT_CARDS.map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.key} className={`rounded-2xl border px-3 py-2 ${c.cls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-2xl leading-7 font-extrabold tabular-nums ${c.num}`}>{stats[c.key]}</span>
                    <Icon aria-hidden="true" className={`w-7 h-7 ${c.ico}`} />
                  </div>
                  <div className={`text-sm font-bold ${c.num}`}>{c.label}</div>
                  {c.key === "leaveDays" && <div className="text-[11px] leading-4 text-slate-500">لا يوجد سجل إجازات في النظام</div>}
                  {c.key === "presentDays" && <div className="text-[11px] leading-4 text-slate-500">يشمل أيام التأخير</div>}
                </div>
              );
            })}
          </section>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-0.5 text-sm text-slate-600 dark:text-slate-300 px-1">
            <span>إجمالي ساعات العمل: <b className="tabular-nums text-blue-900 dark:text-blue-300">{formatHours(stats.workedMinutes)}</b> ساعة</span>
            <span>إجمالي التأخير: <b className="tabular-nums text-orange-700 dark:text-orange-400">{stats.lateMinutes}</b> دقيقة</span>
            <span>إجمالي الخروج المبكر: <b className="tabular-nums text-amber-700 dark:text-amber-400">{stats.earlyMinutes}</b> دقيقة</span>
            {stats.restDays > 0 && <span>أيام الراحة: <b className="tabular-nums">{stats.restDays}</b></span>}
          </div>

          {/* تنبيهات الدقة */}
          {!hasSchedule && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 text-sm dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-900">
              <AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />
              لا يوجد نظام حضور (شيفت) مسند لهذا الموظف، لذلك لا يمكن حساب الحضور والغياب. أسند له شيفتاً (أو أكثر) من «توزيع شيفتات الموظفين».
            </div>
          )}
          {hasSchedule && monthPunchCount === 0 && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 text-sm dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-900">
              <AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />
              لا توجد أي بصمات محفوظة لهذا الموظف في {monthLabel(year, month)}. إن كانت البصمات لم تُسحب أو تُستورد بعد فلن تُحتسب الأيام غياباً إلا ضمن الفترة المسحوبة.
            </div>
          )}

          {/* الجدول — الشهر كاملاً بدون ترقيم صفحات */}
          <section aria-label={`سجل ${monthLabel(year, month)}`}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* على الشاشات الكبيرة: الارتفاع = الشاشة − (الهيدر 56 + التنقل 48 + البانر والفلاتر والكروت والملخص ≈ 290 + التذييل ≈ 55 + هوامش ≈ 30)
                 فيظهر أكبر عدد من الأيام دون تمرير للصفحة. وإن ظهر تنبيه إضافي يكبر التمرير داخل الجدول فقط. */}
            <div className="overflow-auto max-h-[70vh] lg:max-h-[max(300px,calc(100vh-480px))]">
              <table className="w-full min-w-[1040px] border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th scope="col" className={`${thClass} w-14`}><span className="sr-only">تفاصيل</span></th>
                    <th scope="col" className={`${thClass} w-44`}><CalendarDays aria-hidden="true" className="inline w-4 h-4 me-1.5" />التاريخ</th>
                    <th scope="col" className={`${thClass} w-28`}><Layers aria-hidden="true" className="inline w-4 h-4 me-1.5" />الشيفت</th>
                    <th scope="col" className={`${thClass} w-36`}><CheckCircle2 aria-hidden="true" className="inline w-4 h-4 me-1.5" />الحالة</th>
                    <th scope="col" className={`${thClass} w-32`}><LogIn aria-hidden="true" className="inline w-4 h-4 me-1.5" />ميعاد الحضور</th>
                    <th scope="col" className={`${thClass} w-32`}><LogOut aria-hidden="true" className="inline w-4 h-4 me-1.5" />ميعاد الانصراف</th>
                    <th scope="col" className={`${thClass} w-32`}><Timer aria-hidden="true" className="inline w-4 h-4 me-1.5" />ساعات العمل</th>
                    <th scope="col" className={`${thClass} w-40`}>تأخير / خروج مبكر</th>
                    <th scope="col" className={`${thClass} w-32`}>أوفر تايم</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((d, i) => {
                    const isOpen = open.has(d.date);
                    const panelId = `day-panel-${d.date}`;
                    const muted = d.status === "rest" || d.status === "holiday";
                    return (
                      <Fragment key={d.date}>
                        <tr className={`${muted ? "bg-slate-100/80 dark:bg-slate-800/60 text-slate-500" : i % 2 ? "bg-blue-50/60 dark:bg-slate-800/40" : "bg-white dark:bg-slate-900"} ${d.date === todayKey ? "outline outline-2 -outline-offset-2 outline-blue-400" : ""}`}>
                          <td className={`${tdClass} text-center`}>
                            <button type="button" onClick={() => toggle(d.date)} aria-expanded={isOpen} aria-controls={panelId}
                              aria-label={`${isOpen ? "إخفاء" : "عرض"} تفاصيل يوم ${longDate(d, year, month)}`}
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                              <ChevronDown aria-hidden="true" className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                            </button>
                          </td>
                          <td className={tdClass}>
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0">
                              <span className="text-[15px] leading-5 font-bold tabular-nums">{d.dayOfMonth}</span>
                              <span className="text-slate-500">{d.weekday}</span>
                              <bdi className="text-xs text-slate-400 tabular-nums">{slash(d.date)}</bdi>
                              {d.date === todayKey && <span className="text-[11px] font-bold text-blue-700">اليوم</span>}
                            </div>
                          </td>
                          <td className={tdClass}>
                            {d.shifts.length === 0 ? <span className="text-slate-400">—</span> : (
                              <div className="flex flex-col gap-1">
                                {d.shifts.map((sh, k) => (
                                  <div key={k} title={`${sh.name} ${shortRange(sh)}`} className="max-w-[7rem]">
                                    <div className="truncate font-medium leading-5">{sh.name}</div>
                                    <div className="text-[11px] leading-4 text-slate-400 tabular-nums" dir="ltr">{shortRange(sh)}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className={tdClass}><StatusBadge status={d.status} label={dayLabel(d, todayKey)} /></td>
                          <td className={`${tdClass} tabular-nums`}>
                            <PunchCell d={d} kind="in" />
                          </td>
                          <td className={`${tdClass} tabular-nums`}>
                            <PunchCell d={d} kind="out" />
                          </td>
                          <td className={`${tdClass} tabular-nums font-bold`}
                            title={d.workedMinutes === null && d.shifts.some((x) => x.missing) ? "لا تُحتسب الساعات لغياب بصمة الحضور أو الانصراف" : undefined}>
                            {d.workedMinutes !== null ? formatDuration(d.workedMinutes) : <span className="font-normal text-slate-400">--</span>}
                          </td>
                          <td className={tdClass}>
                            <div className="flex flex-wrap gap-1">
                              {d.lateMinutes > 0 && <span className="rounded-md bg-orange-100 text-orange-800 px-2 py-0.5 text-xs font-bold dark:bg-orange-950/50 dark:text-orange-300">تأخير {formatDuration(d.lateMinutes)}</span>}
                              {d.earlyMinutes > 0 && <span className="rounded-md bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-bold dark:bg-amber-950/50 dark:text-amber-300">خروج مبكر {formatDuration(d.earlyMinutes)}</span>}
                              {d.lateMinutes === 0 && d.earlyMinutes === 0 && <span className="text-slate-400">—</span>}
                            </div>
                          </td>
                          <td className={`${tdClass} tabular-nums`}><OvertimeCell d={d} /></td>
                        </tr>
                        {isOpen && (
                          <tr id={panelId}>
                            <td colSpan={9} className="p-0 border-y border-blue-200 dark:border-blue-900">
                              {/* على الشاشات الضيقة يلتصق اللوح بعرض الشاشة حتى لا تختفي الأوقات خلف التمرير الأفقي */}
                              <div className="sticky start-0 w-[calc(100vw-2.25rem)] max-w-full lg:w-auto">
                                <DayPanel d={d} label={dayLabel(d, todayKey)} title={`تفاصيل يوم ${longDate(d, year, month)}`} />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-0.5 px-4 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-blue-50/60 dark:bg-slate-800/40 text-sm text-blue-900 dark:text-blue-200">
              <span className="inline-flex items-center gap-2"><Info aria-hidden="true" className="w-4 h-4" />يمكن الضغط على السهم لعرض تفاصيل الشيفتات الخاصة بكل يوم</span>
              <span className="ms-auto text-slate-600 dark:text-slate-300">عرض الشهر كاملاً: <b className="tabular-nums">{days.length}</b> يوم</span>
              {(stats.pendingDays > 0 || stats.noDataDays > 0) && (
                <span className="basis-full text-xs text-slate-500">
                  {stats.pendingDays > 0 && <>لم يحن موعد {stats.pendingDays} يوم. </>}
                  {stats.noDataDays > 0 && <>{stats.noDataDays} يوم خارج نطاق البيانات المحفوظة فلم يُحتسب غياباً.</>}
                </span>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* ---------- تفاصيل اليوم أسفل صفّه ---------- */
function DayPanel({ d, title, label }: { d: DayDetail; title: string; label: string }) {
  return (
    <div className="bg-blue-50/70 dark:bg-slate-800/60 px-3 py-2">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h3 className="text-sm font-bold text-blue-900 dark:text-blue-200">{title}</h3>
        <StatusBadge status={d.status} label={label} />
      </div>
      {d.shifts.length === 0 ? (
        <p className="text-sm text-slate-500">
          {d.status === "rest" ? "يوم راحة أسبوعية: لا يوجد شيفت مقرر (لا مواعيد حضور/انصراف في نظام الشيفت)."
            : d.status === "noshift" ? "لا يوجد نظام حضور مسند للموظف." : "لا توجد شيفتات في هذا اليوم."}
        </p>
      ) : (
        <div className={`grid gap-2 ${d.shifts.length > 1 ? "md:grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))]" : "grid-cols-1"}`}>
          {d.shifts.map((s, i) => <ShiftCard key={i} s={s} />)}
        </div>
      )}
    </div>
  );
}

function ShiftCard({ s }: { s: ShiftDetail }) {
  const toneCls =
    s.status === "late" ? "border-orange-200 dark:border-orange-900"
      : s.status === "absent" ? "border-rose-200 dark:border-rose-900"
        : s.status === "present" ? "border-emerald-200 dark:border-emerald-900" : "border-slate-200 dark:border-slate-700";
  const row = "flex items-center justify-between gap-3 text-sm";
  const val = "font-bold tabular-nums text-slate-800 dark:text-slate-100";
  return (
    <div className={`rounded-xl border bg-white dark:bg-slate-900 p-2.5 ${toneCls}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-sm font-bold text-blue-900 dark:text-blue-200">الشيفت: {s.name}</span>
        <StatusBadge status={s.status} label={SHIFT_STATUS_LABEL[s.status]} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        <div className={row}><span className="text-slate-500 inline-flex items-center gap-1"><LogIn aria-hidden="true" className="w-3.5 h-3.5" />موعد الحضور</span><span className={val}>{formatTime12(s.scheduledIn)}</span></div>
        <div className={row}><span className="text-slate-500 inline-flex items-center gap-1"><LogIn aria-hidden="true" className="w-3.5 h-3.5" />الحضور الفعلي</span>
          <span className={s.actualIn ? val : "text-slate-400"}>{s.actualIn ? formatTime12(s.actualIn) : "غير مسجَّل"}</span></div>
        <div className={row}><span className="text-slate-500 inline-flex items-center gap-1"><LogOut aria-hidden="true" className="w-3.5 h-3.5" />موعد الانصراف</span>
          <span className={val}>{formatTime12(s.scheduledOut)}{nextDayNote(s.scheduledIn, s.scheduledOut)}</span></div>
        <div className={row}><span className="text-slate-500 inline-flex items-center gap-1"><LogOut aria-hidden="true" className="w-3.5 h-3.5" />الانصراف الفعلي</span>
          <span className={s.actualOut ? val : "text-slate-400"}>{s.actualOut ? `${formatTime12(s.actualOut)}${nextDayNote(s.scheduledIn, s.actualOut)}` : "غير مسجَّل"}</span></div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm font-bold">
        {s.status === "late" && <span className="inline-flex items-center gap-1 text-rose-600"><Clock aria-hidden="true" className="w-4 h-4" />تأخير {s.lateMinutes} دقيقة</span>}
        {(s.status === "present") && s.actualIn && <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 aria-hidden="true" className="w-4 h-4" />لا يوجد تأخير</span>}
        {s.earlyMinutes > 0 && <span className="inline-flex items-center gap-1 text-amber-600"><LogOut aria-hidden="true" className="w-4 h-4" />خروج مبكر {s.earlyMinutes} دقيقة</span>}
        {s.overtimeMinutes !== null && s.overtimeMinutes > 0 && <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400"><Timer aria-hidden="true" className="w-4 h-4" />أوفر تايم {formatDuration(s.overtimeMinutes)}{s.overtimeEnabled ? "" : " (غير مفعّل في الشيفت)"}</span>}
        {s.missing && <span className="inline-flex items-center gap-1 text-rose-600"><AlertTriangle aria-hidden="true" className="w-4 h-4" />لم تُسجَّل بصمة {s.missing === "in" ? "الحضور" : "الانصراف"}</span>}
        {s.status === "absent" && <span className="text-rose-600">لا توجد أي بصمة لهذا الشيفت</span>}
        {s.status === "pending" && <span className="text-slate-500 font-medium">لم يحن موعد الشيفت أو لم ينتهِ بعد</span>}
        {s.status === "nodata" && <span className="text-slate-500 font-medium">خارج نطاق البيانات المحفوظة — لا يمكن الجزم بالغياب</span>}
        <span className="ms-auto inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
          <Timer aria-hidden="true" className="w-4 h-4" />ساعات العمل: <span className="tabular-nums">{s.workedMinutes !== null ? `${formatHours(s.workedMinutes)} ساعة` : "--"}</span>
        </span>
      </div>
    </div>
  );
}

/* ---------- خلايا الحضور / الانصراف / الأوفر تايم (تدعم أكثر من شيفت في اليوم) ---------- */
function PunchCell({ d, kind }: { d: DayDetail; kind: "in" | "out" }) {
  if (d.shifts.length === 0) return <span className="text-slate-400">—</span>;
  return (
    <div className="flex flex-col gap-0.5">
      {d.shifts.map((s, i) => {
        const at = kind === "in" ? s.actualIn : s.actualOut;
        if (at) {
          return (
            <span key={i} className="font-semibold text-slate-800 dark:text-slate-100">
              {formatTime12(at)}
              {kind === "out" && at.slice(0, 10) !== s.scheduledIn.slice(0, 10) && (
                <span className="block text-[11px] font-normal text-slate-400">اليوم التالي</span>
              )}
            </span>
          );
        }
        if (s.missing === kind) {
          return (
            <span key={i} className="inline-flex w-fit items-center gap-1 rounded-md bg-rose-100 text-rose-800 px-2 py-0.5 text-xs font-bold dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle aria-hidden="true" className="w-3 h-3" />غير مسجَّل
            </span>
          );
        }
        return <span key={i} className="text-slate-400">—</span>;
      })}
    </div>
  );
}

function OvertimeCell({ d }: { d: DayDetail }) {
  if (d.overtimeMinutes === null) return <span className="text-slate-400">—</span>;
  const enabled = d.shifts.some((s) => s.overtimeEnabled);
  const factor = d.shifts.find((s) => s.overtimeEnabled)?.overtimeFactor;
  if (d.overtimeMinutes === 0) return <span className="text-slate-400">0 د</span>;
  return (
    <span
      title={enabled ? `الوقت الإضافي التلقائي مفعّل — المعامل ${factor}` : "الوقت الإضافي التلقائي غير مفعّل لهذا اليوم في نظام الشيفتات"}
      className={enabled
        ? "inline-flex items-center gap-1 rounded-md bg-sky-100 text-sky-800 px-2 py-0.5 text-xs font-bold dark:bg-sky-950/50 dark:text-sky-300"
        : "inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 text-slate-500 px-2 py-0.5 text-xs font-bold dark:border-slate-600 dark:text-slate-400"}>
      {formatDuration(d.overtimeMinutes)}
      {enabled && factor !== undefined && factor !== 1 && <span className="font-normal">×{factor}</span>}
    </span>
  );
}

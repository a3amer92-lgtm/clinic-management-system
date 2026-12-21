import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import {
  ChevronRight, ChevronLeft, ChevronDown, CalendarDays, CheckCircle2, XCircle, Umbrella,
  Clock, Coffee, Download,
  CalendarX2, X, FileSpreadsheet, BarChart3, Hourglass, MinusCircle, Ban, PartyPopper, AlarmClock, Briefcase, CirclePlus, FileText, RefreshCw, AlertTriangle, Info, LogIn, LogOut, Timer,
} from "lucide-react";
import { Button, SearchableSelect } from "../../../shared/ui";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, esc, printHtml, stepBtn, tdClass as baseTd, thClass as baseTh,
} from "../components/ledgerStyles";
import { loadStoredAttendance } from "../services/attendanceRecords";
import { listEmployees } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import { listOfficialHolidays, officialHolidayMapFor } from "../services/officialHolidaysStore";
import { employeeSchedule } from "../services/employeeSchedule";
import {
  ARABIC_MONTHS, DAY_STATUS_LABEL, SHIFT_STATUS_LABEL, buildMonthDetails, computeCoverage, formatHours,
  formatDuration, formatTime12, isoLocal, monthToCsv,
  type DayDetail, type DayStatus, type ShiftDetail, type ShiftStatus,
} from "../services/attendanceDetails";

/* ---------- ألوان وأيقونات الحالات (موحدة مع ledgerStyles.ts وشاشة خصومات وإضافات) ---------- */
const STATUS_STYLE: Record<DayStatus, { cls: string; icon: typeof CheckCircle2; iconCls: string }> = {
  present: { cls: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800", icon: CheckCircle2, iconCls: "fill-emerald-600 stroke-white dark:fill-emerald-500 dark:stroke-emerald-950" },
  late: { cls: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800", icon: Clock, iconCls: "text-orange-600 dark:text-orange-300" },
  absent: { cls: TONE_REJECT.badge, icon: XCircle, iconCls: "text-rose-600 dark:text-rose-300" },
  leave: { cls: "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800", icon: Umbrella, iconCls: "text-violet-600 dark:text-violet-300" },
  rest: { cls: TONE_CANCEL.badge, icon: CalendarDays, iconCls: "text-slate-600 dark:text-slate-300" },
  holiday: { cls: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800", icon: PartyPopper, iconCls: "text-sky-600 dark:text-sky-300" },
  pending: { cls: TONE_CANCEL.badge, icon: Hourglass, iconCls: "text-slate-500 dark:text-slate-400" },
  nodata: { cls: "bg-slate-50 text-slate-500 border-slate-300 border-dashed dark:bg-slate-800 dark:text-slate-400 dark:border-slate-600", icon: MinusCircle, iconCls: "text-slate-400" },
  noshift: { cls: "bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700", icon: Ban, iconCls: "text-slate-400" },
};

function StatusBadge({ status, label }: { status: DayStatus | ShiftStatus; label?: string }) {
  const st = STATUS_STYLE[status];
  const Icon = st.icon;
  return (
    <span className={`inline-flex min-w-22 items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${st.cls}`}>
      <Icon aria-hidden="true" className={`w-3 h-3 shrink-0 ${st.iconCls}`} />
      {label ?? DAY_STATUS_LABEL[status as DayStatus]}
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

/* خلايا مضغوطة بنفس مقاس وهوية شاشة الخصومات والإضافات المرجعية (ledgerStyles.ts). */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]! leading-5!`;
const thInner = "inline-flex items-center justify-center gap-1";
const thIcon = "w-3.5 h-3.5 shrink-0";
const tdClass = `${baseTd} px-1.5! py-1! text-xs! text-center`;
const dash = <span className="text-slate-400">–</span>;

const filterBarClass =
  "flex flex-wrap xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 " +
  "dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-input-height:1.75rem] " +
  "[--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0";
const inlineLabelClass = "text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap me-1";

const SUMMARY_KEY = "clinic.hr.attendanceDetails.showSummary";
function readShowSummary(): boolean {
  try { return localStorage.getItem(SUMMARY_KEY) === "1"; } catch { return false; }
}
const NO_SHIFT_TIP = "لا يوجد شيفت مخصص لهذا اليوم";
function NoShiftIcon() {
  return (
    <span role="img" tabIndex={0} title={NO_SHIFT_TIP} aria-label={NO_SHIFT_TIP}
      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
      <CalendarX2 aria-hidden="true" className="w-4 h-4" />
    </span>
  );
}

/** يوم الراحة الأسبوعية (لا شيفت مسند للموظف فيه): أيقونة + Tooltip بدل النص المتكرر. */
function RestDayMark() {
  const label = DAY_STATUS_LABEL.rest;
  return (
    <span role="img" tabIndex={0} aria-label={label}
      className="group relative inline-flex h-5 w-5 items-center justify-center rounded-full border border-primary-100 bg-primary-50 text-primary-700 align-middle focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:border-primary-900 dark:bg-primary-950 dark:text-primary-300">
      <Coffee aria-hidden="true" className="w-3 h-3" />
      {/* جانبي (لا فوق/تحت) حتى لا يقصّه رأس الجدول أو حافة التمرير */}
      <span aria-hidden="true" className="pointer-events-none absolute end-full top-1/2 me-1.5 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 shadow group-hover:opacity-100 group-focus:opacity-100 dark:bg-slate-100 dark:text-slate-900">
        {label}
      </span>
    </span>
  );
}

function dayLabel(d: DayDetail, todayKey: string): string {
  return d.status === "pending" ? (d.date > todayKey ? "لم يحن" : "لم يحضر بعد") : DAY_STATUS_LABEL[d.status];
}
const shortRange = (s: ShiftDetail) => `${s.scheduledIn.slice(11, 16)} – ${s.scheduledOut.slice(11, 16)}`;

function monthLabel(y: number, m: number) { return `${ARABIC_MONTHS[m - 1]} ${y}`; }
/** YYYY-MM-DD ← DD/MM/YYYY (للعرض فقط؛ لا تتغير قيمة d.date). */
const dmy = (d: string) => d.split("-").reverse().join("/");
function longDate(d: DayDetail, y: number, m: number) { return `${d.dayOfMonth} ${ARABIC_MONTHS[m - 1]} ${y}`; }
const nextDayNote = (sched: string, actual: string | null) => (actual && actual.slice(0, 10) !== sched.slice(0, 10) ? " (اليوم التالي)" : "");

interface Dataset { records: ReturnType<typeof loadStoredAttendance>; employees: ReturnType<typeof listEmployees>; shifts: ReturnType<typeof listShifts>; holidays: ReturnType<typeof listOfficialHolidays>; now: string }
function loadDataset(): Dataset {
  return { records: loadStoredAttendance(), employees: listEmployees(), shifts: listShifts(), holidays: listOfficialHolidays(), now: isoLocal(new Date()) };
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
  const [showSummary, setShowSummary] = useState(readShowSummary);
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
  /** بلا موظف مختار = عرض كل الموظفين. */
  const isAll = !employeeId;
  const coverage = useMemo(() => computeCoverage(data.records.map((r) => r.recordTime)), [data.records]);
  const groups = useMemo(() => (isAll ? sortedEmployees : sortedEmployees.filter((e) => e.id === employeeId)).map((emp) => {
    const schedule = employeeSchedule(emp, data.shifts);
    const records = data.records.filter((r) => r.employeeId === emp.id);
    const punchTimes = records.map((r) => r.recordTime);
    /** ملاحظات كل يوم من ملاحظات البصمات المحفوظة للموظف. */
    const notes: Record<string, string> = {};
    for (const r of records) {
      const text = r.note?.trim();
      if (!text) continue;
      const day = r.recordTime.slice(0, 10);
      if (!notes[day]?.split("، ").includes(text)) notes[day] = notes[day] ? `${notes[day]}، ${text}` : text;
    }
    return {
      emp, notes,
      hasSchedule: schedule.length > 0,
      systemsLabel: schedule.length ? [...new Set(schedule.map((x) => x.systemName))].join("، ") : "غير مسند",
      monthPunchCount: punchTimes.filter((t) => t.startsWith(`${year}-${String(month).padStart(2, "0")}`)).length,
      ...buildMonthDetails({ year, month, schedule, punchTimes, coverage, now: data.now, officialHolidays: officialHolidayMapFor(emp.id, data.holidays) }),
    };
  }), [isAll, sortedEmployees, employeeId, data, year, month, coverage]);
  const days = groups.flatMap((g) => g.days);
  const stats = useMemo(() => {
    const total = { ...buildMonthDetails({ year, month, schedule: [], punchTimes: [], coverage, now: data.now }).stats };
    for (const g of groups) for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += g.stats[k];
    return total;
  }, [groups, year, month, coverage, data.now]);
  const single = isAll ? undefined : groups[0];
  const hasSchedule = single?.hasSchedule ?? true;
  const systemsLabel = single?.systemsLabel ?? "";
  const monthPunchCount = single?.monthPunchCount ?? 0;
  const todayKey = data.now.slice(0, 10);
  const overtimeTotal = days.reduce((a, d) => a + (d.overtimeMinutes ?? 0), 0);
  const plain = "text-slate-800 dark:text-slate-100";
  const summary = [
    { label: "ساعات العمل", value: formatDuration(stats.workedMinutes), cls: plain },
    { label: "إجمالي التأخير", value: formatDuration(stats.lateMinutes), cls: stats.lateMinutes ? "text-rose-700 dark:text-rose-400" : plain },
    { label: "خروج مبكر", value: formatDuration(stats.earlyMinutes), cls: stats.earlyMinutes ? "text-amber-700 dark:text-amber-400" : plain },
    { label: "أوفر تايم", value: formatDuration(overtimeTotal), cls: overtimeTotal ? "text-emerald-700 dark:text-emerald-400" : plain },
    { label: "أيام الراحة", value: `${stats.restDays} يوم`, cls: plain },
  ];

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear()); setMonth(d.getMonth() + 1); setOpen(new Set());
  }
  function toggle(date: string) {
    setOpen((prev) => { const n = new Set(prev); if (n.has(date)) n.delete(date); else n.add(date); return n; });
  }
  function toggleSummary() {
    const next = !showSummary;
    setShowSummary(next);
    try { localStorage.setItem(SUMMARY_KEY, next ? "1" : "0"); } catch { /* التخزين غير متاح */ }
  }
  function refresh() {
    const fresh = loadDataset();
    setData(fresh);
    if (employeeId && !fresh.employees.some((e) => e.id === employeeId)) setEmployeeId(fresh.employees[0]?.id ?? "");
  }

  function exportExcel() {
    setExportOpen(false);
    if (!groups.length) return;
    const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const csv = !isAll ? monthToCsv(days) : "\uFEFF" + groups.flatMap((g, gi) => {
      const [head, ...lines] = monthToCsv(g.days).slice(1).split("\r\n");
      const rows = lines.map((l) => `${cell(g.emp.name)},${cell(g.emp.zkCode)},${l}`);
      return gi === 0 ? [`الموظف,كود ZK,${head}`, ...rows] : rows;
    }).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-details_${employee?.zkCode ?? "all"}_${year}-${String(month).padStart(2, "0")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  /** الطباعة / الحفظ كـ PDF: نافذة طباعة تحوي التقرير كاملاً (كل الأيام وتفاصيل الشيفتات). */
  function printReport() {
    setExportOpen(false);
    if (!groups.length) return;
    const rowsOf = (list: DayDetail[]) => list.map((d) => {
      const det = d.shifts.length
        ? d.shifts.map((s) =>
          `<div>${esc(s.name)}: ${formatTime12(s.scheduledIn)} ← ${formatTime12(s.actualIn)} | ${formatTime12(s.scheduledOut)} ← ${formatTime12(s.actualOut)}${s.lateMinutes ? ` | تأخير ${s.lateMinutes} د` : ""}${s.earlyMinutes ? ` | خروج مبكر ${s.earlyMinutes} د` : ""}${s.overtimeMinutes ? ` | أوفر تايم ${s.overtimeMinutes} د` : ""}${s.missing ? ` | بصمة ${s.missing === "in" ? "حضور" : "انصراف"} غير مسجلة` : ""}</div>`).join("")
        : "—";
      return `<tr><td>${d.dayOfMonth}</td><td>${esc(d.weekday)}</td><td>${esc(DAY_STATUS_LABEL[d.status])}</td><td class="l">${det}</td><td>${formatHours(d.workedMinutes)}</td></tr>`;
    }).join("");
    const tableHead = "<thead><tr><th>اليوم</th><th>اليوم (اسم)</th><th>الحالة</th><th>الشيفتات (المقرر ← الفعلي)</th><th>ساعات العمل</th></tr></thead>";
    const tables = groups.map((g) => `${isAll ? `<h2>${esc(g.emp.name)} (كود ${esc(g.emp.zkCode)}) — ${esc(g.systemsLabel)}</h2>` : ""}<table>${tableHead}<tbody>${rowsOf(g.days)}</tbody></table>`).join("");
    const who = employee ? `الموظف: <b>${esc(employee.name)}</b> (كود ${esc(employee.zkCode)})` : `<b>كل الموظفين (${groups.length})</b>`;
    const cards = STAT_CARDS.map((c) => `<div class="c"><b>${stats[c.key]}</b><span>${c.label}</span></div>`).join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تفاصيل الحضور والانصراف</title>
<style>body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:14px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:12px 0 4px;break-after:avoid}p{margin:2px 0;font-size:12px;color:#475569}
.cs{display:flex;gap:8px;margin:10px 0}.c{flex:1;border:1px solid #cbd5e1;border-radius:6px;padding:6px;text-align:center}.c b{display:block;font-size:20px}.c span{font-size:11px}
table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e3a8a;color:#fff;padding:5px;border:1px solid #1e3a8a}td{padding:4px 5px;border:1px solid #cbd5e1;text-align:center;vertical-align:top}td.l{text-align:right}
tr{page-break-inside:avoid}tr:nth-child(even) td{background:#f1f5f9}</style></head><body>
<h1>تفاصيل الحضور والانصراف</h1><p>${who} — الشهر: <b>${esc(monthLabel(year, month))}</b></p>
<p>${isAll ? "" : `نظام الحضور: ${esc(systemsLabel)} — `}إجمالي ساعات العمل: ${formatHours(stats.workedMinutes)} — التأخير: ${stats.lateMinutes} د — الخروج المبكر: ${stats.earlyMinutes} د</p>
<div class="cs">${cards}</div>
${tables}</body></html>`;
    printHtml(html);
  }

  const employeeOptions = useMemo(() => sortedEmployees.map((e) => ({ value: e.id, label: e.name })), [sortedEmployees]);
  const alertCls =
    "flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 " +
    "dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200";

  return (
    <div className="flex flex-col gap-2 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الفلاتر والأدوات: سطر واحد على الشاشات المكتبية مطابق لشاشة الخصومات والإضافات */}
      <section aria-label="اختيار الموظف والشهر وأدوات الشاشة" className={filterBarClass}>
        <div className="flex w-full sm:w-64 shrink-0 items-center gap-1">
          <SearchableSelect className="flex-1 min-w-28 [&>label]:sr-only" label="الموظف" value={employeeId} options={employeeOptions}
            allLabel="كل الموظفين" onChange={(v) => { setEmployeeId(v); setOpen(new Set()); }} />
          {employeeId && (
            <Button variant="outline" size="sm" className="w-7 px-0! gap-0! shrink-0"
              onClick={() => { setEmployeeId(""); setOpen(new Set()); }}
              title="مسح الموظف وعرض الكل" aria-label="مسح الموظف وعرض الكل">
              <X aria-hidden="true" className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        <div className="flex shrink-0 items-center">
          <span className={inlineLabelClass}>
            <CalendarDays aria-hidden="true" className="inline w-3.5 h-3.5 me-1 text-primary-700 dark:text-primary-400" />
            الشهر
          </span>
          <button type="button" className={`${stepBtn} h-7! w-5!`} onClick={() => shiftMonth(-1)} aria-label="الشهر السابق" title="الشهر السابق">
            <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
          <output aria-live="polite"
            className="h-7 min-w-28 px-2 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-[11.5px] font-semibold text-slate-800 tabular-nums whitespace-nowrap dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
            {monthLabel(year, month)}
          </output>
          <button type="button" className={`${stepBtn} h-7! w-5!`} onClick={() => shiftMonth(1)} aria-label="الشهر التالي" title="الشهر التالي">
            <ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>

        {employee && (
          <p className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500 dark:text-slate-400 min-w-0 truncate">
            <span className="truncate">النظام: <b className="font-semibold text-slate-700 dark:text-slate-200">{systemsLabel}</b></span>
            <span className="shrink-0">كود ZK: <b className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">{employee.zkCode}</b></span>
          </p>
        )}

        {/* الأدوات: تحديث / تصدير / الملخص */}
        <div className="ms-auto flex shrink-0 items-center gap-1.5">
          <Button variant="outline" size="sm" className="w-7 px-0! gap-0!" onClick={refresh}
            title="تحديث من آخر البصمات المحفوظة" aria-label="تحديث">
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <div ref={exportRef} className="relative">
            <Button variant="primary" size="sm" className="px-2.5! gap-1.5! whitespace-nowrap"
              icon={<Download aria-hidden="true" className="w-3.5 h-3.5" />}
              aria-haspopup="menu" aria-expanded={exportOpen} disabled={!groups.length}
              onClick={() => setExportOpen((v) => !v)}>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                تصدير
                <ChevronDown aria-hidden="true" className={`w-3 h-3 shrink-0 transition-transform ${exportOpen ? "rotate-180" : ""}`} />
              </span>
            </Button>
            {exportOpen && (
              <div role="menu" className="absolute end-0 mt-1 z-30 w-44 rounded-lg border border-slate-200 bg-white text-slate-700 shadow-lg py-1 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                <button role="menuitem" type="button" onClick={exportExcel} className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-700">
                  <FileSpreadsheet aria-hidden="true" className="w-4 h-4 text-emerald-600" />Excel (CSV)
                </button>
                <button role="menuitem" type="button" onClick={printReport} className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-700">
                  <FileText aria-hidden="true" className="w-4 h-4 text-rose-600" />PDF (عبر الطباعة)
                </button>
              </div>
            )}
          </div>
          <Button variant="outline" size="sm" className="px-2.5! gap-1.5! whitespace-nowrap"
            icon={<BarChart3 aria-hidden="true" className="w-3.5 h-3.5" />}
            onClick={toggleSummary} disabled={!groups.length} aria-expanded={showSummary} aria-controls="attendance-summary">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              الملخص
              <ChevronDown aria-hidden="true" className={`w-3 h-3 shrink-0 transition-transform ${showSummary ? "rotate-180" : ""}`} />
            </span>
          </Button>
        </div>
      </section>

      {!groups.length ? (
        <div className="flex-1 min-h-[320px] flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          لا يوجد موظفون مسجلون بعد. أضف موظفاً من شاشة «إضافة موظف».
        </div>
      ) : (
        <>
          {/* تنبيهات الدقة (مصغّرة وتظهر عند الحاجة فقط) */}
          {!hasSchedule && (
            <div role="status" className={alertCls}>
              <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
              لا يوجد نظام حضور (شيفت) مسند لهذا الموظف، لذلك لا يمكن حساب الحضور والغياب. أسند له شيفتاً من «توزيع شيفتات الموظفين».
            </div>
          )}
          {single && hasSchedule && monthPunchCount === 0 && (
            <div role="status" className={alertCls}>
              <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
              لا توجد أي بصمات محفوظة لهذا الموظف في {monthLabel(year, month)}. إن كانت البصمات لم تُسحب أو تُستورد بعد فلن تُحتسب الأيام غياباً إلا ضمن الفترة المسحوبة.
            </div>
          )}

          {/* ملخص الشهر */}
          <dl id="attendance-summary" hidden={!showSummary} className={showSummary ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2" : undefined}>
            {summary.map((c) => (
              <div key={c.label} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 flex items-baseline justify-between gap-2 dark:border-slate-800 dark:bg-slate-900">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{c.label}</dt>
                <dd className={`text-sm leading-6 font-bold tabular-nums ${c.cls}`}>{c.value}</dd>
              </div>
            ))}
          </dl>

          {/* الجدول — الشهر كاملاً بدون ترقيم صفحات */}
          <section aria-label={`سجل ${monthLabel(year, month)}`}
            className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[1040px] border-collapse">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th scope="col" className={`${thClass} w-10`}>#</th>
                  <th scope="col" className={`${thClass} w-18`}>اليوم</th>
                  <th scope="col" className={`${thClass} w-28`}><span className={thInner}><Briefcase aria-hidden="true" className={thIcon} />الشيفت</span></th>
                  <th scope="col" className={`${thClass} w-24`}><span className={thInner}><CheckCircle2 aria-hidden="true" className={thIcon} />الحالة</span></th>
                  <th scope="col" className={`${thClass} w-24`}><span className={thInner}><LogIn aria-hidden="true" className={thIcon} />ميعاد الحضور</span></th>
                  <th scope="col" className={`${thClass} w-28`}><span className={thInner}><LogOut aria-hidden="true" className={thIcon} />ميعاد الانصراف</span></th>
                  <th scope="col" className={`${thClass} w-24`}><span className={thInner}><AlarmClock aria-hidden="true" className={thIcon} />ساعات العمل</span></th>
                  <th scope="col" className={`${thClass} w-36`}><span className={thInner}><Hourglass aria-hidden="true" className={thIcon} />التأخير / الخروج المبكر</span></th>
                  <th scope="col" className={`${thClass} w-24`}><span className={thInner}><CirclePlus aria-hidden="true" className={thIcon} />الوقت الإضافي</span></th>
                  <th scope="col" className={`${thClass} min-w-36`}><span className={thInner}><FileText aria-hidden="true" className={thIcon} />ملاحظات</span></th>
                  <th scope="col" className={`${thClass} w-14`}>تفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                <Fragment key={g.emp.id}>
                {isAll && (
                  <tr>
                    <th scope="rowgroup" colSpan={11} className="sticky top-8 z-[5] h-7 bg-primary-50 border-y border-primary-200 px-3 text-start text-xs! font-bold text-primary-900 dark:bg-slate-800 dark:border-slate-700 dark:text-primary-200">
                      <EmployeeNameLink employeeId={g.emp.id}>{g.emp.name}</EmployeeNameLink>
                      <span className="ms-3 font-normal text-slate-600 dark:text-slate-300">
                        كود ZK: {g.emp.zkCode} · النظام: {g.systemsLabel}
                        {g.hasSchedule && ` · حضور ${g.stats.presentDays} · تأخير ${g.stats.lateDays} · غياب ${g.stats.absentDays}`}
                        {g.hasSchedule && g.monthPunchCount === 0 && " · لا توجد بصمات هذا الشهر"}
                      </span>
                    </th>
                  </tr>
                )}
                {g.days.map((d, i) => {
                  const rowKey = `${g.emp.id}:${d.date}`;
                  const isOpen = open.has(rowKey);
                  const panelId = `day-panel-${g.emp.id}-${d.date}`;
                  const isToday = d.date === todayKey;
                  const note = g.notes[d.date];
                  const tone = isOpen ? TONE_REQUEST.row
                    : isToday ? "bg-primary-50/60 hover:bg-primary-100/50 dark:bg-primary-950/30 dark:hover:bg-primary-950/50"
                    : i % 2 ? "bg-slate-50/70 hover:bg-slate-100/70 dark:bg-slate-800/40 dark:hover:bg-slate-800/70"
                      : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60";
                  return (
                    <Fragment key={rowKey}>
                      <tr className={`border-y border-slate-200/80 dark:border-slate-700/70 transition-colors ${tone}`}>
                        <td className={`${tdClass} font-bold tabular-nums text-primary-900 dark:text-primary-200`} title={dmy(d.date)}>{d.dayOfMonth}</td>
                        <td className={`${tdClass} font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap`}>{d.weekday}</td>
                        <td className={tdClass}>
                          {d.shifts.length === 0 ? dash : (
                            <div className="flex flex-col items-center gap-0.5">
                              {d.shifts.map((sh, k) => (
                                <div key={k} title={`${sh.name} ${shortRange(sh)}`} className="flex flex-col items-center leading-4 text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                  <span className="truncate max-w-[9rem]">{sh.name}</span>
                                  <bdi dir="ltr" className="tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400">{shortRange(sh)}</bdi>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className={tdClass}>
                          {d.status === "noshift" ? <NoShiftIcon />
                            : d.status === "rest" ? <RestDayMark />
                            : isToday && d.status === "pending"
                              ? <span title={dayLabel(d, todayKey)} className="inline-flex min-w-16 items-center justify-center rounded-full border border-primary-200 bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700 dark:bg-primary-950/60 dark:border-primary-800 dark:text-primary-300">اليوم</span>
                              : <StatusBadge status={d.status} label={dayLabel(d, todayKey)} />}
                        </td>
                        <td className={`${tdClass} tabular-nums`}><PunchCell d={d} kind="in" /></td>
                        <td className={`${tdClass} tabular-nums`}><PunchCell d={d} kind="out" /></td>
                        <td className={`${tdClass} tabular-nums font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap`}
                          title={d.workedMinutes === null && d.shifts.some((x) => x.missing) ? "لا تُحتسب الساعات لغياب بصمة الحضور أو الانصراف" : undefined}>
                          {d.workedMinutes !== null ? formatDuration(d.workedMinutes) : dash}
                        </td>
                        <td className={`${tdClass} ${d.lateMinutes > 0 || d.earlyMinutes > 0 ? "bg-rose-50 dark:bg-rose-950/30" : ""}`}>
                          <div className="flex flex-col items-center font-medium leading-4 whitespace-nowrap text-[11.5px]">
                            {d.lateMinutes > 0 && <span className="text-rose-700 dark:text-rose-400">تأخير {formatDuration(d.lateMinutes)}</span>}
                            {d.earlyMinutes > 0 && <span className="text-amber-700 dark:text-amber-400">خروج مبكر {formatDuration(d.earlyMinutes)}</span>}
                            {d.lateMinutes === 0 && d.earlyMinutes === 0 && dash}
                          </div>
                        </td>
                        <td className={`${tdClass} tabular-nums`}><OvertimeCell d={d} /></td>
                        <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>
                          {note ? <span title={note} className="block max-w-[10rem] mx-auto truncate">{note}</span> : dash}
                        </td>
                        <td className={tdClass}>
                          <button type="button" onClick={() => toggle(rowKey)} aria-expanded={isOpen} aria-controls={panelId}
                            aria-label={`${isOpen ? "إخفاء" : "عرض"} تفاصيل يوم ${longDate(d, year, month)}`}
                            className="w-7 h-5 rounded-md border border-primary-200 bg-white text-primary-700 inline-flex items-center justify-center hover:bg-primary-50 dark:border-slate-600 dark:bg-slate-900 dark:text-primary-300 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
                            <ChevronDown aria-hidden="true" strokeWidth={2.5} className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr id={panelId}>
                          <td colSpan={11} className="p-0 border-b-2 border-amber-300 dark:border-amber-800">
                            {/* على الشاشات الضيقة يلتصق اللوح بعرض الشاشة حتى لا تختفي الأوقات خلف التمرير الأفقي */}
                            <div className="sticky start-0 w-[calc(100vw-2.25rem)] max-w-full lg:w-auto">
                              <DayPanel d={d} title={`تفاصيل يوم ${longDate(d, year, month)}`} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                </Fragment>
                ))}
              </tbody>
            </table>
          </section>

          {/* الشريط السفلي */}
          <footer className="flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <Info aria-hidden="true" className="w-3.5 h-3.5 text-primary-700 dark:text-primary-400" />
              يمكن الضغط على السهم لعرض تفاصيل الشيفتات الخاصة بكل يوم
            </span>
            {(stats.pendingDays > 0 || stats.noDataDays > 0) && (
              <span className="text-slate-500 dark:text-slate-400">
                {stats.pendingDays > 0 && <>لم يحن موعد {stats.pendingDays} يوم. </>}
                {stats.noDataDays > 0 && <>{stats.noDataDays} يوم خارج نطاق البيانات المحفوظة فلم يُحتسب غياباً.</>}
              </span>
            )}
            <span className="ms-auto tabular-nums text-slate-700 dark:text-slate-200">
              {isAll && <><b>{groups.length}</b> موظف · </>}عرض الشهر كاملاً: <b className="text-primary-700 dark:text-primary-400">{groups[0].days.length}</b> يوم
            </span>
          </footer>
        </>
      )}
    </div>
  );
}

/* ---------- تفاصيل اليوم أسفل صفّه: سطر واحد لكل شيفت (يلتف فقط عند ضيق الشاشة) ---------- */
function DayPanel({ d, title }: { d: DayDetail; title: string }) {
  return (
    <div aria-label={title} role="group" className="bg-amber-50 dark:bg-amber-950/30 border-s-4 border-amber-500 px-3 py-1.5 text-start text-xs">
      {d.shifts.length === 0 ? (
        <p className="text-slate-500">
          {d.status === "rest" ? "يوم راحة أسبوعية: لا يوجد شيفت مقرر (لا مواعيد حضور/انصراف في نظام الشيفت)."
            : d.status === "noshift" ? "لا يوجد نظام حضور مسند للموظف."
            : d.status === "holiday" ? `إجازة رسمية (${d.scheduleLabel}): لا يُحتسب هذا اليوم غياباً ولا تأخيراً ولا خصماً.` : "لا توجد شيفتات في هذا اليوم."}
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          {d.shifts.map((s, i) => <ShiftLine key={i} s={s} />)}
        </div>
      )}
    </div>
  );
}

function ShiftLine({ s }: { s: ShiftDetail }) {
  const item = "inline-flex items-center gap-1 whitespace-nowrap";
  const muted = "text-slate-500 dark:text-slate-400";
  const val = "font-bold tabular-nums text-slate-800 dark:text-slate-100";
  const punch = (label: string, Icon: typeof LogIn, sched: string, at: string | null) => (
    <span className={item}>
      <Icon aria-hidden="true" className={`w-3.5 h-3.5 ${muted}`} />
      <span className={muted}>{label}:</span>
      {at ? <span className={val}>{formatTime12(at)}{nextDayNote(s.scheduledIn, at)}</span> : <span className="text-slate-400">غير مسجَّل</span>}
      <span className={muted}>(المقرر {formatTime12(sched)})</span>
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className={item}>
        <span className="font-bold text-primary-900 dark:text-primary-200">الشيفت: {s.name}</span>
        <StatusBadge status={s.status} label={SHIFT_STATUS_LABEL[s.status]} />
      </span>
      {punch("الحضور", LogIn, s.scheduledIn, s.actualIn)}
      {punch("الانصراف", LogOut, s.scheduledOut, s.actualOut)}
      {s.status === "late" && <span className={`${item} font-bold text-rose-600`}><Clock aria-hidden="true" className="w-3.5 h-3.5" />تأخير {s.lateMinutes} دقيقة</span>}
      {s.status === "present" && s.actualIn && <span className={`${item} font-bold text-emerald-600`}><CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />لا يوجد تأخير</span>}
      {s.earlyMinutes > 0 && <span className={`${item} font-bold text-amber-600`}><LogOut aria-hidden="true" className="w-3.5 h-3.5" />خروج مبكر {s.earlyMinutes} دقيقة</span>}
      {s.overtimeMinutes !== null && s.overtimeMinutes > 0 && <span className={`${item} font-bold text-sky-700 dark:text-sky-400`}><Timer aria-hidden="true" className="w-3.5 h-3.5" />أوفر تايم {formatDuration(s.overtimeMinutes)}{s.overtimeEnabled ? "" : " (غير مفعّل)"}</span>}
      {s.missing && <span className={`${item} font-bold text-rose-600`}><AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />لم تُسجَّل بصمة {s.missing === "in" ? "الحضور" : "الانصراف"}</span>}
      {s.status === "absent" && <span className="font-bold text-rose-600">لا توجد أي بصمة لهذا الشيفت</span>}
      {s.status === "pending" && <span className={muted}>لم يحن موعد الشيفت أو لم ينتهِ بعد</span>}
      {s.status === "nodata" && <span className={muted}>خارج نطاق البيانات المحفوظة — لا يمكن الجزم بالغياب</span>}
      <span className={item}>
        <Timer aria-hidden="true" className={`w-3.5 h-3.5 ${muted}`} /><span className={muted}>ساعات العمل:</span>
        <span className={val}>{s.workedMinutes !== null ? `${formatHours(s.workedMinutes)} ساعة` : "--"}</span>
      </span>
    </div>
  );
}

/* ---------- خلايا الحضور / الانصراف / الأوفر تايم (تدعم أكثر من شيفت في اليوم) ---------- */
function PunchCell({ d, kind }: { d: DayDetail; kind: "in" | "out" }) {
  if (d.shifts.length === 0) return dash;
  return (
    <div className="flex flex-col items-center gap-0.5">
      {d.shifts.map((s, i) => {
        const at = kind === "in" ? s.actualIn : s.actualOut;
        if (at) {
          return (
            <span key={i} className="whitespace-nowrap font-medium text-slate-800 dark:text-slate-100">
              {formatTime12(at)}
              {kind === "out" && at.slice(0, 10) !== s.scheduledIn.slice(0, 10) && (
                <span className="ms-1.5 rounded-md bg-violet-50 px-1.5 text-[11px] font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300" title="اليوم التالي">+1 يوم</span>
              )}
            </span>
          );
        }
        if (s.missing === kind) {
          return (
            <span key={i} className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${TONE_REJECT.badge}`}>
              <AlertTriangle aria-hidden="true" className="w-3 h-3" />غير مسجَّل
            </span>
          );
        }
        return <span key={i}>{dash}</span>;
      })}
    </div>
  );
}

function OvertimeCell({ d }: { d: DayDetail }) {
  if (d.overtimeMinutes === null) return dash;
  const enabled = d.shifts.some((s) => s.overtimeEnabled);
  const factor = d.shifts.find((s) => s.overtimeEnabled)?.overtimeFactor;
  if (d.overtimeMinutes === 0) return <span className="text-slate-400">0 د</span>;
  return (
    <span
      title={enabled ? `الوقت الإضافي التلقائي مفعّل — المعامل ${factor}` : "الوقت الإضافي التلقائي غير مفعّل لهذا اليوم في نظام الشيفتات"}
      className={enabled
        ? "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
        : "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] font-bold text-slate-500 dark:border-slate-600 dark:text-slate-400"}>
      {formatDuration(d.overtimeMinutes)}
      {enabled && factor !== undefined && factor !== 1 && <span className="font-normal">×{factor}</span>}
    </span>
  );
}

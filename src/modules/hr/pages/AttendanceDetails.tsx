import { Fragment } from "react";
import {
  CalendarDays, CalendarX2, CheckCircle2, ChevronDown, Clock, Umbrella, Hourglass, MinusCircle, Ban, PartyPopper, XCircle,
  AlertTriangle, FileText, Info, LogIn, LogOut, Timer,
} from "lucide-react";
import {
  ARABIC_MONTHS, DAY_STATUS_LABEL, SHIFT_STATUS_LABEL, formatHours, formatDuration, formatTime12,
  type DayDetail, type DayStatus, type MonthStats, type ShiftDetail, type ShiftStatus,
} from "../../services/attendanceDetails";

/* ==========================================================================
   جدول «الحضور والانصراف» — واجهة معاد بناؤها بالكامل وفق التصميم المرجعي.
   عرض فقط: كل البيانات والحسابات والحالات تأتي جاهزة من الصفحة (buildMonthDetails)
   ولا يوجد هنا أي منطق أعمال. الأعمدة (يمين ← يسار):
   # | اليوم | الشيفت | الحالة | ميعاد الحضور | ميعاد الانصراف | ساعات العمل |
   التأخير / الخروج المبكر | الوقت الإضافي | ملاحظات | التفاصيل
   ========================================================================== */

/* ---------- الحالات (Badges صغيرة متناسقة) ---------- */
const STATUS_STYLE: Record<DayStatus, { cls: string; icon: typeof CheckCircle2; iconCls: string }> = {
  present: { cls: "bg-emerald-100 text-emerald-700 border-transparent dark:bg-emerald-950/50 dark:text-emerald-300", icon: CheckCircle2, iconCls: "fill-emerald-600 stroke-white dark:fill-emerald-500 dark:stroke-emerald-950" },
  late: { cls: "bg-orange-100 text-orange-700 border-transparent dark:bg-orange-950/50 dark:text-orange-300", icon: Clock, iconCls: "text-orange-600" },
  absent: { cls: "bg-rose-100 text-rose-700 border-transparent dark:bg-rose-950/50 dark:text-rose-300", icon: XCircle, iconCls: "text-rose-600" },
  leave: { cls: "bg-violet-100 text-violet-700 border-transparent dark:bg-violet-950/50 dark:text-violet-300", icon: Umbrella, iconCls: "text-violet-600" },
  rest: { cls: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600", icon: CalendarDays, iconCls: "text-slate-700 dark:text-slate-300" },
  holiday: { cls: "bg-sky-100 text-sky-700 border-transparent dark:bg-sky-950/50 dark:text-sky-300", icon: PartyPopper, iconCls: "text-sky-600" },
  pending: { cls: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700", icon: Hourglass, iconCls: "text-slate-400" },
  nodata: { cls: "bg-slate-50 text-slate-500 border-slate-200 border-dashed dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700", icon: MinusCircle, iconCls: "text-slate-400" },
  noshift: { cls: "bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700", icon: Ban, iconCls: "text-slate-400" },
};

export function StatusBadge({ status, label }: { status: DayStatus | ShiftStatus; label?: string }) {
  const st = STATUS_STYLE[status];
  const Icon = st.icon;
  return (
    <span className={`inline-flex min-w-24 items-center justify-center gap-1.5 rounded-full border ps-3 pe-2.5 py-1 text-sm font-semibold whitespace-nowrap ${st.cls}`}>
      {label ?? DAY_STATUS_LABEL[status as DayStatus]}
      <Icon aria-hidden="true" className={`w-4 h-4 ${st.iconCls}`} />
    </span>
  );
}

/* ---------- أنماط الرأس والخلايا ---------- */
const thCls =
  "h-12 px-2 align-middle whitespace-nowrap text-center text-sm font-bold text-white bg-primary-900 " +
  "[&:not(:first-child)]:border-s [&:not(:first-child)]:border-white/10 dark:bg-primary-950";
const thIn = "inline-flex items-center justify-center gap-1.5";
const thIcon = "w-4 h-4 shrink-0 text-white/85";
const tdCls = "px-2 py-1 text-center text-sm align-middle border-s border-slate-200/70 first:border-s-0 dark:border-slate-700/70";
const dash = <span className="text-slate-400">–</span>;
/** YYYY-MM-DD ← DD/MM/YYYY (للعرض فقط). */
const dmy = (d: string) => d.split("-").reverse().join("/");

/** «لم يحن» لأيام قادمة، و«لم يحضر بعد» لليوم الجاري الذي لم تُسجَّل فيه بصمة. */
/** «بدون شيفت» داخل الجدول: أيقونة رمادية صغيرة + Tooltip بالنص الكامل (القيمة الأصلية للحالة لا تتغير). */
const NO_SHIFT_TIP = "لا يوجد شيفت مخصص لهذا اليوم";
function NoShiftIcon() {
  return (
    <span role="img" tabIndex={0} title={NO_SHIFT_TIP} aria-label={NO_SHIFT_TIP}
      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
      <CalendarX2 aria-hidden="true" className="w-4 h-4" />
    </span>
  );
}

function dayLabel(d: DayDetail, todayKey: string): string {
  return d.status === "pending" ? (d.date > todayKey ? "لم يحن" : "لم يحضر بعد") : DAY_STATUS_LABEL[d.status];
}
const shortRange = (s: ShiftDetail) => `${s.scheduledIn.slice(11, 16)}–${s.scheduledOut.slice(11, 16)}`;
function longDate(d: DayDetail, y: number, m: number) { return `${d.dayOfMonth} ${ARABIC_MONTHS[m - 1]} ${y}`; }
const nextDayNote = (sched: string, actual: string | null) => (actual && actual.slice(0, 10) !== sched.slice(0, 10) ? " (اليوم التالي)" : "");

export interface AttendanceTableProps {
  days: DayDetail[];
  stats: MonthStats;
  year: number;
  month: number;
  todayKey: string;
  /** التواريخ المفتوحة تفاصيلها (حالة الصفحة — لم تتغير). */
  open: Set<string>;
  onToggle: (date: string) => void;
  /** ملاحظات كل يوم (من ملاحظات البصمات المحفوظة) بمفتاح yyyy-mm-dd. */
  notesByDate: Record<string, string>;
}

export default function AttendanceTable({ days, stats, year, month, todayKey, open, onToggle, notesByDate }: AttendanceTableProps) {
  const label = `${ARABIC_MONTHS[month - 1]} ${year}`;
  return (
    <section aria-label={`سجل ${label}`}
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:bg-slate-900 dark:border-slate-700">
      {/* الارتفاع = الشاشة − (هيدر التطبيق + التنقل + الصفان العلويان + التذييل)؛ وإن ظهر تنبيه يكبر التمرير داخل الجدول فقط */}
      <div className="overflow-auto max-h-[70vh] lg:max-h-[max(320px,calc(100vh-335px))]">
        <table className="w-full min-w-[1180px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thCls} w-16`}>#</th>
              <th scope="col" className={`${thCls} w-24`}>اليوم</th>
              <th scope="col" className={`${thCls} w-36`}>الشيفت</th>
              <th scope="col" className={`${thCls} w-36`}>الحالة</th>
              <th scope="col" className={`${thCls} w-32`}><span className={thIn}>ميعاد الحضور<LogIn aria-hidden="true" className={thIcon} /></span></th>
              <th scope="col" className={`${thCls} w-32`}><span className={thIn}>ميعاد الانصراف<LogOut aria-hidden="true" className={thIcon} /></span></th>
              <th scope="col" className={`${thCls} w-32`}><span className={thIn}>ساعات العمل<Timer aria-hidden="true" className={thIcon} /></span></th>
              <th scope="col" className={`${thCls} w-44`}>التأخير / الخروج المبكر</th>
              <th scope="col" className={`${thCls} w-32`}>الوقت الإضافي</th>
              <th scope="col" className={`${thCls} w-40`}><span className={thIn}>ملاحظات<FileText aria-hidden="true" className={thIcon} /></span></th>
              <th scope="col" className={`${thCls} w-24`}>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => {
              const isOpen = open.has(d.date);
              const panelId = `day-panel-${d.date}`;
              const isToday = d.date === todayKey;
              const note = notesByDate[d.date];
              return (
                <Fragment key={d.date}>
                  <tr className={`h-12 border-b border-slate-200/70 dark:border-slate-700/70 ${isToday
                    ? "bg-blue-100/80 dark:bg-blue-950/40"
                    : i % 2 ? "bg-slate-50 hover:bg-blue-50/60 dark:bg-slate-800/40 dark:hover:bg-slate-800/70" : "bg-white hover:bg-blue-50/60 dark:bg-slate-900 dark:hover:bg-slate-800/70"}`}>
                    <td className={`${tdCls} text-xl font-bold tabular-nums text-blue-950 dark:text-blue-100`} title={dmy(d.date)}>{d.dayOfMonth}</td>
                    <td className={`${tdCls} text-base font-semibold text-slate-800 dark:text-slate-100`}>{d.weekday}</td>
                    <td className={tdCls}>
                      {d.shifts.length === 0 ? dash : (
                        <div className="flex flex-col items-center">
                          {d.shifts.map((sh, k) => (
                            <div key={k} title={`${sh.name} ${shortRange(sh)}`} className="flex flex-col items-center leading-5 max-w-full">
                              <span className="truncate max-w-[8.5rem] font-semibold text-slate-800 dark:text-slate-100">{sh.name}</span>
                              <bdi dir="ltr" className="text-[13px] text-slate-600 dark:text-slate-300 tabular-nums">{shortRange(sh)}</bdi>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={tdCls}>
                      {d.status === "noshift" ? <NoShiftIcon />
                        : isToday && d.status === "pending"
                          ? <span title={dayLabel(d, todayKey)} className="inline-flex min-w-24 items-center justify-center rounded-full bg-blue-100 text-blue-700 px-3 py-1 text-sm font-semibold dark:bg-blue-950/60 dark:text-blue-300">اليوم</span>
                          : <StatusBadge status={d.status} label={dayLabel(d, todayKey)} />}
                    </td>
                    <td className={`${tdCls} tabular-nums`}><PunchCell d={d} kind="in" /></td>
                    <td className={`${tdCls} tabular-nums`}><PunchCell d={d} kind="out" /></td>
                    <td className={`${tdCls} tabular-nums font-semibold`}
                      title={d.workedMinutes === null && d.shifts.some((x) => x.missing) ? "لا تُحتسب الساعات لغياب بصمة الحضور أو الانصراف" : undefined}>
                      {d.workedMinutes !== null ? formatDuration(d.workedMinutes) : <span className="font-normal text-slate-400">--</span>}
                    </td>
                    <td className={`${tdCls} ${d.lateMinutes > 0 || d.earlyMinutes > 0 ? "bg-rose-50/80 dark:bg-rose-950/20" : ""}`}>
                      <div className="flex flex-wrap items-center justify-center gap-x-2">
                        {d.lateMinutes > 0 && <span className="font-bold text-rose-600 dark:text-rose-400">تأخير {formatDuration(d.lateMinutes)}</span>}
                        {d.earlyMinutes > 0 && <span className="font-bold text-amber-700 dark:text-amber-400">خروج مبكر {formatDuration(d.earlyMinutes)}</span>}
                        {d.lateMinutes === 0 && d.earlyMinutes === 0 && dash}
                      </div>
                    </td>
                    <td className={`${tdCls} tabular-nums`}><OvertimeCell d={d} /></td>
                    <td className={tdCls}>
                      {note ? <span title={note} className="block max-w-[9.5rem] truncate mx-auto text-slate-700 dark:text-slate-200">{note}</span> : dash}
                    </td>
                    <td className={tdCls}>
                      <button type="button" onClick={() => onToggle(d.date)} aria-expanded={isOpen} aria-controls={panelId}
                        aria-label={`${isOpen ? "إخفاء" : "عرض"} تفاصيل يوم ${longDate(d, year, month)}`}
                        className="w-10 h-8 rounded-lg border border-blue-200 bg-white text-blue-700 inline-flex items-center justify-center hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                        <ChevronDown aria-hidden="true" className={`w-5 h-5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr id={panelId}>
                      <td colSpan={11} className="p-0 border-y border-blue-200 dark:border-blue-900">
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

      <div className="flex flex-wrap items-center gap-x-5 gap-y-0.5 px-3 py-1.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-[13px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-2"><Info aria-hidden="true" className="w-4 h-4" />يمكن الضغط على السهم لعرض تفاصيل الشيفتات الخاصة بكل يوم</span>
        <span className="ms-auto">عرض الشهر كاملاً: <b className="tabular-nums">{days.length}</b> يوم</span>
        {(stats.pendingDays > 0 || stats.noDataDays > 0) && (
          <span className="basis-full text-xs text-slate-500">
            {stats.pendingDays > 0 && <>لم يحن موعد {stats.pendingDays} يوم. </>}
            {stats.noDataDays > 0 && <>{stats.noDataDays} يوم خارج نطاق البيانات المحفوظة فلم يُحتسب غياباً.</>}
          </span>
        )}
      </div>
    </section>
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
    <div className="flex flex-col items-center gap-0.5">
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


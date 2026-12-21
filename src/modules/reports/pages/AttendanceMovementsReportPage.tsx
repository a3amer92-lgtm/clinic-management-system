import { useMemo, useState } from "react";
import {
  RefreshCw, FileSpreadsheet, AlertTriangle, ArrowUp, ArrowDown, Info,
  FileText, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Fingerprint,
} from "lucide-react";
import { Button } from "../../../shared/ui";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../../hr/types";
import { loadStoredAttendance } from "../../hr/services/attendanceRecords";
import { listEmployees } from "../../hr/services/employeeDirectory";
import { listShifts } from "../../hr/services/shiftsStore";
import {
  TONE_CANCEL, TONE_REQUEST, addDays, fieldClass, stepBtn, tdClass as baseTd, thClass as baseTh,
} from "../../hr/components/ledgerStyles";
import SearchableSelect from "../components/SearchableSelect";
import {
  PUNCH_LABEL, SOURCE_LABEL, buildMovementReport, movementsToCsv,
  formatDateDMY, formatTimeHM,
  type MovementFilter, type MovementReportParams, type MovementRow,
} from "../services/attendanceMovements";

const PAGE_SIZE = 500;

/** أنماط موحّدة مع شاشة «خصومات وإضافات» المرجعية وشاشات الحضور والانصراف (ledgerStyles.ts). */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs! text-center`;
const filterBarClass =
  "rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 " +
  "[--ui-control-height:1.75rem] [--ui-input-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0";
const inlineLabelClass = "text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap me-1";
const compactDate = `${fieldClass} h-7! w-28 px-1! text-[11.5px]!`;
const badgeBase = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap";
const EMERALD_BADGE =
  "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
const PRIMARY_BADGE =
  "bg-primary-50 text-primary-800 border-primary-200 dark:bg-primary-950/50 dark:text-primary-300 dark:border-primary-800";
const VIOLET_BADGE =
  "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800";
const PUNCH_BADGE = {
  in: EMERALD_BADGE,
  out: TONE_REQUEST.badge,
  unknown: TONE_CANCEL.badge,
} as const;

const MOVEMENT_OPTIONS: { value: MovementFilter; label: string }[] = [
  { value: "all", label: "الكل (حضور وانصراف)" },
  { value: "in", label: "حضور فقط" },
  { value: "out", label: "انصراف فقط" },
];

function pad(n: number) { return String(n).padStart(2, "0"); }
function toDateInput(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function defaultParams(): MovementReportParams {
  const now = new Date();
  return {
    fromDate: toDateInput(new Date(now.getFullYear(), now.getMonth(), 1)), fromTime: "00:00",
    toDate: toDateInput(now), toTime: "23:59",
    classification: "", employeeId: "", includeDoctors: true, movement: "all",
  };
}

interface Dataset { records: AttendanceRecord[]; employees: HrEmployee[]; shifts: HrShiftSystem[] }
function loadDataset(): Dataset {
  return { records: loadStoredAttendance(), employees: listEmployees(), shifts: listShifts() };
}

export default function AttendanceMovementsReportPage() {
  const [data, setData] = useState<Dataset>(loadDataset);
  const [draft, setDraft] = useState<MovementReportParams>(defaultParams);
  const [applied, setApplied] = useState<MovementReportParams>(defaultParams);
  const [error, setError] = useState("");
  const [sortDesc, setSortDesc] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [summaryOpen, setSummaryOpen] = useState(false); // ملخص التقرير مغلق افتراضياً

  const classificationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of data.employees) if (e.classification?.trim()) set.add(e.classification.trim());
    return [...set].sort((a, b) => a.localeCompare(b, "ar")).map((c) => ({ value: c, label: c }));
  }, [data.employees]);

  // الموظفون المتاحون للاختيار يتبعون التصنيف المحدد.
  const employeeOptions = useMemo(
    () => data.employees
      .filter((e) => !draft.classification || (e.classification?.trim() ?? "") === draft.classification)
      .sort((a, b) => a.name.localeCompare(b.name, "ar"))
      .map((e) => ({ value: e.id, label: e.name })),
    [data.employees, draft.classification],
  );

  const result = useMemo(
    () => buildMovementReport(data.records, data.employees, data.shifts, applied),
    [data, applied],
  );
  // ترتيب العرض فقط: التاريخ ثم الموظف ثم وقت الحركة، لتتجاور حركات الموظف الواحد في اليوم.
  // (الفرز التنازلي يعكس التاريخ والوقت ويُبقي الموظفين بترتيب الأسماء.) السجلات نفسها لا تتغير.
  const rows = useMemo(() => {
    const dir = sortDesc ? -1 : 1;
    return [...result.rows].sort((a, b) =>
      dir * a.date.localeCompare(b.date) ||
      a.name.localeCompare(b.name, "ar") || a.employeeId.localeCompare(b.employeeId) ||
      dir * a.recordTime.localeCompare(b.recordTime));
  }, [result.rows, sortDesc]);
  const shownRows = rows.slice(0, limit);
  // عدد صفوف كل مجموعة (موظف + يوم) عند أول صف منها، و0 لبقية صفوفها (يُدمج الاسم رأسياً).
  const nameSpans = useMemo(() => {
    const spans = new Array<number>(shownRows.length).fill(0);
    let start = 0;
    for (let i = 1; i <= shownRows.length; i++) {
      const prev = shownRows[i - 1], cur = shownRows[i];
      if (!cur || cur.employeeId !== prev.employeeId || cur.date !== prev.date) { spans[start] = i - start; start = i; }
    }
    return spans;
  }, [shownRows]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(applied);
  const set = <K extends keyof MovementReportParams>(k: K, v: MovementReportParams[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  function changeClassification(c: string) {
    setDraft((d) => {
      const emp = data.employees.find((e) => e.id === d.employeeId);
      const keep = !c || !emp || (emp.classification?.trim() ?? "") === c;
      return { ...d, classification: c, employeeId: keep ? d.employeeId : "" };
    });
  }

  function refresh() {
    if (!draft.fromDate || !draft.toDate) { setError("حدد تاريخ البداية وتاريخ النهاية."); return; }
    if (`${draft.fromDate}T${draft.fromTime || "00:00"}` > `${draft.toDate}T${draft.toTime || "23:59"}`) {
      setError("بداية الفترة بعد نهايتها. عدّل التاريخ.");
      return;
    }
    setError("");
    const fresh = loadDataset(); // يقرأ آخر البصمات المحفوظة (المسحوبة أو المستوردة)
    setData(fresh);
    setApplied({ ...draft });
    setLimit(PAGE_SIZE);
  }

  function exportExcel() {
    if (result.rows.length === 0) return;
    const blob = new Blob([movementsToCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-movements_${applied.fromDate}_${applied.toDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const appliedEmployee = data.employees.find((e) => e.id === applied.employeeId)?.name;
  const movementLabel = MOVEMENT_OPTIONS.find((o) => o.value === applied.movement)?.label ?? "";

  /** حقل تاريخ مضغوط مع زرّي اليوم السابق/التالي مطابق لشاشة الخصومات والإضافات. */
  const dateField = (id: string, label: string, short: string, value: string, onChange: (v: string) => void) => (
    <div className="flex shrink-0 items-center">
      <label htmlFor={id} className={inlineLabelClass}>{short}</label>
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && onChange(addDays(value, -1))} disabled={!value}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-3 h-3" /></button>
      <input id={id} type="date" dir="ltr" className={compactDate} value={value} aria-label={label} title={label}
        onChange={(e) => onChange(e.target.value)} />
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && onChange(addDays(value, 1))} disabled={!value}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-3 h-3" /></button>
    </div>
  );

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] w-full flex-col gap-2">
      {/* شريط الفلاتر: سطر واحد على الشاشات الكبيرة مطابق لشاشة الخصومات والإضافات */}
      <section aria-label="فلاتر التقرير" className={filterBarClass}>
        <div className="flex flex-wrap 2xl:flex-nowrap items-center gap-1.5">
          {dateField("rep-from-date", "من تاريخ", "من", draft.fromDate, (v) => set("fromDate", v))}
          {dateField("rep-to-date", "إلى تاريخ", "إلى", draft.toDate, (v) => set("toDate", v))}

          <SearchableSelect className="min-w-36 flex-1 max-w-52 [&>label]:sr-only" label="الموظف" value={draft.employeeId} options={employeeOptions}
            allLabel="جميع الموظفين" onChange={(v) => set("employeeId", v)} />
          <SearchableSelect className="min-w-32 flex-1 max-w-44 [&>label]:sr-only" label="التصنيف" value={draft.classification} options={classificationOptions}
            allLabel="كل التصنيفات" onChange={changeClassification} />

          <div role="radiogroup" aria-label="نوع الحركات" className="flex shrink-0 items-center gap-2 px-1">
            {MOVEMENT_OPTIONS.map((o) => (
              <label key={o.value} className="inline-flex h-7 items-center gap-1 text-[11.5px] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap select-none">
                <input type="radio" name="rep-movement" className="h-3.5 w-3.5 accent-primary-700"
                  checked={draft.movement === o.value} onChange={() => set("movement", o.value)} />
                {o.label}
              </label>
            ))}
          </div>

          <label className="inline-flex h-7 shrink-0 items-center gap-1 text-[11.5px] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap select-none px-1">
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary-700" checked={draft.includeDoctors}
              onChange={(e) => set("includeDoctors", e.target.checked)} />
            تضمين حركات الأطباء
          </label>

          <div className="ms-auto flex shrink-0 items-center gap-1.5">
            <Button size="sm" className="px-2.5! gap-1.5! whitespace-nowrap" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={refresh}>
              تحديث
            </Button>
            <Button size="sm" variant="outline" className="px-2.5! gap-1.5! whitespace-nowrap" icon={<FileSpreadsheet className="w-3.5 h-3.5" />} onClick={exportExcel}
              disabled={result.rows.length === 0} title="تصدير النتائج الحالية إلى ملف يفتح في Excel">
              تصدير Excel
            </Button>
          </div>
        </div>

        {(error || dirty) && (
          <div className="mt-1.5 text-[11.5px]">
            {error ? (
              <span role="alert" className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5" />{error}
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400" role="status">
                تغيّرت الفلاتر — اضغط «تحديث» لتطبيقها
              </span>
            )}
          </div>
        )}
      </section>

      {/* ملخص التقرير: شريط مضغوط قابل للفتح/الإغلاق */}
      <section aria-label="ملخص التقرير"
        className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <button type="button" onClick={() => setSummaryOpen((v) => !v)}
          aria-expanded={summaryOpen} aria-controls="rep-summary-details"
          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
          <FileText aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-primary-700 dark:text-primary-400" />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">ملخص التقرير</span>
          <span className="hidden sm:inline text-[11.5px] text-slate-500 dark:text-slate-400 truncate">تفاصيل الفلاتر ومصدر البيانات</span>
          <span className="ms-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-primary-700 dark:text-primary-400 whitespace-nowrap">
            {summaryOpen ? "إخفاء التفاصيل" : "عرض التفاصيل"}
            {summaryOpen ? <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" /> : <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />}
          </span>
        </button>

        {summaryOpen && (
          <div id="rep-summary-details" className="border-t border-slate-100 dark:border-slate-800 px-3 pb-2.5 pt-2">
            <h2 className="text-xs font-bold text-slate-800 dark:text-slate-100">تقرير حركات الحضور والانصراف</h2>
            <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">الفترة</dt>
                <dd className="text-slate-800 dark:text-slate-100 tabular-nums">
                  من {formatDateDMY(applied.fromDate)} إلى {formatDateDMY(applied.toDate)}
                </dd></div>
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">التصنيف</dt>
                <dd className="text-slate-800 dark:text-slate-100">{applied.classification || "كل التصنيفات"}</dd></div>
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">الموظف</dt>
                <dd className="text-slate-800 dark:text-slate-100">{appliedEmployee || "جميع الموظفين"}</dd></div>
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">الحركات المعروضة</dt>
                <dd className="text-slate-800 dark:text-slate-100">{movementLabel}</dd></div>
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">حركات الأطباء</dt>
                <dd><span className={`${badgeBase} ${applied.includeDoctors ? EMERALD_BADGE : TONE_CANCEL.badge}`}>{applied.includeDoctors ? "مشمولة" : "مستثناة"}</span></dd></div>
              <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">مصدر الحركة</dt>
                <dd className="flex flex-wrap items-center gap-1.5">
                  <span className={`${badgeBase} ${PRIMARY_BADGE}`}>{SOURCE_LABEL.device}</span>
                  <span className={`${badgeBase} ${VIOLET_BADGE}`}>{SOURCE_LABEL.file}</span>
                </dd></div>
            </dl>
          </div>
        )}
      </section>

      {/* الجدول */}
      <section aria-label="نتائج التقرير"
        className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[900px] table-auto border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} min-w-[9rem]`}>الاسم</th>
              <th scope="col" className={thClass} aria-sort={sortDesc ? "descending" : "ascending"}>
                <button type="button" className="inline-flex items-center gap-1 font-bold text-white hover:text-blue-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded"
                  onClick={() => setSortDesc((v) => !v)} title="عكس ترتيب التاريخ والوقت">
                  التاريخ {sortDesc ? <ArrowDown aria-hidden="true" className="w-3.5 h-3.5" /> : <ArrowUp aria-hidden="true" className="w-3.5 h-3.5" />}
                </button>
              </th>
              <th scope="col" className={thClass}>الشيفت</th>
              <th scope="col" className={thClass}>نوع الحركة</th>
              <th scope="col" className={thClass}>وقت الحركة</th>
              <th scope="col" className={thClass}>مصدر الحركة</th>
              <th scope="col" className={thClass}>التصنيف</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Fingerprint aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {data.records.length === 0
                    ? "لا توجد بصمات محفوظة. اسحب البصمات أو استوردها من شاشة «حركات البصمة» أولاً."
                    : "لا توجد حركات مطابقة للفلاتر في الفترة المحددة."}
                </td>
              </tr>
            )}
            {shownRows.map((r, i) => <MovementTableRow key={r.key} r={r} nameSpan={nameSpans[i]} groupStart={nameSpans[i] > 0 && i > 0} />)}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي */}
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <span className="tabular-nums">عدد الحركات: <b className="text-primary-700 dark:text-primary-400">{rows.length}</b></span>
        {rows.length > limit && (
          <Button size="sm" variant="outline" className="h-7! px-2.5! text-[11.5px]!" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            عرض المزيد ({limit} من {rows.length})
          </Button>
        )}
        {result.unlinkedInPeriod > 0 && (
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 ms-auto">
            <Info aria-hidden="true" className="w-3.5 h-3.5 text-primary-700 dark:text-primary-400" />
            {result.unlinkedInPeriod} حركة في الفترة لأكواد غير مرتبطة بموظف لا تظهر هنا
          </span>
        )}
      </footer>
    </div>
  );
}

function MovementTableRow({ r, nameSpan, groupStart }: { r: MovementRow; nameSpan: number; groupStart: boolean }) {
  return (
    <tr className={`border-y border-slate-200/80 bg-white transition-colors hover:bg-slate-50 dark:border-slate-700/70 dark:bg-slate-900 dark:hover:bg-slate-800/60 ${groupStart ? "[&>td]:border-t-slate-400 dark:[&>td]:border-t-slate-500" : ""}`}>
      {nameSpan > 0 && <td rowSpan={nameSpan} className={`${tdClass} min-w-[9rem] font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900`}>{r.name}</td>}
      <td className={`${tdClass} tabular-nums whitespace-nowrap`} dir="ltr"><span className="block text-center text-slate-600 dark:text-slate-300">{formatDateDMY(r.date)}</span></td>
      <td className={`${tdClass} whitespace-nowrap`}>{r.shiftName || "—"}</td>
      <td className={`${tdClass} whitespace-nowrap`} title={r.punchFromShift ? "محسوب من مواعيد شيفت الموظف" : "كما سجّله الجهاز"}>
        <span className={`${badgeBase} ${PUNCH_BADGE[r.punch]}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {PUNCH_LABEL[r.punch]}
        </span>
      </td>
      <td className={`${tdClass} tabular-nums whitespace-nowrap`} dir="ltr"><span className="block text-center font-semibold text-primary-700 dark:text-primary-400">{formatTimeHM(r.time)}</span></td>
      <td className={`${tdClass} whitespace-nowrap`} title={r.sourceDetail || undefined}>
        <span className={`${badgeBase} ${r.source === "file" ? VIOLET_BADGE : PRIMARY_BADGE}`}>{SOURCE_LABEL[r.source]}</span>
      </td>
      <td className={`${tdClass} whitespace-nowrap`}>{r.classification || "—"}</td>
    </tr>
  );
}

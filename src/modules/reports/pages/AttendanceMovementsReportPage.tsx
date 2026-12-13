import { useMemo, useState } from "react";
import {
  ClipboardList, RefreshCw, FileSpreadsheet, AlertTriangle, ArrowUp, ArrowDown, Info,
  FileText, ChevronDown, ChevronUp,
} from "lucide-react";
import { Badge, Button } from "../../../shared/ui";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../../hr/types";
import { loadStoredAttendance } from "../../hr/services/attendanceRecords";
import { listEmployees } from "../../hr/services/employeeDirectory";
import { listShifts } from "../../hr/services/shiftsStore";
import SearchableSelect from "../components/SearchableSelect";
import {
  PUNCH_LABEL, SOURCE_LABEL, buildMovementReport, movementsToCsv,
  formatDateDMY, formatTimeHM,
  type MovementFilter, type MovementReportParams, type MovementRow,
} from "../services/attendanceMovements";

const PAGE_SIZE = 500;

const fieldClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 tabular-nums " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
  "dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600";
const labelClass = "block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1";
const cellClass = "border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-center align-middle";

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

  return (
    <div className="flex flex-col gap-3 w-full max-w-6xl mx-auto px-2 sm:px-4">
      {/* العنوان */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-950/40 flex items-center justify-center">
          <ClipboardList className="w-5 h-5 text-primary-700 dark:text-primary-400" />
        </div>
        <div>
          <h1 className="text-page-title text-slate-800 dark:text-slate-100">تقرير حركات الحضور والانصراف</h1>
          <p className="text-xs text-slate-500">التقارير / تقارير الموارد البشرية</p>
        </div>
      </div>

      {/* الفلاتر */}
      <section aria-label="فلاتر التقرير"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <div className="w-36">
            <label htmlFor="rep-from-date" className={labelClass}>من تاريخ</label>
            <input id="rep-from-date" type="date" className={fieldClass} value={draft.fromDate}
              onChange={(e) => set("fromDate", e.target.value)} />
          </div>
          <div className="w-36">
            <label htmlFor="rep-to-date" className={labelClass}>إلى تاريخ</label>
            <input id="rep-to-date" type="date" className={fieldClass} value={draft.toDate}
              onChange={(e) => set("toDate", e.target.value)} />
          </div>

          <SearchableSelect className="w-48" label="الموظف" value={draft.employeeId} options={employeeOptions}
            allLabel="جميع الموظفين" onChange={(v) => set("employeeId", v)} />
          <SearchableSelect className="w-44" label="التصنيف" value={draft.classification} options={classificationOptions}
            allLabel="كل التصنيفات" onChange={changeClassification} />

          <fieldset className="min-w-0">
            <legend className={labelClass}>نوع الحركات</legend>
            <div className="flex items-center gap-x-3 h-9">
              {MOVEMENT_OPTIONS.map((o) => (
                <label key={o.value} className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap">
                  <input type="radio" name="rep-movement" className="w-4 h-4 accent-primary-700"
                    checked={draft.movement === o.value} onChange={() => set("movement", o.value)} />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="inline-flex items-center gap-2 h-9 text-sm text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={draft.includeDoctors}
              onChange={(e) => set("includeDoctors", e.target.checked)} />
            تضمين حركات الأطباء
          </label>

          <div className="ms-auto flex items-center gap-2">
            <Button size="sm" className="!h-9" icon={<RefreshCw className="w-4 h-4" />} onClick={refresh}>تحديث</Button>
            <Button size="sm" className="!h-9" variant="outline" icon={<FileSpreadsheet className="w-4 h-4" />} onClick={exportExcel}
              disabled={result.rows.length === 0} title="تصدير النتائج الحالية إلى ملف يفتح في Excel">
              تصدير Excel
            </Button>
          </div>
        </div>

        {(error || dirty) && (
          <div className="mt-1.5 text-xs">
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

      {/* التقرير */}
      <section aria-label="نتائج التقرير"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* ملخص التقرير: شريط صغير قابل للفتح/الإغلاق (حالة محلية فقط، لا يعيد تحميل البيانات) */}
        <div className="border-b border-slate-100 dark:border-slate-800">
          <button type="button" onClick={() => setSummaryOpen((v) => !v)}
            aria-expanded={summaryOpen} aria-controls="rep-summary-details"
            className="w-full flex items-center gap-3 px-4 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
            <FileText className="w-4 h-4 shrink-0 text-primary-700 dark:text-primary-400" />
            <span className="text-sm font-bold text-slate-800 dark:text-slate-100">ملخص التقرير</span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">تفاصيل الفلاتر ومصدر البيانات</span>
            <span className="ms-auto inline-flex items-center gap-1 text-xs font-medium text-primary-700 dark:text-primary-400 whitespace-nowrap">
              {summaryOpen ? "إخفاء التفاصيل" : "عرض التفاصيل"}
              {summaryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>

          {summaryOpen && (
            <div id="rep-summary-details" className="px-4 pb-3 pt-1">
              <h2 className="text-section-title text-slate-800 dark:text-slate-100">تقرير حركات الحضور والانصراف</h2>
              <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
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
                  <dd><Badge tone={applied.includeDoctors ? "emerald" : "slate"} size="sm">{applied.includeDoctors ? "مشمولة" : "مستثناة"}</Badge></dd></div>
                <div><dt className="text-[11px] text-slate-500 dark:text-slate-400">مصدر الحركة</dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="teal" size="sm">{SOURCE_LABEL.device}</Badge>
                    <Badge tone="violet" size="sm">{SOURCE_LABEL.file}</Badge>
                  </dd></div>
              </dl>
            </div>
          )}
        </div>

        <div className="overflow-auto max-h-[calc(100vh-17rem)] min-h-[320px]">
          <table className="w-full table-auto border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-primary-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold">
                <th className={`${cellClass} whitespace-nowrap min-w-[9rem]`}>الاسم</th>
                <th className={`${cellClass} whitespace-nowrap`} aria-sort={sortDesc ? "descending" : "ascending"}>
                  <button className="inline-flex items-center gap-1 font-bold" onClick={() => setSortDesc((v) => !v)}
                    title="عكس ترتيب التاريخ والوقت">
                    التاريخ {sortDesc ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />}
                  </button>
                </th>
                <th className={`${cellClass} whitespace-nowrap`}>الشيفت</th>
                <th className={`${cellClass} whitespace-nowrap`}>نوع الحركة</th>
                <th className={`${cellClass} whitespace-nowrap`}>وقت الحركة</th>
                <th className={`${cellClass} whitespace-nowrap`}>مصدر الحركة</th>
                <th className={`${cellClass} whitespace-nowrap`}>التصنيف</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center text-sm text-slate-400 py-16 border border-slate-200 dark:border-slate-700">
                    {data.records.length === 0
                      ? "لا توجد بصمات محفوظة. اسحب البصمات أو استوردها من شاشة «حضور الموظفين» أولاً."
                      : "لا توجد حركات مطابقة للفلاتر في الفترة المحددة."}
                  </td>
                </tr>
              )}
              {shownRows.map((r, i) => <MovementTableRow key={r.key} r={r} nameSpan={nameSpans[i]} groupStart={nameSpans[i] > 0 && i > 0} />)}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
          <span>عدد الحركات: <b className="text-primary-700 dark:text-primary-400 tabular-nums">{rows.length}</b></span>
          {rows.length > limit && (
            <Button size="sm" variant="outline" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
              عرض المزيد ({limit} من {rows.length})
            </Button>
          )}
          {result.unlinkedInPeriod > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Info className="w-3.5 h-3.5" />
              {result.unlinkedInPeriod} حركة في الفترة لأكواد غير مرتبطة بموظف لا تظهر هنا
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

function MovementTableRow({ r, nameSpan, groupStart }: { r: MovementRow; nameSpan: number; groupStart: boolean }) {
  return (
    <tr className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 ${groupStart ? "[&>td]:border-t-slate-400 dark:[&>td]:border-t-slate-500" : ""}`}>
      {nameSpan > 0 && <td rowSpan={nameSpan} className={`${cellClass} min-w-[9rem] bg-white dark:bg-slate-900`}>{r.name}</td>}
      <td className={`${cellClass} tabular-nums`} dir="ltr"><span className="block text-center">{formatDateDMY(r.date)}</span></td>
      <td className={`${cellClass} whitespace-nowrap`}>{r.shiftName || "—"}</td>
      <td className={`${cellClass} whitespace-nowrap`} title={r.punchFromShift ? "محسوب من مواعيد شيفت الموظف" : "كما سجّله الجهاز"}>
        <Badge size="sm" dot tone={r.punch === "in" ? "emerald" : r.punch === "out" ? "amber" : "slate"}>
          {PUNCH_LABEL[r.punch]}
        </Badge>
      </td>
      <td className={`${cellClass} tabular-nums`} dir="ltr"><span className="block text-center">{formatTimeHM(r.time)}</span></td>
      <td className={`${cellClass} whitespace-nowrap`} title={r.sourceDetail || undefined}>
        <Badge size="sm" tone={r.source === "file" ? "violet" : "teal"}>{SOURCE_LABEL[r.source]}</Badge>
      </td>
      <td className={`${cellClass} whitespace-nowrap`}>{r.classification || "—"}</td>
    </tr>
  );
}

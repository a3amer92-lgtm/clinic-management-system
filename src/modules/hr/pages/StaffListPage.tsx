import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays, CircleCheck, CirclePause, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Plus, RotateCcw, Search, UserMinus, Users, X,
} from "lucide-react";
import { Button, SearchableSelect } from "../../../shared/ui";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, fieldClass, tdClass as baseTd, thClass as baseTh,
} from "../components/ledgerStyles";
import EmployeeNameLink from "../components/EmployeeNameLink";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { loadStaffListData, type StaffListData } from "../services/staffListData";
import {
  EMPTY_STAFF_FILTERS, INSURANCE_LABEL, STAFF_PAGE_SIZES, STAFF_STATUS_LABEL,
  STAFF_COLUMN_WIDTH, filterStaff, formatSalary, hasActiveFilters, staffPageButtons, staffPageWindow, visibleColumns,
  type StaffColumnId, type StaffFilters, type StaffRow, type StaffStatus,
} from "../services/staffListView";

/**
 * قائمة الموظفين (HR): شاشة عرض فقط. كل البيانات من مخازن النظام القائمة (staffListData)؛ لا كتابة ولا بيانات مُنشأة.
 * التصميم: الصورة المرجعية، بمكونات المشروع المشتركة وتوكنز التصميم المعتمدة (بلا CSS عام ولا ألوان/مقاسات جديدة).
 */

/** تفضيل العرض: إظهار عمود الراتب (الافتراضي: ظاهر). مفتاح لا يبدأ بـ clinic. فلا يدخل النسخ الاحتياطي (نفس أسلوب cms.* في المشروع). */
const SHOW_SALARY_KEY = "cms.ui.hr.staffList.showSalary";
const loadShowSalary = (): boolean => { try { return localStorage.getItem(SHOW_SALARY_KEY) !== "0"; } catch { return true; } };
const saveShowSalary = (v: boolean) => { try { localStorage.setItem(SHOW_SALARY_KEY, v ? "1" : "0"); } catch { /* التخزين غير متاح: يبقى الاختيار للجلسة فقط */ } };

/** أيقونة دائرية مملوءة كما في الصورة (علامة صح / إيقاف): الدائرة بلون الحالة والرمز أبيض. */
const filledIcon = "size-3.5 shrink-0 fill-current [&>*:not(circle)]:stroke-white";

const STATUS_VIEW: Record<StaffStatus, { badge: string; icon: ReactNode }> = {
  active: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    icon: <CircleCheck aria-hidden="true" className={filledIcon} />,
  },
  leave: { badge: TONE_REQUEST.badge, icon: <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" /> },
  suspended: { badge: TONE_REJECT.badge, icon: <CirclePause aria-hidden="true" className={filledIcon} /> },
  left: { badge: TONE_CANCEL.badge, icon: <UserMinus aria-hidden="true" className="size-3.5 shrink-0" /> },
};

/** نفس أنماط ومقاسات شاشة «خصومات وإضافات» المرجعية (ledgerStyles.ts). */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs! text-center text-slate-700 break-words dark:text-slate-200`;
const filterBarClass =
  "flex flex-wrap xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 " +
  "dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-input-height:1.75rem] " +
  "[--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0";
const compactSearch = `${fieldClass} h-7! w-full ps-7! pe-2! text-[11.5px]!`;
const pageBtn =
  "inline-flex h-7 min-w-7 items-center justify-center rounded-lg border border-slate-300 bg-white px-2 text-[11.5px] text-slate-700 tabular-nums transition-colors " +
  "hover:bg-slate-50 hover:text-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white " +
  "dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

const EMPTY_TEXT = "—";

export default function StaffListPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<StaffListData>(loadStaffListData);
  const [filters, setFilters] = useState<StaffFilters>(EMPTY_STAFF_FILTERS);
  const [showSalary, setShowSalaryState] = useState(loadShowSalary);
  const [pageSize, setPageSize] = useState<number>(STAFF_PAGE_SIZES[1]);
  const [page, setPage] = useState(1);

  // النوافذ المفتوحة تبقى مركّبة (مخفية) عند التنقل: عند عودة هذه الشاشة للظهور تُعاد قراءة البيانات لتعكس أي تعديل في كارت الموظف.
  const skipFirst = useRef(true);
  useEffect(() => {
    if (skipFirst.current) { skipFirst.current = false; return; }
    setData(loadStaffListData());
  }, []);

  const setFilter = <K extends keyof StaffFilters>(key: K, value: StaffFilters[K]) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
  const setShowSalary = (v: boolean) => { setShowSalaryState(v); saveShowSalary(v); };
  const clearFilters = () => { setFilters(EMPTY_STAFF_FILTERS); setPage(1); };

  const filtered = useMemo(() => filterStaff(data.rows, filters), [data.rows, filters]);
  const rows = filtered;
  const win = staffPageWindow(rows.length, page, pageSize);
  const pageRows = rows.slice(win.start, win.end);

  const departmentOptions = useMemo(() => data.departments.map((v) => ({ value: v, label: v })), [data.departments]);
  const jobTitleOptions = useMemo(() => data.jobTitles.map((v) => ({ value: v, label: v })), [data.jobTitles]);
  const cols = visibleColumns(showSalary);
  const dirty = hasActiveFilters(filters);

  const addEmployee = () => navigate("/settings/hr/add-employee");
  // زر «إضافة» في الهيدر الرئيسي (و Alt+N) يفتح شاشة إضافة الموظف الموجودة.
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: addEmployee, shortcut: "Alt+N" }], []);
  useHeaderShortcuts({ add: addEmployee });

  function cell(r: StaffRow, id: StaffColumnId): ReactNode {
    switch (id) {
      case "code": return <span dir="ltr" className="tabular-nums whitespace-nowrap">{r.code || EMPTY_TEXT}</span>;
      case "name":
        return (
          <EmployeeNameLink employeeId={r.id} className="font-(weight:--ui-font-weight-medium) text-slate-900 dark:text-slate-50">{r.name || EMPTY_TEXT}</EmployeeNameLink>
        );
      case "jobTitle": return r.jobTitle || EMPTY_TEXT;
      case "department": return r.department || EMPTY_TEXT;
      case "hireDate": return <span dir="ltr" className="tabular-nums whitespace-nowrap">{r.hireDate}</span>;
      case "insurance":
        return r.insurance === "uninsured"
          ? <span className="font-(weight:--ui-font-weight-medium) text-amber-700 dark:text-amber-400">{INSURANCE_LABEL.uninsured}</span>
          : INSURANCE_LABEL[r.insurance];
      case "contractType": return r.contractType || EMPTY_TEXT;
      case "status": {
        const v = STATUS_VIEW[r.status];
        return (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${v.badge}`}>
            {v.icon}
            {STAFF_STATUS_LABEL[r.status]}
          </span>
        );
      }
      case "salary": return <span dir="ltr" className="tabular-nums">{formatSalary(r.salary)}</span>;
    }
  }

  return (
    <div className="flex flex-col gap-2 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الفلاتر: سطر واحد على الشاشات المكتبية مطابق لشاشة الخصومات والإضافات */}
      <section aria-label="فلاتر قائمة الموظفين" className={filterBarClass}>
        <div className="relative min-w-32 flex-[1_1_9rem] max-w-48">
          <Search aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2 pointer-events-none" />
          <input type="search" aria-label="كود الموظف" placeholder="كود الموظف" value={filters.code} autoComplete="off"
            className={compactSearch} onChange={(e) => setFilter("code", e.target.value)} />
        </div>
        <div className="relative min-w-40 flex-[2_1_12rem] max-w-72">
          <Search aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2 pointer-events-none" />
          <input type="search" aria-label="اسم الموظف" placeholder="بحث بالاسم" value={filters.name} autoComplete="off"
            className={compactSearch} onChange={(e) => setFilter("name", e.target.value)} />
        </div>
        <SearchableSelect className="min-w-28 flex-[1_1_9rem] [&>label]:sr-only" label="القسم" allLabel="كل الأقسام" value={filters.department} options={departmentOptions} onChange={(v) => setFilter("department", v)} />
        <SearchableSelect className="min-w-28 flex-[1_1_9rem] [&>label]:sr-only" label="المسمى الوظيفي" allLabel="كل المسميات" value={filters.jobTitle} options={jobTitleOptions} onChange={(v) => setFilter("jobTitle", v)} />
        <label className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap text-[11.5px] text-slate-700 dark:text-slate-200 cursor-pointer select-none px-1">
          <input type="checkbox" checked={showSalary} onChange={(e) => setShowSalary(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer accent-primary-700" />
          إظهار عمود الراتب
        </label>
        <Button variant="outline" size="sm" className="w-7 px-0! gap-0! shrink-0" aria-label="مسح الفلاتر" title="مسح الفلاتر"
          disabled={!dirty} onClick={clearFilters}>
          <X aria-hidden="true" className="w-3.5 h-3.5" />
        </Button>
      </section>

      {/* الجدول: الأعمدة من اليمين لليسار بالترتيب المعتمد؛ عند إخفاء الراتب تُعاد نسب الأعمدة المتبقية لتملأ العرض */}
      <section aria-label="جدول الموظفين"
        className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[900px] table-fixed border-collapse">
          <caption className="sr-only">قائمة الموظفين</caption>
          <colgroup>
            {cols.map((c) => <col key={c.id} style={{ width: STAFF_COLUMN_WIDTH[c.id] }} />)}
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr>
              {cols.map((c) => <th key={c.id} scope="col" className={thClass}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={cols.length} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Users aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {data.rows.length === 0 ? "لا يوجد موظفون مسجلون في النظام بعد." : "لا يوجد موظفون مطابقون للفلاتر الحالية."}
                  {data.rows.length > 0 && dirty && (
                    <div className="mt-3">
                      <Button variant="outline" size="sm" icon={<RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />} onClick={clearFilters}>
                        مسح الفلاتر وإظهار الجميع
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ) : pageRows.map((r) => (
              <tr key={r.id}
                className="border-y border-slate-200/80 bg-white transition-colors hover:bg-slate-50 dark:border-slate-700/70 dark:bg-slate-900 dark:hover:bg-slate-800/60">
                {cols.map((c) => <td key={c.id} className={tdClass}>{cell(r, c.id)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي والترقيم */}
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <nav aria-label="ترقيم الصفحات" className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5">
          <label className="inline-flex items-center gap-2 whitespace-nowrap">
            عدد الصفوف في الصفحة:
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="عدد الصفوف في الصفحة"
              className="h-7 rounded-lg border border-slate-300 bg-white px-2 text-[11.5px] tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 dark:border-slate-600 dark:bg-slate-800">
              {STAFF_PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <span className="flex-1 text-center tabular-nums" aria-live="polite">
            {rows.length === 0 ? "لا يوجد موظفون" : <>عرض <b className="text-primary-700 dark:text-primary-400">{win.start + 1} - {win.end}</b> من <b>{rows.length}</b> موظف</>}
          </span>
          <div dir="ltr" className="flex items-center gap-1">
            <button type="button" className={pageBtn} aria-label="الصفحة الأولى" title="الصفحة الأولى" disabled={win.page <= 1} onClick={() => setPage(1)}><ChevronsLeft aria-hidden="true" className="w-3.5 h-3.5" /></button>
            <button type="button" className={pageBtn} aria-label="الصفحة السابقة" title="الصفحة السابقة" disabled={win.page <= 1} onClick={() => setPage(win.page - 1)}><ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" /></button>
            {staffPageButtons(win.page, win.pages).map((n, i) => n === null
              ? <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-slate-400">…</span>
              : (
                <button key={n} type="button" aria-label={`الصفحة ${n}`} aria-current={n === win.page ? "page" : undefined} onClick={() => setPage(n)}
                  className={`${pageBtn} ${n === win.page ? "border-blue-900! bg-blue-900! font-bold text-white! hover:bg-blue-900! dark:border-blue-700! dark:bg-blue-700!" : ""}`}>{n}</button>
              ))}
            <button type="button" className={pageBtn} aria-label="الصفحة التالية" title="الصفحة التالية" disabled={win.page >= win.pages} onClick={() => setPage(win.page + 1)}><ChevronRight aria-hidden="true" className="w-3.5 h-3.5" /></button>
            <button type="button" className={pageBtn} aria-label="الصفحة الأخيرة" title="الصفحة الأخيرة" disabled={win.page >= win.pages} onClick={() => setPage(win.pages)}><ChevronsRight aria-hidden="true" className="w-3.5 h-3.5" /></button>
          </div>
        </nav>
      </footer>
    </div>
  );
}

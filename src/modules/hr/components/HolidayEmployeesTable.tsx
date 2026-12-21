import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import { fieldClass } from "./ledgerStyles";

/** صف موظف في جدول «موقف الموظف خلال الإجازة». القسم والوحدة من كارت الموظف (قراءة فقط). */
export interface HolidayEmployeeRow { id: string; name: string; section: string; unit: string }

const PAGE_SIZE = 10;
const th = "px-1.5 py-1.5 text-[11px] font-bold text-start text-blue-950 bg-blue-100/70 dark:bg-blue-950/60 dark:text-blue-100 whitespace-nowrap";
const td = "px-1.5 py-1 text-[11.5px] text-slate-800 dark:text-slate-100 align-middle";
const norm = (v: string) => v.replace(/[ًٌٍَُِّْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").trim().toLowerCase();

interface Props {
  rows: HolidayEmployeeRow[];
  /** الموظفون المكلّفون بالعمل. */
  workingIds: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  readOnly?: boolean;
}

/** جدول الموظفين: بحث + تصفية بالقسم والوحدة + اختيار (إجازة/راحة | عمل يوم إجازة) لكل موظف + تحديد الكل/إلغاء الكل. */
export default function HolidayEmployeesTable({ rows, workingIds, onChange, readOnly = false }: Props) {
  const [q, setQ] = useState("");
  const [section, setSection] = useState("");
  const [unit, setUnit] = useState("");
  const [page, setPage] = useState(1);

  const sections = useMemo(() => [...new Set(rows.map((r) => r.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")), [rows]);
  const units = useMemo(
    () => [...new Set(rows.filter((r) => !section || r.section === section).map((r) => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")),
    [rows, section],
  );
  const filtered = useMemo(() => {
    const n = norm(q);
    return rows.filter((r) => (!section || r.section === section) && (!unit || r.unit === unit) && (!n || norm(r.name).includes(n)));
  }, [rows, q, section, unit]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const shown = filtered.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);
  const from = filtered.length ? (cur - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(cur * PAGE_SIZE, filtered.length);

  function set(id: string, working: boolean) {
    const next = new Set(workingIds);
    if (working) next.add(id); else next.delete(id);
    onChange(next);
  }
  /** تحديد الكل / إلغاء تحديد الكل — على نتائج التصفية الحالية فقط (كل الصفحات). */
  function setAll(working: boolean) {
    const next = new Set(workingIds);
    for (const r of filtered) { if (working) next.add(r.id); else next.delete(r.id); }
    onChange(next);
  }

  const window_ = useMemo(() => {
    const start = Math.max(1, Math.min(cur - 1, pages - 2));
    return Array.from({ length: Math.min(3, pages) }, (_, i) => start + i);
  }, [cur, pages]);
  const workingInView = filtered.filter((r) => workingIds.has(r.id)).length;
  const navBtn = "h-7 w-7 inline-flex items-center justify-center rounded-lg text-primary-700 hover:bg-primary-50 disabled:opacity-30 disabled:pointer-events-none dark:text-primary-300 dark:hover:bg-slate-800";

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px]">
        <label className="relative min-w-40 flex-1">
          <span className="sr-only">البحث باسم الموظف</span>
          <Search aria-hidden="true" className="pointer-events-none absolute end-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input type="search" className={`${fieldClass} h-7! w-full pe-9 text-[11.5px]!`} placeholder="البحث باسم الموظف..." value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </label>
        <select aria-label="الوحدة" className={`${fieldClass} h-7! min-w-28 px-1.5! text-[11.5px]!`} value={unit} onChange={(e) => { setUnit(e.target.value); setPage(1); }}>
          <option value="">كل الوحدات</option>
          {units.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select aria-label="القسم" className={`${fieldClass} h-7! min-w-28 px-1.5! text-[11.5px]!`} value={section}
          onChange={(e) => { setSection(e.target.value); setUnit(""); setPage(1); }}>
          <option value="">كل الأقسام</option>
          {sections.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
          <span>تحديد من يعمل يوم الإجازة ({filtered.length} موظف في النتائج، يعمل منهم {workingInView}):</span>
          <button type="button" onClick={() => setAll(true)} disabled={!filtered.length}
            className="rounded-lg border border-primary-200 bg-primary-50 px-2 py-0.5 text-[11px] font-semibold text-primary-800 hover:bg-primary-100 disabled:opacity-40 dark:border-primary-800 dark:bg-primary-950/40 dark:text-primary-200">
            تحديد الكل (عمل)
          </button>
          <button type="button" onClick={() => setAll(false)} disabled={!filtered.length}
            className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
            إلغاء تحديد الكل (إجازة)
          </button>
        </div>
      )}

      <div className="overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full min-w-[520px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={th}>القسم</th>
              <th scope="col" className={th}>الوحدة</th>
              <th scope="col" className={th}>اسم الموظف</th>
              <th scope="col" className={th}>موقف الموظف خلال الإجازة</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={4} className={`${td} py-8 text-center text-slate-500`}>
                {rows.length === 0 ? "لا يوجد موظفون مسجلون في النظام." : "لا يوجد موظف مطابق للبحث."}
              </td></tr>
            )}
            {shown.map((r, i) => {
              const working = workingIds.has(r.id);
              const radio = "h-4 w-4 accent-primary-700 cursor-pointer disabled:cursor-default";
              return (
                <tr key={r.id} className={`border-t border-slate-200/80 dark:border-slate-700/70 ${i % 2 ? "bg-slate-50/70 dark:bg-slate-800/40" : "bg-white dark:bg-slate-900"}`}>
                  <td className={td}>{r.section || "—"}</td>
                  <td className={td}>{r.unit || "—"}</td>
                  <td className={`${td} font-semibold`}>{r.name}</td>
                  <td className={td}>
                    <div role="radiogroup" aria-label={`موقف ${r.name} خلال الإجازة`} className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-medium">
                        <input type="radio" name={`hs-${r.id}`} className={radio} checked={!working} disabled={readOnly} onChange={() => set(r.id, false)} />
                        إجازة / راحة
                      </label>
                      <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-medium">
                        <input type="radio" name={`hs-${r.id}`} className={radio} checked={working} disabled={readOnly} onChange={() => set(r.id, true)} />
                        عمل يوم إجازة
                      </label>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" dir="ltr" aria-label="التنقل بين الصفحات">
          <button type="button" className={navBtn} onClick={() => setPage(1)} disabled={cur === 1} aria-label="الصفحة الأولى"><ChevronsLeft className="h-3.5 w-3.5" /></button>
          <button type="button" className={navBtn} onClick={() => setPage(cur - 1)} disabled={cur === 1} aria-label="الصفحة السابقة"><ChevronLeft className="h-3.5 w-3.5" /></button>
          {window_.map((p) => (
            <button key={p} type="button" onClick={() => setPage(p)} aria-current={p === cur ? "page" : undefined}
              className={`h-7 min-w-7 rounded-lg px-2 text-[11.5px] font-bold tabular-nums ${p === cur ? "bg-primary-700 text-white" : "text-slate-700 hover:bg-primary-50 dark:text-slate-200 dark:hover:bg-slate-800"}`}>{p}</button>
          ))}
          <button type="button" className={navBtn} onClick={() => setPage(cur + 1)} disabled={cur === pages} aria-label="الصفحة التالية"><ChevronRight className="h-3.5 w-3.5" /></button>
          <button type="button" className={navBtn} onClick={() => setPage(pages)} disabled={cur === pages} aria-label="الصفحة الأخيرة"><ChevronsRight className="h-3.5 w-3.5" /></button>
        </div>
        <span className="text-[11px] text-slate-600 tabular-nums dark:text-slate-300">عرض {from} - {to} من {filtered.length} موظف</span>
      </div>
    </div>
  );
}

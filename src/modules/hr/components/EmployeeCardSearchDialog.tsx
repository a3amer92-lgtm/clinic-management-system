import { useMemo, useState } from "react";
import { Search, IdCard } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { searchEmployeeCards } from "../services/employeeLinks";
import type { HrEmployee } from "../types";

interface Props {
  onClose: () => void;
  /** فتح كارت الموظف المختار (أو إنشاء كارته إن لم يكن له كارت). */
  onOpen: (emp: HrEmployee) => void;
}

const th = "px-3 py-2 text-start text-xs font-semibold text-slate-500 dark:text-slate-400";
const td = "px-3 py-2 text-sm text-slate-700 dark:text-slate-200";

/**
 * بحث شاشة كارت الموظف (زر «بحث» في الهيدر): بالاسم أو كود الموظف (ZK) أو كود الكارت.
 * يفتح الموظف المختار في نفس الشاشة؛ القراءة فقط ولا يكتب شيئاً بنفسه.
 */
export default function EmployeeCardSearchDialog({ onClose, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const hits = useMemo(() => searchEmployeeCards(query), [query]);
  const selected = hits.find((h) => h.employee.id === picked)?.employee ?? null;

  return (
    <Modal open onClose={onClose} size="xl" title="بحث عن موظف" icon={<IdCard className="w-5 h-5" />}
      subtitle="بالاسم أو كود الموظف (ZK) أو كود الكارت"
      footer={<>
        <Button variant="outline" onClick={onClose}>إغلاق</Button>
        <Button disabled={!selected} onClick={() => selected && onOpen(selected)}>فتح الكارت</Button>
      </>}>
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">بحث بالاسم أو الكود</span>
          <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-slate-400" />
          <input autoFocus type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPicked(null); }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (selected) onOpen(selected); else if (hits.length === 1) onOpen(hits[0].employee);
            }}
            placeholder="ابحث بالاسم أو كود ZK أو كود الكارت"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 ps-9 pe-3 text-sm text-slate-700 focus:border-primary-300 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>

        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="max-h-[46vh] overflow-y-auto">
            <table className="w-full border-collapse" aria-label="نتائج البحث عن موظف">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className={th}>كود الكارت</th><th className={th}>كود ZK</th>
                  <th className={th}>اسم الموظف</th><th className={th}>حالة الكارت</th>
                </tr>
              </thead>
              <tbody>
                {hits.map((h) => (
                  <tr key={h.employee.id} aria-selected={picked === h.employee.id} onClick={() => setPicked(h.employee.id)} onDoubleClick={() => onOpen(h.employee)}
                    className={`cursor-pointer border-t border-slate-100 transition-colors dark:border-slate-800 ${picked === h.employee.id ? "bg-primary-50 dark:bg-primary-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                    <td className={`${td} tabular-nums`} dir="ltr">{h.cardCode || <span className="text-slate-400">—</span>}</td>
                    <td className={`${td} tabular-nums`} dir="ltr">{h.employee.zkCode}</td>
                    <td className={`${td} font-medium`}>{h.employee.name}</td>
                    <td className={td}>
                      {h.hasCard
                        ? <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">لديه كارت</span>
                        : <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">بدون كارت</span>}
                    </td>
                  </tr>
                ))}
                {hits.length === 0 && (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">
                    {query.trim() ? "لا يوجد موظف يطابق البحث." : "لا يوجد موظفون مسجلون."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}

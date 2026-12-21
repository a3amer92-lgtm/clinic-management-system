import { useMemo, useState } from "react";
import { Search, UserCheck, FolderOpen, IdCard } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { searchEmployeesForCard } from "../services/employeeLinks";
import type { HrEmployee } from "../types";

interface Props {
  onClose: () => void;
  /** إنشاء كارت للموظف المختار (لا كارت له). */
  onCreate: (emp: HrEmployee) => void;
  /** فتح كارت موظف لديه كارت بالفعل. */
  onOpenExisting: (emp: HrEmployee) => void;
}

const th = "px-3 py-2 text-start text-xs font-semibold text-slate-500 dark:text-slate-400";
const td = "px-3 py-2 text-sm text-slate-700 dark:text-slate-200";

/**
 * «إنشاء كارت لموظف موجود»: يعرض الموظفين المسجلين الذين بلا كارت فقط، مع بحث بالاسم أو الكود.
 * لو طابق البحث موظفاً لديه كارت يظهر في قسم مستقل بتنبيه وزر «فتح الكارت» (لا يمكن إنشاء كارت ثانٍ له).
 * القراءة فقط: لا يكتب شيئاً بنفسه.
 */
export default function EmployeeCardPickerDialog({ onClose, onCreate, onOpenExisting }: Props) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const { withoutCard, withCard } = useMemo(() => searchEmployeesForCard(query), [query]);
  const selected = withoutCard.find((e) => e.id === picked) ?? null;

  return (
    <Modal open onClose={onClose} size="xl" title="إنشاء كارت لموظف موجود" icon={<IdCard className="w-5 h-5" />}
      subtitle="الموظفون المسجلون في النظام وليس لديهم كارت وظيفي"
      footer={<>
        <Button variant="outline" onClick={onClose}>إلغاء</Button>
        <Button disabled={!selected} onClick={() => selected && onCreate(selected)} icon={<UserCheck className="w-4 h-4" />}>
          إنشاء كارت للموظف المحدد
        </Button>
      </>}>
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">بحث باسم الموظف أو كوده</span>
          <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-slate-400" />
          <input autoFocus type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPicked(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && selected) onCreate(selected); else if (e.key === "Enter" && withoutCard.length === 1) onCreate(withoutCard[0]); }}
            placeholder="ابحث باسم الموظف أو كوده"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 ps-9 pe-3 text-sm text-slate-700 focus:border-primary-300 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>

        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="max-h-[46vh] overflow-y-auto">
            <table className="w-full border-collapse" aria-label="الموظفون بلا كارت">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className={th}>كود الموظف</th><th className={th}>اسم الموظف</th>
                  <th className={th}>القسم / الوظيفة</th><th className={th}>حالة الكارت</th>
                </tr>
              </thead>
              <tbody>
                {withoutCard.map((e) => (
                  <tr key={e.id} aria-selected={picked === e.id} onClick={() => setPicked(e.id)} onDoubleClick={() => onCreate(e)}
                    className={`cursor-pointer border-t border-slate-100 transition-colors dark:border-slate-800 ${picked === e.id ? "bg-primary-50 dark:bg-primary-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                    <td className={`${td} tabular-nums`} dir="ltr">{e.zkCode}</td>
                    <td className={`${td} font-medium`}>{e.name}</td>
                    <td className={td}>{e.classification?.trim() || <span className="text-slate-400">—</span>}</td>
                    <td className={td}>
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">بدون كارت</span>
                    </td>
                  </tr>
                ))}
                {withoutCard.length === 0 && (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">
                    {query.trim() ? "لا يوجد موظف بدون كارت يطابق البحث." : "كل الموظفين المسجلين لديهم كروت بالفعل."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {withCard.length > 0 && (
          <div role="alert" className="rounded-xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/30">
            <p className="mb-2 text-sm font-medium text-sky-900 dark:text-sky-200">
              {withCard.length === 1 ? "الموظف التالي لديه كارت بالفعل، ولا يمكن إنشاء كارت ثانٍ له:" : "الموظفون التالون لديهم كروت بالفعل، ولا يمكن إنشاء كارت ثانٍ لهم:"}
            </p>
            <ul className="flex flex-col gap-1.5">
              {withCard.map((e) => (
                <li key={e.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <span className="flex-1 truncate">{e.name} <span className="text-slate-400" dir="ltr">({e.zkCode})</span></span>
                  <Button size="sm" variant="outline" icon={<FolderOpen className="w-4 h-4" />} onClick={() => onOpenExisting(e)}>فتح الكارت</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

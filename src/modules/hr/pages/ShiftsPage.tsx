import { useEffect, useState } from "react";
import { Plus, Trash2, AlertTriangle } from "lucide-react";
import { Button } from "../../../shared/ui";
import type { HrShiftDay, HrShiftSystem } from "../types";
import { DAY_NAMES, listShifts, newShiftSystem, saveShifts } from "../services/shiftsStore";
import { listEmployees } from "../services/employeeDirectory";

const SHIFT_TYPES = ["الصباحية", "المسائية", "السهر"];

const th = "border border-slate-200 dark:border-slate-700 px-2 py-2 text-xs font-bold text-slate-700";
const td = "border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm";
const timeClass =
  "h-8 w-28 rounded-md border border-slate-300 bg-white px-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400";
const bareInput =
  "h-8 w-full bg-transparent px-2 text-sm rounded focus:outline-none focus:bg-white focus:ring-1 focus:ring-primary-300";

export default function ShiftsPage() {
  const [shifts, setShifts] = useState<HrShiftSystem[]>(listShifts);
  const [selectedId, setSelectedId] = useState<string | null>(shifts[0]?.id ?? null);
  const [msg, setMsg] = useState("");

  useEffect(() => { saveShifts(shifts); }, [shifts]);

  const employees = listEmployees();
  const countOf = (id: string) => employees.filter((e) => e.shiftAssignments?.some((a) => a.shiftId === id) || e.shiftId === id).length;
  const selected = shifts.find((s) => s.id === selectedId) ?? null;

  function patchShift(id: string, patch: Partial<HrShiftSystem>) {
    setShifts((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  function patchDay(day: number, patch: Partial<HrShiftDay>) {
    if (!selected) return;
    setShifts((l) => l.map((s) => (s.id === selected.id
      ? { ...s, days: s.days.map((d) => (d.day === day ? { ...d, ...patch } : d)) } : s)));
  }
  /** حذف يوم من أيام النظام (يوم إجازة). */
  function removeDay(day: number) {
    if (!selected) return;
    setShifts((l) => l.map((s) => (s.id === selected.id ? { ...s, days: s.days.filter((d) => d.day !== day) } : s)));
  }
  /** إعادة يوم محذوف بنفس مواعيد أول يوم موجود (أو الافتراضي). */
  function addDay(day: number) {
    if (!selected) return;
    const tpl = selected.days[0];
    const nd: HrShiftDay = tpl
      ? { ...tpl, day }
      : { day, shiftName: "الصباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 };
    setShifts((l) => l.map((s) => (s.id === selected.id
      ? { ...s, days: [...s.days, nd].sort((a, b) => a.day - b.day) } : s)));
  }
  function addShift() {
    const s = newShiftSystem("جديد");
    setShifts((l) => [...l, s]);
    setSelectedId(s.id);
    setMsg("");
  }
  function removeShift(id: string) {
    const n = countOf(id);
    if (n > 0) { setMsg(`لا يمكن حذف هذا النظام: مسند لـ ${n} موظف. غيّر نظام الموظفين أولاً.`); return; }
    setShifts((l) => l.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId(null);
    setMsg("");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-page-title text-slate-800">مواعيد الشيفتات</h1>
          <p className="text-sm text-slate-500 mt-0.5">أنظمة الحضور وأيام عمل كل نظام بمواعيدها</p>
        </div>
        <div className="ms-auto">
          <Button icon={<Plus className="w-4 h-4" />} onClick={addShift}>إضافة نظام حضور</Button>
        </div>
      </div>

      {msg && (
        <p role="alert" className="flex items-center gap-2 text-sm text-rose-700">
          <AlertTriangle className="w-4 h-4" />{msg}
        </p>
      )}

      {/* في RTL: العنصر الأول (أنظمة الحضور) يظهر يميناً، والأيام يساراً */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 items-start">
        {/* أنظمة الحضور */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-260px)]">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-primary-50 dark:bg-slate-800">
                <th className={`${th} w-16`}>معتمد</th>
                <th className={th}>نظام الحضور</th>
                <th className={`${th} w-24`}>ضبط أوتو لاتجاه الحركة</th>
                <th className={`${th} w-14`}>عدد</th>
                <th className={`${th} w-10`} />
              </tr>
            </thead>
            <tbody>
              {shifts.length === 0 && (
                <tr><td colSpan={5} className="text-center text-sm text-slate-400 py-10 border border-slate-200 dark:border-slate-700">
                  لا توجد أنظمة حضور. اضغط «إضافة نظام حضور».
                </td></tr>
              )}
              {shifts.map((s) => (
                <tr key={s.id} onClick={() => setSelectedId(s.id)}
                  className={`cursor-pointer ${s.id === selectedId ? "bg-primary-50 dark:bg-primary-950/30" : "hover:bg-slate-50"}`}>
                  <td className={`${td} text-center`}>
                    <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={s.approved}
                      onClick={(e) => e.stopPropagation()} onChange={(e) => patchShift(s.id, { approved: e.target.checked })}
                      aria-label="معتمد" />
                  </td>
                  <td className={`${td} !p-1`}>
                    <input className={bareInput} value={s.name} onChange={(e) => patchShift(s.id, { name: e.target.value })}
                      onClick={(e) => e.stopPropagation()} aria-label="اسم النظام" />
                  </td>
                  <td className={`${td} text-center`}>
                    <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={s.autoDirection}
                      onClick={(e) => e.stopPropagation()} onChange={(e) => patchShift(s.id, { autoDirection: e.target.checked })}
                      aria-label="ضبط أوتو لاتجاه الحركة" />
                  </td>
                  <td className={`${td} text-center tabular-nums`}>{countOf(s.id)}</td>
                  <td className={`${td} text-center`}>
                    <button onClick={(e) => { e.stopPropagation(); removeShift(s.id); }} aria-label="حذف النظام" title="حذف"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-rose-600 hover:bg-rose-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* أيام النظام المحدد */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="bg-primary-50 dark:bg-slate-800">
                <th className={`${th} w-20`}>اليوم</th>
                <th className={th}>الوردية</th>
                <th className={`${th} w-28`}>حضور</th>
                <th className={`${th} w-28`}>انصراف</th>
                <th className={`${th} w-40`}>انصراف نفس اليوم / اليوم التالي</th>
                <th className={`${th} w-32`}>الوقت الإضافي تلقائياً / معامل حساب</th>
                <th className={`${th} w-10`} />
              </tr>
            </thead>
            <tbody>
              {!selected && (
                <tr><td colSpan={7} className="text-center text-sm text-slate-400 py-10 border border-slate-200 dark:border-slate-700">
                  اختر نظام حضور من القائمة لعرض أيامه.
                </td></tr>
              )}
              {selected && selected.days.length === 0 && (
                <tr><td colSpan={7} className="text-center text-sm text-slate-400 py-8 border border-slate-200 dark:border-slate-700">
                  لا توجد أيام عمل في هذا النظام. أضف يوماً من الأسفل.
                </td></tr>
              )}
              {selected?.days.map((d) => (
                <tr key={d.day}>
                  <td className={`${td} font-medium`}>{DAY_NAMES[d.day]}</td>
                  <td className={`${td} !p-1`}>
                    <select className={`${bareInput} cursor-pointer`} value={d.shiftName}
                      onChange={(e) => patchDay(d.day, { shiftName: e.target.value })} aria-label="الوردية">
                      {(SHIFT_TYPES.includes(d.shiftName) ? SHIFT_TYPES : [d.shiftName, ...SHIFT_TYPES]).map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </td>
                  <td className={`${td} text-center`}>
                    <input type="time" className={timeClass} dir="ltr" value={d.checkIn} onChange={(e) => patchDay(d.day, { checkIn: e.target.value })} />
                  </td>
                  <td className={`${td} text-center`}>
                    <input type="time" className={timeClass} dir="ltr" value={d.checkOut} onChange={(e) => patchDay(d.day, { checkOut: e.target.value })} />
                  </td>
                  <td className={td}>
                    <div className="flex items-center justify-center gap-3 text-xs">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" name={`next-${selected.id}-${d.day}`} className="accent-primary-700" checked={!d.checkOutNextDay}
                          onChange={() => patchDay(d.day, { checkOutNextDay: false })} />نفس اليوم
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" name={`next-${selected.id}-${d.day}`} className="accent-primary-700" checked={d.checkOutNextDay}
                          onChange={() => patchDay(d.day, { checkOutNextDay: true })} />اليوم التالي
                      </label>
                    </div>
                  </td>
                  <td className={td}>
                    <div className="flex items-center justify-center gap-2">
                      <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={d.autoOvertime}
                        onChange={(e) => patchDay(d.day, { autoOvertime: e.target.checked })} aria-label="الوقت الإضافي تلقائياً" />
                      <input type="number" step="0.25" min="0" dir="ltr" disabled={!d.autoOvertime}
                        className="h-8 w-16 rounded-md border border-slate-300 bg-white px-1.5 text-sm text-center disabled:opacity-50"
                        value={d.overtimeFactor}
                        onChange={(e) => patchDay(d.day, { overtimeFactor: Math.max(0, Number(e.target.value) || 0) })}
                        aria-label="معامل الحساب" />
                    </div>
                  </td>
                  <td className={`${td} text-center`}>
                    <button onClick={() => removeDay(d.day)} aria-label={`حذف يوم ${DAY_NAMES[d.day]}`} title="حذف اليوم (إجازة)"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-rose-600 hover:bg-rose-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected && selected.days.length < DAY_NAMES.length && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-600">
              <span>أيام الإجازة — إضافة يوم عمل:</span>
              {DAY_NAMES.map((name, day) => (selected.days.some((d) => d.day === day) ? null : (
                <button key={day} onClick={() => addDay(day)}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-primary-50 hover:border-primary-400">
                  <Plus className="w-3 h-3" />{name}
                </button>
              )))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

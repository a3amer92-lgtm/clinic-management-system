import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import type { HrEmployee, HrShiftSystem } from "../types";
import { DAY_NAMES } from "../services/shiftsStore";
import { endsNextDay } from "../services/shiftTime";
import { assignmentsLabel } from "../services/employeeSchedule";
import { setEmployeesShiftAssignments } from "../services/employeeDirectory";
import { assignmentsOf, planBulkApply, sortDaysForDisplay, type ApplySpec } from "../services/shiftDistribution";
import { shiftTone } from "./shiftColors";

export interface ApplyResult { applied: number; unchanged: number; skipped: number }

interface Props {
  /** الموظفون المحددون فقط. */
  employees: HrEmployee[];
  shifts: HrShiftSystem[];
  onClose: () => void;
  onApplied: (r: ApplyResult) => void;
}

const selectClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";

/** تطبيق شيفت وأيام عمل على الموظفين المحددين فقط، مع معاينة وتحقق من التعارض قبل الحفظ. */
export default function BulkShiftModal({ employees, shifts, onClose, onApplied }: Props) {
  const approved = shifts.filter((s) => s.approved);
  const [shiftId, setShiftId] = useState(approved[0]?.id ?? "");
  const [days, setDays] = useState<number[]>(() => approved[0]?.days.map((d) => d.day) ?? []);
  const [mode, setMode] = useState<ApplySpec["mode"]>("replace");
  const [error, setError] = useState("");

  const sys = shifts.find((s) => s.id === shiftId);
  const tone = sys ? shiftTone(sys, shifts.findIndex((s) => s.id === sys.id)) : null;
  const plan = useMemo(() => planBulkApply(employees, shifts, { shiftId, days, mode }), [employees, shifts, shiftId, days, mode]);
  const writable = plan.filter((p) => p.ok && !p.unchanged);
  const unchanged = plan.filter((p) => p.ok && p.unchanged).length;
  const conflicts = plan.filter((p) => !p.ok).length;

  function pickShift(id: string) {
    setShiftId(id);
    setDays(shifts.find((s) => s.id === id)?.days.map((d) => d.day) ?? []);
    setError("");
  }
  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  function confirm() {
    if (writable.length === 0) return;
    const r = setEmployeesShiftAssignments(writable.map((p) => ({ id: p.employee.id, shiftAssignments: p.next! })));
    if (!r.ok) { setError(r.error); return; }
    onApplied({ applied: writable.length, unchanged, skipped: conflicts });
  }

  return (
    <Modal open onClose={onClose} title="تطبيق شيفت على الموظفين المحددين" subtitle={`${employees.length} موظف محدد`} size="xl"
      footer={
        <div className="flex gap-2">
          <Button onClick={confirm} disabled={writable.length === 0}>
            {writable.length > 0 ? `تأكيد التطبيق على ${writable.length} موظف` : "تأكيد التطبيق"}
          </Button>
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        {approved.length === 0 ? (
          <p className="text-sm text-slate-500">لا توجد أنظمة شيفتات معتمدة. أضف نظاماً من «أنظمة ومواعيد الشيفتات».</p>
        ) : (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">الشيفت</label>
              <select className={selectClass} value={shiftId} onChange={(e) => pickShift(e.target.value)} aria-label="الشيفت">
                {approved.map((s) => <option key={s.id} value={s.id}>{s.name.trim()}</option>)}
              </select>
            </div>

            {sys && tone && (
              <div>
                <p className="text-xs font-medium text-slate-600 mb-1.5">أيام العمل (مواعيد الحضور والانصراف من نظام الشيفت)</p>
                <div className="flex flex-wrap gap-1.5">
                  {sortDaysForDisplay(sys.days).map((d) => {
                    const on = days.includes(d.day);
                    return (
                      <button key={d.day} type="button" aria-pressed={on} onClick={() => toggleDay(d.day)}
                        className={`rounded-lg border px-2.5 py-1 text-xs leading-tight whitespace-nowrap transition-colors ${on
                          ? tone.on : "bg-white border-slate-200 text-slate-600 hover:border-slate-400"}`}>
                        <span className="block font-medium">{DAY_NAMES[d.day]}</span>
                        <span className="block tabular-nums opacity-80" dir="ltr">{d.checkIn}–{d.checkOut}{endsNextDay(d.checkIn, d.checkOut) ? " (+1)" : ""}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  أوقات الحضور والانصراف معرَّفة داخل نظام الشيفت نفسه وتنطبق على كل من يعمل عليه، لذلك تُعرض هنا للاطلاع فقط ولا تُعدَّل من هذه النافذة.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input type="radio" name="bulk-mode" className="accent-primary-700" checked={mode === "replace"} onChange={() => setMode("replace")} />
                استبدال أيام هذا الشيفت
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <input type="radio" name="bulk-mode" className="accent-primary-700" checked={mode === "merge"} onChange={() => setMode("merge")} />
                إضافة الأيام إلى أيامهم الحالية
              </label>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-600 mb-1.5">
                معاينة: سيُطبَّق على {writable.length}
                {unchanged > 0 && ` — بدون تغيير ${unchanged}`}
                {conflicts > 0 && ` — متعارض (لن يُطبَّق) ${conflicts}`}
              </p>
              <div className="border border-slate-200 rounded-xl overflow-auto max-h-64">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-primary-50 text-slate-700 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5 text-start font-bold">الموظف</th>
                      <th className="px-2 py-1.5 text-start font-bold w-20">الكود</th>
                      <th className="px-2 py-1.5 text-start font-bold">الجدول الحالي</th>
                      <th className="px-2 py-1.5 text-start font-bold">النتيجة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.map((p) => (
                      <tr key={p.employee.id} className="border-t border-slate-100 align-top">
                        <td className="px-2 py-1.5 font-medium text-slate-800">{p.employee.name}</td>
                        <td className="px-2 py-1.5 tabular-nums" dir="ltr">{p.employee.zkCode}</td>
                        <td className="px-2 py-1.5 text-slate-600">{assignmentsLabel(assignmentsOf(p.employee, shifts), shifts)}</td>
                        <td className="px-2 py-1.5">
                          {!p.ok
                            ? <span className="text-rose-700">{p.error}</span>
                            : p.unchanged
                              ? <span className="text-slate-500">بدون تغيير</span>
                              : <span className="text-emerald-700 font-medium">سيُطبَّق</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {conflicts > 0 && (
              <p role="alert" className="flex items-start gap-2 text-xs text-amber-700">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                الموظفون المتعارضون لن يُغيَّر جدولهم، وسيُطبَّق التعديل على الباقين فقط.
              </p>
            )}
          </>
        )}
        {error && <p role="alert" className="flex items-start gap-2 text-sm text-rose-700"><AlertTriangle className="w-4 h-4 shrink-0 mt-px" />{error}</p>}
      </div>
    </Modal>
  );
}

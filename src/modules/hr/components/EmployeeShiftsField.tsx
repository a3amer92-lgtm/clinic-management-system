import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, AlertTriangle } from "lucide-react";
import type { HrShiftAssignment, HrShiftSystem } from "../types";
import { DAY_NAMES } from "../services/shiftsStore";
import { shiftColor } from "./shiftColors";
import { dayNames, summarizeAssignment, validateAssignments } from "../services/employeeSchedule";

const selectClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const iconBtn = "w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-slate-100";

interface Draft { shiftId: string; days: number[]; isNew: boolean }

interface Props {
  value: HrShiftAssignment[];
  onChange: (next: HrShiftAssignment[]) => void;
  /** كل أنظمة الحضور (المعتمدة فقط تظهر للإضافة). */
  shifts: HrShiftSystem[];
}

/** اختيار عدة شيفتات للموظف مع تحديد أيام عمله في كل شيفت. */
export default function EmployeeShiftsField({ value, onChange, shifts }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const byId = useMemo(() => new Map(shifts.map((s) => [s.id, s])), [shifts]);
  const available = shifts.filter((s) => s.approved && !value.some((a) => a.shiftId === s.id));
  const draftSystem = draft ? byId.get(draft.shiftId) : undefined;

  const allDays = (id: string) => (byId.get(id)?.days ?? []).map((d) => d.day);

  function startAdd() {
    const first = available[0];
    if (!first) return;
    setDraft({ shiftId: first.id, days: allDays(first.id), isNew: true });
    setError("");
  }
  function startEdit(a: HrShiftAssignment) {
    setDraft({ shiftId: a.shiftId, days: [...a.days], isNew: false });
    setError("");
  }
  function toggleDay(day: number) {
    setDraft((d) => d && ({ ...d, days: d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day].sort((p, q) => p - q) }));
  }
  function confirm() {
    if (!draft) return;
    const item: HrShiftAssignment = { shiftId: draft.shiftId, days: draft.days };
    const next = draft.isNew ? [...value, item] : value.map((a) => (a.shiftId === draft.shiftId ? item : a));
    const err = validateAssignments(next, shifts);
    if (err) { setError(err); return; }
    onChange(next);
    setDraft(null);
    setError("");
  }
  function remove(id: string) {
    onChange(value.filter((a) => a.shiftId !== id));
    if (draft?.shiftId === id) setDraft(null);
  }

  return (
    <div className="flex flex-col gap-2">
      {value.length === 0 && !draft && (
        <p className="text-xs text-slate-400 border border-dashed border-slate-300 rounded-xl px-3 py-3 text-center">
          لا توجد شيفتات مسندة لهذا الموظف.
        </p>
      )}

      {value.map((a) => {
        const sys = byId.get(a.shiftId);
        const lines = summarizeAssignment(a, sys);
        const c = shiftColor(shifts.findIndex((s) => s.id === a.shiftId));
        return (
          <div key={a.shiftId} className={`rounded-xl border px-3 py-2.5 ${c.card}`}>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${c.dot}`} aria-hidden="true" />
              <span className={`text-sm font-bold ${c.text}`}>{sys?.name ?? "شيفت محذوف"}</span>
              <div className="ms-auto flex items-center gap-0.5">
                <button type="button" onClick={() => startEdit(a)} aria-label={`تعديل ${sys?.name ?? ""}`} title="تعديل"
                  className={`${iconBtn} text-slate-600 hover:text-primary-700`}><Pencil className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => remove(a.shiftId)} aria-label={`حذف ${sys?.name ?? ""}`} title="حذف"
                  className={`${iconBtn} text-rose-600 hover:bg-rose-50`}><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            {lines.map((l, i) => (
              <div key={i} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                <span className="font-medium text-slate-700">{dayNames(l.days)}</span>
                <span className="tabular-nums" dir="ltr">{l.checkIn} → {l.checkOut}</span>
                {l.nextDay && <span className="text-amber-700">(اليوم التالي)</span>}
              </div>
            ))}
            {lines.length === 0 && <p className="mt-1 text-xs text-rose-700">لا توجد أيام صالحة لهذا الشيفت — عدّل الأيام.</p>}
          </div>
        );
      })}

      {draft && draftSystem && (
        <div className="rounded-xl border border-primary-300 bg-white px-3 py-3 flex flex-col gap-2.5">
          {draft.isNew ? (
            <select className={selectClass} value={draft.shiftId} aria-label="الشيفت"
              onChange={(e) => setDraft({ shiftId: e.target.value, days: allDays(e.target.value), isNew: true })}>
              {available.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          ) : (
            <p className="text-sm font-bold text-slate-800">{draftSystem.name}</p>
          )}
          <div>
            <p className="text-xs text-slate-500 mb-1.5">أيام العمل على هذا الشيفت</p>
            <div className="flex flex-wrap gap-1.5">
              {draftSystem.days.map((d) => {
                const on = draft.days.includes(d.day);
                return (
                  <button key={d.day} type="button" aria-pressed={on} onClick={() => toggleDay(d.day)}
                    className={`rounded-lg border px-2.5 py-1 text-xs leading-tight transition-colors ${on
                      ? "bg-primary-700 border-primary-700 text-white" : "bg-white border-slate-300 text-slate-700 hover:border-primary-400"}`}>
                    <span className="block font-medium">{DAY_NAMES[d.day]}</span>
                    <span className="block tabular-nums opacity-80" dir="ltr">{d.checkIn}–{d.checkOut}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-xs text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />{error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={confirm}
              className="bg-primary-700 hover:bg-primary-800 text-white text-xs font-medium px-3 py-1.5 rounded-lg">
              {draft.isNew ? "إضافة" : "تحديث"}
            </button>
            <button type="button" onClick={() => { setDraft(null); setError(""); }}
              className="bg-white border border-slate-300 text-slate-700 text-xs px-3 py-1.5 rounded-lg">إلغاء</button>
          </div>
        </div>
      )}

      {!draft && (
        available.length > 0 ? (
          <button type="button" onClick={startAdd}
            className="self-start inline-flex items-center gap-1.5 text-xs font-medium text-primary-700 hover:text-primary-800 border border-primary-200 hover:bg-primary-50 rounded-lg px-3 py-1.5">
            <Plus className="w-3.5 h-3.5" />إضافة شيفت
          </button>
        ) : (
          shifts.length > 0 && value.length > 0 && <p className="text-xs text-slate-400">تم إسناد كل الشيفتات المعتمدة المتاحة.</p>
        )
      )}
    </div>
  );
}

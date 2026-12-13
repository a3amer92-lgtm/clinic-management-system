import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Pencil, Trash2, Search, UserPlus, AlertTriangle } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import type { HrEmployee, HrShiftAssignment } from "../types";
import EmployeeShiftsField from "../components/EmployeeShiftsField";
import { shiftColor } from "../components/shiftColors";
import { DAY_NAMES } from "../services/shiftsStore";
import { employeeSchedule } from "../services/employeeSchedule";
import { deleteEmployee, listClassifications, listEmployees, updateEmployee } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const cell = "border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm";

export default function EmployeesListPage() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<HrEmployee[]>(listEmployees);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<HrEmployee | null>(null);
  const [form, setForm] = useState({ name: "", zkCode: "", shiftAssignments: [] as HrShiftAssignment[], classification: "", isDoctor: false });
  const [error, setError] = useState("");
  const [rowMsg, setRowMsg] = useState("");
  const [deleting, setDeleting] = useState<HrEmployee | null>(null);

  const shifts = listShifts();
  const classifications = listClassifications();
  const assignmentsOf = (e: HrEmployee): HrShiftAssignment[] =>
    // موظف لم يُرحَّل بعد (shiftId فقط) يظهر بنظامه الحالي.
    e.shiftAssignments ?? (e.shiftId ? [{ shiftId: e.shiftId, days: employeeSchedule(e, shifts).map((d) => d.day) }] : []);

  /** أعمدة الشيفتات: كل نظام حضور معتمد (أو مسند لأي موظف) عمود مستقل. */
  const columns = shifts.filter((x) => x.approved || employees.some((e) => assignmentsOf(e).some((a) => a.shiftId === x.id)));

  /** إضافة/إزالة يوم لشيفت الموظف مباشرة من عمود الشيفت (يُتحقق من التعارض عند الحفظ). */
  function toggleDay(emp: HrEmployee, shiftId: string, day: number) {
    const cur = assignmentsOf(emp);
    const existing = cur.find((a) => a.shiftId === shiftId);
    let next: HrShiftAssignment[];
    if (!existing) next = [...cur, { shiftId, days: [day] }];
    else {
      const days = existing.days.includes(day) ? existing.days.filter((d) => d !== day) : [...existing.days, day].sort((p, q) => p - q);
      next = days.length ? cur.map((a) => (a.shiftId === shiftId ? { ...a, days } : a)) : cur.filter((a) => a.shiftId !== shiftId);
    }
    const r = updateEmployee(emp.id, { shiftAssignments: next });
    if (!r.ok) { setRowMsg(r.error); return; }
    setRowMsg("");
    setEmployees(listEmployees());
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => !q || e.name.toLowerCase().includes(q) || e.zkCode.includes(q));
  }, [employees, search]);

  function openEdit(e: HrEmployee) {
    setEditing(e);
    setForm({ name: e.name, zkCode: e.zkCode, shiftAssignments: (e.shiftAssignments ?? []).map((a) => ({ ...a, days: [...a.days] })), classification: e.classification ?? "", isDoctor: !!e.isDoctor });
    setError("");
  }
  function saveEdit() {
    if (!editing) return;
    const r = updateEmployee(editing.id, form);
    if (!r.ok) { setError(r.error); return; }
    setEmployees(listEmployees());
    setEditing(null);
  }
  function confirmDelete() {
    if (!deleting) return;
    deleteEmployee(deleting.id);
    setEmployees(listEmployees());
    setDeleting(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-page-title text-slate-800">قائمة الموظفين</h1>
          <p className="text-sm text-slate-500 mt-0.5">الموظفون المسجلون وكودهم في جهاز البصمة</p>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5 pointer-events-none" />
            <input className={`${inputClass} !py-2 pr-8`} placeholder="بحث بالاسم أو الكود" value={search}
              onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button icon={<UserPlus className="w-4 h-4" />} onClick={() => navigate("/settings/hr/add-employee")}>إضافة موظف</Button>
        </div>
      </div>

      {rowMsg && (
        <p role="alert" className="flex items-center gap-2 text-sm text-rose-700"><AlertTriangle className="w-4 h-4 shrink-0" />{rowMsg}</p>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-auto">
        <table className="w-full min-w-[820px] border-collapse">
          <thead>
            <tr className="bg-primary-50 dark:bg-slate-800 text-slate-700 text-sm font-bold">
              <th className={`${cell} w-40`}>الاسم</th>
              <th className={`${cell} w-20`}>كود ZK</th>
              {columns.map((sys) => {
                const c = shiftColor(shifts.findIndex((x) => x.id === sys.id));
                const t = sys.days[0];
                const uniform = t && sys.days.every((d) => d.checkIn === t.checkIn && d.checkOut === t.checkOut);
                return (
                  <th key={sys.id} className={`${cell} ${c.card} ${c.text} min-w-[190px]`}>
                    <div className="flex items-center justify-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${c.dot}`} aria-hidden="true" />{sys.name}
                    </div>
                    {uniform && <div className="text-[11px] font-normal tabular-nums mt-0.5" dir="ltr">{t.checkIn} → {t.checkOut}{t.checkOutNextDay ? " (+1)" : ""}</div>}
                  </th>
                );
              })}
              <th className={`${cell} w-32`}>التصنيف</th>
              <th className={`${cell} w-24`}>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={4 + columns.length} className="text-center text-sm text-slate-400 py-12 border border-slate-200 dark:border-slate-700">
                {employees.length === 0 ? "لا يوجد موظفون مسجلون بعد." : "لا توجد نتائج مطابقة."}
              </td></tr>
            )}
            {visible.map((e) => (
              <tr key={e.id}>
                <td className={cell}>{e.name}</td>
                <td className={`${cell} tabular-nums text-center`} dir="ltr">{e.zkCode}</td>
                {columns.map((sys) => {
                  const c = shiftColor(shifts.findIndex((x) => x.id === sys.id));
                  const mine = assignmentsOf(e).find((a) => a.shiftId === sys.id)?.days ?? [];
                  return (
                    <td key={sys.id} className={cell}>
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {sys.days.map((d) => {
                          const on = mine.includes(d.day);
                          return (
                            <button key={d.day} type="button" aria-pressed={on} onClick={() => toggleDay(e, sys.id, d.day)}
                              title={`${DAY_NAMES[d.day]} ${d.checkIn} → ${d.checkOut}${on ? " — اضغط للإزالة" : " — اضغط للإضافة"}`}
                              className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${on
                                ? `${c.dot} border-transparent text-white` : "bg-white border-slate-200 text-slate-400 hover:border-slate-400 hover:text-slate-600"}`}>
                              {DAY_NAMES[d.day]}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
                <td className={cell}>{e.classification || "—"}{e.isDoctor ? " (طبيب)" : ""}</td>
                <td className={cell}>
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEdit(e)} aria-label="تعديل" title="تعديل"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-primary-700">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => setDeleting(e)} aria-label="حذف" title="حذف"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">الإجمالي: {employees.length}</p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="تعديل موظف" size="md"
        footer={
          <div className="flex gap-2">
            <Button onClick={saveEdit}>حفظ</Button>
            <Button variant="outline" onClick={() => setEditing(null)}>إلغاء</Button>
          </div>
        }>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className={labelClass}>اسم الموظف</label>
            <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>كود الموظف في جهاز البصمة (ZK)</label>
            <input className={inputClass} dir="ltr" value={form.zkCode} onChange={(e) => setForm({ ...form, zkCode: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>نظام الحضور (الشيفت)</label>
            <EmployeeShiftsField value={form.shiftAssignments} shifts={shifts}
              onChange={(next) => setForm({ ...form, shiftAssignments: next })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>التصنيف</label>
            <input className={inputClass} list="employee-classifications-edit" value={form.classification}
              onChange={(e) => setForm({ ...form, classification: e.target.value })} placeholder="مثال: موظف اتصالات" />
            <datalist id="employee-classifications-edit">
              {classifications.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>
          <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={form.isDoctor}
              onChange={(e) => setForm({ ...form, isDoctor: e.target.checked })} />
            طبيب
          </label>
          {error && <p role="alert" className="col-span-2 text-sm text-rose-700 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{error}</p>}
        </div>
      </Modal>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="حذف موظف" size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="danger" onClick={confirmDelete}>حذف</Button>
            <Button variant="outline" onClick={() => setDeleting(null)}>إلغاء</Button>
          </div>
        }>
        <p className="text-sm text-slate-600 leading-relaxed">
          سيتم حذف «{deleting?.name}». بصماته المسحوبة ستظهر بعدها «الموظف غير مسجل» حتى يُسجَّل من جديد.
        </p>
      </Modal>
    </div>
  );
}

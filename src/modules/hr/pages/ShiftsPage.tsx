import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Pencil, Trash2, AlertTriangle, CalendarCheck, CalendarArrowDown } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import type { HrShiftDay, HrShiftSystem } from "../types";
import { DAY_NAMES, listShifts, newShiftSystem, saveShifts } from "../services/shiftsStore";
import { listEmployees } from "../services/employeeDirectory";
import { endsNextDay, normalizeShiftDay, shiftTimeError } from "../services/shiftTime";
import { shiftTone } from "../components/shiftColors";
import TimeInput from "../components/TimeInput";
import RowContextMenu, { type ContextMenuItem } from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";

const SHIFT_TYPES = ["الصباحية", "المسائية", "السهر"];

// جداول خفيفة: فواصل أفقية رفيعة بدل الحدود الثقيلة، وارتفاع موحَّد لكل الحقول (h-7).
const th = "px-1.5 py-1.5 text-[11px] font-semibold leading-tight text-slate-500 bg-slate-50 border-b border-slate-200 text-center";
const td = "px-1.5 py-0.5 text-[13px] border-b border-slate-100 align-middle";
const fieldBase =
  "h-7 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] text-slate-800 hover:border-slate-200 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100";

type Confirm = { kind: "shift"; id: string } | { kind: "day"; day: number } | null;

/** أيقونة حالة يوم الانتهاء: للعرض فقط (تُحسب من الأوقات ولا تُغيَّر يدوياً). */
function EndDayIcon({ checkIn, checkOut }: { checkIn: string; checkOut: string }) {
  const err = shiftTimeError(checkIn, checkOut);
  if (err) {
    return <span role="img" aria-label={err} title={err} className="inline-flex shrink-0 text-rose-600"><AlertTriangle className="w-4 h-4" /></span>;
  }
  if (!checkIn || !checkOut) return <span className="inline-block w-4 shrink-0" aria-hidden="true" />;
  const next = endsNextDay(checkIn, checkOut);
  const label = next ? "ينتهي في اليوم التالي" : "ينتهي في نفس اليوم";
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 ${next ? "text-amber-600" : "text-emerald-600"}`}>
      {next ? <CalendarArrowDown className="w-4 h-4" /> : <CalendarCheck className="w-4 h-4" />}
    </span>
  );
}

export default function ShiftsPage() {
  const [shifts, setShifts] = useState<HrShiftSystem[]>(listShifts);
  const [selectedId, setSelectedId] = useState<string | null>(shifts[0]?.id ?? null);
  const [msg, setMsg] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  /** الشيفت الذي اسمه في وضع التعديل (يُفعَّل فقط من القائمة السياقية) + المسودة الحالية للاسم. */
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const sysMenu = useRowContextMenu<HrShiftSystem>();
  const dayMenu = useRowContextMenu<HrShiftDay>();

  useEffect(() => { saveShifts(shifts); }, [shifts]);

  const employees = listEmployees();
  const countOf = (id: string) => employees.filter((e) => e.shiftAssignments?.some((a) => a.shiftId === id) || e.shiftId === id).length;
  const dayCountOf = (id: string, day: number) =>
    employees.filter((e) => e.shiftAssignments?.some((a) => a.shiftId === id && a.days.includes(day)) || e.shiftId === id).length;
  const selected = shifts.find((s) => s.id === selectedId) ?? null;
  const selectedTone = selected ? shiftTone(selected, shifts.findIndex((s) => s.id === selected.id)) : null;

  function patchShift(id: string, patch: Partial<HrShiftSystem>) {
    setShifts((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  function patchDay(day: number, patch: Partial<HrShiftDay>) {
    if (!selected) return;
    setShifts((l) => l.map((s) => (s.id === selected.id
      ? { ...s, days: s.days.map((d) => (d.day === day ? normalizeShiftDay({ ...d, ...patch }) : d)) } : s)));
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
    const s = newShiftSystem("جديد", shifts); // لون تلقائي هادئ غير مستخدم
    setShifts((l) => [...l, s]);
    setSelectedId(s.id);
    setMsg("");
  }
  function removeShift(id: string) {
    setShifts((l) => l.filter((s) => s.id !== id));
    if (selectedId === id) setSelectedId(null);
    setMsg("");
  }
  /** الحذف من القائمة: نفس شرط المنع القديم (نظام مسند لموظفين)، ثم رسالة تأكيد قبل التنفيذ. */
  function requestDeleteShift(id: string) {
    const n = countOf(id);
    if (n > 0) { setMsg(`لا يمكن حذف هذا النظام: مسند لـ ${n} موظف. غيّر نظام الموظفين أولاً.`); return; }
    setMsg("");
    setConfirm({ kind: "shift", id });
  }
  // أزرار الهيدر الرئيسي: «إضافة» (Alt+N) و«حذف» للنظام المحدد.
  const hasSelected = selected !== null;
  const actRef = useRef({
    addShift,
    deleteSelected: () => { if (selected) requestDeleteShift(selected.id); },
  });
  useEffect(() => {
    actRef.current = {
      addShift,
      deleteSelected: () => { if (selected) requestDeleteShift(selected.id); },
    };
  });
  const onAdd = useCallback(() => actRef.current.addShift(), []);
  const onDelete = useCallback(() => actRef.current.deleteSelected(), []);
  useToolbarActions(
    [
      { id: "add", label: "إضافة", icon: Plus, variant: "primary", onClick: onAdd, shortcut: "Alt+N" },
      { id: "delete", label: "حذف", icon: Trash2, variant: "danger", onClick: onDelete, disabled: !hasSelected },
    ],
    [onAdd, onDelete, hasSelected],
  );
  useHeaderShortcuts({ add: onAdd }, !confirm);
  function runConfirm() {
    if (confirm?.kind === "shift") removeShift(confirm.id);
    else if (confirm?.kind === "day") removeDay(confirm.day);
    setConfirm(null);
  }

  function startRename(s: HrShiftSystem) {
    setSelectedId(s.id);
    setNameDraft(s.name);
    setRenamingId(s.id);
  }
  function commitRename() {
    if (!renamingId) return;
    const id = renamingId;
    setRenamingId(null);
    if (nameDraft.trim()) patchShift(id, { name: nameDraft }); // اسم فارغ يُهمل ويبقى الاسم القديم
  }
  function cancelRename() { setRenamingId(null); }

  /** «تعديل»: الحقول قابلة للتعديل في مكانها، فننقل التركيز إلى أول حقل في الصف. */
  function focusField(selector: string) {
    window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(selector);
      el?.focus();
      el?.select?.();
    });
  }

  const sysItems = (s: HrShiftSystem): ContextMenuItem[] => [
    { key: "edit", label: "تعديل اسم الشيفت", icon: <Pencil />, onSelect: () => { startRename(s); focusField(`[data-shift-name="${s.id}"]`); } },
    { key: "delete", label: "حذف الشيفت", icon: <Trash2 />, danger: true, onSelect: () => requestDeleteShift(s.id) },
  ];
  const dayItems = (d: HrShiftDay): ContextMenuItem[] => [
    { key: "edit", label: "تعديل", icon: <Pencil />, onSelect: () => focusField(`[data-day-in="${d.day}"]`) },
    { key: "delete", label: "حذف", icon: <Trash2 />, danger: true, onSelect: () => setConfirm({ kind: "day", day: d.day }) },
  ];

  const confirmShift = confirm?.kind === "shift" ? shifts.find((s) => s.id === confirm.id) : null;
  const affectedEmployees = confirm?.kind === "day" && selected ? dayCountOf(selected.id, confirm.day) : 0;

  return (
    <div className="flex flex-col gap-2.5">
      {msg && (
        <p role="alert" className="flex items-center gap-2 text-sm text-rose-700">
          <AlertTriangle className="w-4 h-4" />{msg}
        </p>
      )}

      {/* في RTL: العنصر الأول (أنظمة الحضور) يظهر يميناً، والأيام يساراً */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] gap-3 items-start">
        {/* أنظمة الحضور */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-200px)]">
          <table className="w-full table-fixed border-collapse">
            <colgroup><col className="w-14" /><col /><col className="w-24" /><col className="w-11" /></colgroup>
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={th}>معتمد</th>
                <th className={`${th} !text-start`}>نظام الحضور</th>
                <th className={th}>ضبط أوتو لاتجاه الحركة</th>
                <th className={th}>عدد</th>
              </tr>
            </thead>
            <tbody>
              {shifts.length === 0 && (
                <tr><td colSpan={4} className="text-center text-sm text-slate-400 py-8">
                  لا توجد أنظمة حضور. استخدم زر «إضافة» في الهيدر.
                </td></tr>
              )}
              {shifts.map((s, i) => {
                const tone = shiftTone(s, i);
                const isSel = s.id === selectedId;
                return (
                  <tr key={s.id} aria-selected={isSel} onClick={() => setSelectedId(s.id)} {...sysMenu.rowProps(s)}
                    className={`h-9 cursor-pointer transition-colors pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${isSel ? tone.rowSel : tone.row}`}>
                    <td className={`${td} text-center`}>
                      <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={s.approved}
                        onClick={(e) => e.stopPropagation()} onChange={(e) => patchShift(s.id, { approved: e.target.checked })}
                        aria-label="معتمد" />
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
                        {renamingId === s.id ? (
                          <input className={`${fieldBase} w-full min-w-0 ${isSel ? "font-semibold" : ""}`} value={nameDraft} data-shift-name={s.id}
                            onChange={(e) => setNameDraft(e.target.value)}
                            onBlur={commitRename}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { e.preventDefault(); commitRename(); }
                              else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelRename(); }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                            aria-label="اسم النظام" />
                        ) : (
                          // عرض فقط: الضغط العادي يحدد الصف، والتعديل بالضغط المزدوج على الاسم أو من القائمة السياقية.
                          <span className={`${fieldBase} flex items-center w-full min-w-0 truncate cursor-pointer hover:border-transparent ${isSel ? "font-semibold" : ""}`}
                            title="اضغط مرتين لتعديل الاسم"
                            onDoubleClick={(e) => { e.stopPropagation(); startRename(s); focusField(`[data-shift-name="${s.id}"]`); }}
                            data-shift-name-label={s.id}>{s.name}</span>
                        )}
                      </div>
                    </td>
                    <td className={`${td} text-center`}>
                      <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={s.autoDirection}
                        onClick={(e) => e.stopPropagation()} onChange={(e) => patchShift(s.id, { autoDirection: e.target.checked })}
                        aria-label="ضبط أوتو لاتجاه الحركة" />
                    </td>
                    <td className={`${td} text-center tabular-nums text-slate-600`}>{countOf(s.id)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* أيام النظام المحدد */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] table-fixed border-collapse">
              <colgroup><col /><col className="w-[6.5rem]" /><col className="w-[6.5rem]" /><col className="w-[8.25rem]" /><col className="w-28" /></colgroup>
              <thead>
                <tr>
                  <th className={`${th} !text-start border-e border-e-[#DCE3ED] !bg-[#F3F6FA]`}>اليوم</th>
                  <th className={`${th} !bg-[#F3F6FA]`}>الشيفت</th>
                  <th className={th}>حضور</th>
                  <th className={th}>انصراف</th>
                  <th className={th}>الوقت الإضافي تلقائياً / معامل حساب</th>
                </tr>
              </thead>
              <tbody>
                {!selected && (
                  <tr><td colSpan={5} className="text-center text-sm text-slate-400 py-8">
                    اختر نظام حضور من القائمة لعرض أيامه.
                  </td></tr>
                )}
                {selected && selected.days.length === 0 && (
                  <tr><td colSpan={5} className="text-center text-sm text-slate-400 py-6">
                    لا توجد أيام عمل في هذا النظام. أضف يوماً من الأسفل.
                  </td></tr>
                )}
                {selected && selectedTone && selected.days.map((d) => (
                  <tr key={d.day} {...dayMenu.rowProps(d)}
                    className={`h-9 transition-colors pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${selectedTone.row}`}>
                    <td className={`${td} font-medium text-slate-700 border-e border-e-[#DCE3ED]`}>{DAY_NAMES[d.day]}</td>
                    <td className={`${td} text-center`}>
                      <select className={`${fieldBase} w-full cursor-pointer`} value={d.shiftName}
                        onChange={(e) => patchDay(d.day, { shiftName: e.target.value })} aria-label="الشيفت">
                        {(SHIFT_TYPES.includes(d.shiftName) ? SHIFT_TYPES : [d.shiftName, ...SHIFT_TYPES]).map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </td>
                    <td className={`${td} text-center`}>
                      <TimeInput value={d.checkIn} onCommit={(v) => patchDay(d.day, { checkIn: v })}
                        data-day-in={d.day} aria-label={`حضور ${DAY_NAMES[d.day]}`}
                        invalid={!!shiftTimeError(d.checkIn, d.checkOut)} />
                    </td>
                    <td className={`${td} text-center`}>
                      <div className="flex items-center justify-center gap-1">
                        <TimeInput value={d.checkOut} onCommit={(v) => patchDay(d.day, { checkOut: v })}
                          aria-label={`انصراف ${DAY_NAMES[d.day]}`} invalid={!!shiftTimeError(d.checkIn, d.checkOut)} />
                        <EndDayIcon checkIn={d.checkIn} checkOut={d.checkOut} />
                      </div>
                    </td>
                    <td className={td}>
                      <div className="flex items-center justify-center gap-1.5">
                        <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={d.autoOvertime}
                          onChange={(e) => patchDay(d.day, { autoOvertime: e.target.checked })} aria-label="الوقت الإضافي تلقائياً" />
                        <input type="number" step="0.25" min="0" dir="ltr" disabled={!d.autoOvertime}
                          className="h-7 w-12 rounded-md border border-slate-200 bg-white px-1 text-[13px] text-center tabular-nums disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400"
                          value={d.overtimeFactor}
                          onChange={(e) => patchDay(d.day, { overtimeFactor: Math.max(0, Number(e.target.value) || 0) })}
                          aria-label="معامل الحساب" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selected && selected.days.length < DAY_NAMES.length && (
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-t border-slate-100 text-xs text-slate-500">
              <span>أيام الإجازة — إضافة يوم عمل:</span>
              {DAY_NAMES.map((name, day) => (selected.days.some((d) => d.day === day) ? null : (
                <button key={day} onClick={() => addDay(day)}
                  className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-primary-50 hover:border-primary-300">
                  <Plus className="w-3 h-3" />{name}
                </button>
              )))}
            </div>
          )}
        </div>
      </div>

      {sysMenu.menu && (
        <RowContextMenu x={sysMenu.menu.x} y={sysMenu.menu.y} items={sysItems(sysMenu.menu.item)}
          label={`إجراءات نظام الحضور ${sysMenu.menu.item.name.trim()}`} onClose={sysMenu.closeMenu} />
      )}
      {dayMenu.menu && (
        <RowContextMenu x={dayMenu.menu.x} y={dayMenu.menu.y} items={dayItems(dayMenu.menu.item)}
          label={`إجراءات يوم ${DAY_NAMES[dayMenu.menu.item.day]}`} onClose={dayMenu.closeMenu} />
      )}

      <Modal open={!!confirm} onClose={() => setConfirm(null)} size="sm"
        title={confirm?.kind === "day" ? "حذف يوم من الشيفت" : "حذف نظام حضور"}
        footer={
          <div className="flex gap-2">
            <Button variant="danger" onClick={runConfirm}>حذف</Button>
            <Button variant="outline" onClick={() => setConfirm(null)}>إلغاء</Button>
          </div>
        }>
        {confirm?.kind === "shift" && (
          <p className="text-sm text-slate-600 leading-relaxed">سيتم حذف نظام الحضور «{confirmShift?.name.trim()}» بكل أيامه ومواعيده. لا يمكن التراجع.</p>
        )}
        {confirm?.kind === "day" && (
          <div className="text-sm text-slate-600 leading-relaxed space-y-1.5">
            <p>سيتم حذف يوم {DAY_NAMES[confirm.day]} من «{selected?.name.trim()}» ليصبح يوم إجازة، وباقي الأيام لا تتأثر. يمكن إعادته لاحقاً من «أيام الإجازة».</p>
            {affectedEmployees > 0 && (
              <p className="text-amber-700">{affectedEmployees} موظف مسند لهذا اليوم، وسيظهر جدولهم «غير مكتمل» حتى يُعدَّل.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Info, Pencil, Plus, Save } from "lucide-react";
import { Button, Input, Modal, Textarea } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useAuth } from "../../../auth/AuthContext";
import { listEmployees } from "../services/employeeDirectory";
import { loadCardData } from "../services/employeeCardStore";
import {
  canManageOfficialHolidays, deleteOfficialHoliday, listOfficialHolidays, newOfficialHolidayId, saveOfficialHoliday,
  type OfficialHoliday,
} from "../services/officialHolidaysStore";
import HolidayEmployeesTable, { type HolidayEmployeeRow } from "../components/HolidayEmployeesTable";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { fieldClass, labelClass } from "../components/ledgerStyles";

const PAGE_FONT_URL = "https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap";
const PAGE_FONT = "'Tajawal', 'IBM Plex Sans Arabic', sans-serif";
const slash = (iso: string) => iso.replace(/-/g, "/");
const th = "px-1.5 py-1.5 text-[11px] font-bold text-start text-blue-950 bg-blue-100/70 dark:bg-blue-950/60 dark:text-blue-100 whitespace-nowrap";
const td = "px-1.5 py-1 text-[11.5px] text-slate-800 dark:text-slate-100 align-middle";
const panel = "min-w-0 rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900";
const checkClass = "h-4 w-4 rounded accent-primary-700 cursor-pointer";

/** نموذج الإضافة/التعديل. */
interface Form { id: string; isNew: boolean; name: string; date: string; notes: string; active: boolean; working: Set<string> }
type Notice = { tone: "ok" | "err"; text: string } | null;

/** الموظفون النشطون من دليل الموظفين الأساسي، والقسم/الوحدة من كارت الموظف (قراءة فقط). الموقوف (فعال = لا) لا يظهر. */
function loadRows(): HolidayEmployeeRow[] {
  return listEmployees()
    .map((e) => ({ e, c: loadCardData(e.id) }))
    .filter(({ c }) => c.active !== false)
    .map(({ e, c }) => ({ id: e.id, name: e.name, section: c.section.trim(), unit: c.unit.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export default function OfficialHolidaysPage() {
  const { user } = useAuth();
  const me = user?.username ?? "";
  const canManage = canManageOfficialHolidays(user?.role ?? "");

  const [holidays, setHolidays] = useState<OfficialHoliday[]>(listOfficialHolidays);
  const [rows, setRows] = useState<HolidayEmployeeRow[]>(loadRows);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [currentId, setCurrentId] = useState<string | null>(() => listOfficialHolidays()[0]?.id ?? null);
  /** مسودة الإجازة المعروضة (تُحفظ بزر «حفظ» فقط). */
  const [draft, setDraft] = useState<{ working: Set<string>; active: boolean } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const { menu, rowProps, closeMenu } = useRowContextMenu<OfficialHoliday>();

  const current = holidays.find((h) => h.id === currentId) ?? null;
  const working = draft?.working ?? new Set(current?.workingEmployeeIds ?? []);
  const active = draft?.active ?? current?.active ?? true;
  const dirty = !!draft && !!current && (draft.active !== current.active
    || draft.working.size !== current.workingEmployeeIds.length || current.workingEmployeeIds.some((id) => !draft.working.has(id)));

  const refresh = useCallback((selectId?: string | null) => {
    const list = listOfficialHolidays();
    setHolidays(list);
    setRows(loadRows());
    setDraft(null);
    setChecked((prev) => new Set([...prev].filter((id) => list.some((h) => h.id === id))));
    setCurrentId((id) => (selectId !== undefined ? selectId : list.some((h) => h.id === id) ? id : list[0]?.id ?? null));
  }, []);

  // تحديث البيانات عند العودة للشاشة (قد تكون تغيّرت في نافذة أخرى).
  useEffect(() => {
    const on = () => { if (!form && !dirty) refresh(); };
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, [form, dirty, refresh]);

  function select(id: string) {
    if (id === currentId) return;
    if (dirty && !window.confirm("توجد تعديلات غير محفوظة على الإجازة الحالية. تجاهلها والانتقال؟")) return;
    setDraft(null);
    setCurrentId(id);
  }

  const openAdd = useCallback(() => {
    if (!canManage) return setNotice({ tone: "err", text: "لا تملك صلاحية إضافة الإجازات الرسمية." });
    setNotice(null);
    setForm({ id: newOfficialHolidayId(), isNew: true, name: "", date: "", notes: "", active: true, working: new Set() });
  }, [canManage]);

  function openEdit(h: OfficialHoliday) {
    if (!canManage) return setNotice({ tone: "err", text: "لا تملك صلاحية تعديل الإجازات الرسمية." });
    setNotice(null);
    const w = h.id === currentId && draft ? draft.working : new Set(h.workingEmployeeIds);
    setForm({ id: h.id, isNew: false, name: h.name, date: h.date, notes: h.notes, active: h.id === currentId && draft ? draft.active : h.active, working: new Set(w) });
  }

  /** حفظ النموذج (إضافة/تعديل). لا تُعرض رسالة نجاح إلا بعد إعادة قراءة السجل من التخزين. */
  function submitForm() {
    if (!form) return;
    const res = saveOfficialHoliday({ id: form.id, name: form.name, date: form.date, notes: form.notes, active: form.active, workingEmployeeIds: [...form.working] }, me);
    if (!res.ok) return setNotice({ tone: "err", text: res.error });
    setForm(null);
    refresh(res.saved.id);
    setNotice({ tone: "ok", text: `تم حفظ الإجازة «${res.saved.name}» (${slash(res.saved.date)}) — يعمل خلالها ${res.saved.workingEmployeeIds.length} موظف.` });
  }

  /** حفظ تعديلات الإجازة المعروضة (الموظفون المكلفون + الحالة). */
  function saveDraft() {
    if (!canManage) return setNotice({ tone: "err", text: "لا تملك صلاحية تعديل الإجازات الرسمية." });
    if (!current) return setNotice({ tone: "err", text: "اختر إجازة رسمية أولاً أو أضف إجازة جديدة." });
    if (!dirty || !draft) return setNotice({ tone: "ok", text: "لا توجد تعديلات لحفظها." });
    const res = saveOfficialHoliday({ ...current, active: draft.active, workingEmployeeIds: [...draft.working] }, me);
    if (!res.ok) return setNotice({ tone: "err", text: res.error });
    refresh(res.saved.id);
    setNotice({ tone: "ok", text: `تم حفظ «${res.saved.name}» — يعمل خلالها ${res.saved.workingEmployeeIds.length} موظف، والباقون إجازة رسمية.` });
  }

  /** مسح الإجازات المحددة (أو الإجازة المعروضة إن لم يُحدد شيء) بعد التأكيد. */
  function removeSelected() {
    if (!canManage) return setNotice({ tone: "err", text: "لا تملك صلاحية حذف الإجازات الرسمية." });
    const ids = checked.size ? [...checked] : current ? [current.id] : [];
    const targets = holidays.filter((h) => ids.includes(h.id));
    if (!targets.length) return setNotice({ tone: "err", text: "حدد إجازة رسمية لمسحها." });
    const names = targets.map((h) => `«${h.name}» (${slash(h.date)})`).join("\n");
    if (!window.confirm(`مسح ${targets.length === 1 ? "الإجازة الرسمية" : `${targets.length} إجازات رسمية`}؟\n${names}\n\nسيزول أثرها من الحضور والانصراف. لا تُحذف سجلات الحضور السابقة ولا الرواتب المعتمدة.`)) return;
    let deleted = 0;
    const errors: string[] = [];
    for (const h of targets) {
      const r = deleteOfficialHoliday(h.id);
      if (r.ok) deleted++; else errors.push(`«${h.name}»: ${r.error}`);
    }
    refresh();
    setNotice(errors.length
      ? { tone: "err", text: `${deleted ? `تم مسح ${deleted}. ` : ""}تعذّر مسح: ${errors.join(" | ")}` }
      : { tone: "ok", text: `تم مسح ${deleted} من الإجازات الرسمية.` });
  }

  const onSave = () => (form ? submitForm() : saveDraft());
  /** أحدث المعالجات (تُقرأ عند الضغط) حتى لا تدخل دوال متغيرة في اعتماديات أزرار الهيدر وتسبب إعادة تسجيل لا نهائية. */
  const h = useRef({ openAdd, onSave, removeSelected });
  h.current = { openAdd, onSave, removeSelected };
  const hasForm = !!form;
  const canDelete = checked.size > 0 || !!current;
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: () => h.current.openAdd(), shortcut: "Alt+N", disabled: !canManage },
    { id: "save", label: "حفظ", icon: Save, onClick: () => h.current.onSave(), shortcut: "Ctrl+S", disabled: !canManage || (!hasForm && !dirty) },
    { id: "delete", label: "مسح", icon: Eraser, onClick: () => h.current.removeSelected(), variant: "danger", disabled: !canManage || hasForm || !canDelete },
  ], [canManage, hasForm, dirty, canDelete]);
  useHeaderShortcuts({ add: () => h.current.openAdd(), save: () => h.current.onSave() }, true);

  const allChecked = holidays.length > 0 && holidays.every((h) => checked.has(h.id));

  return (
    <div className="flex flex-col gap-2" style={{ fontFamily: PAGE_FONT }}>
      <link rel="stylesheet" href={PAGE_FONT_URL} precedence="default" />
      {notice && (
        <div role={notice.tone === "err" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-1.5 text-[12px] ${notice.tone === "err"
            ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
            : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="إغلاق" className="font-bold">✕</button>
        </div>
      )}
      {!canManage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          عرض فقط: إدارة الإجازات الرسمية متاحة للمدير العام والموارد البشرية.
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-2 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        {/* الإجازات الرسمية (اليمين) */}
        <section aria-label="الإجازات الرسمية" className={`${panel} flex flex-col gap-2`}>
          <div className="overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={`${th} w-10 text-center`}>
                    <input type="checkbox" className={checkClass} checked={allChecked} disabled={!holidays.length}
                      aria-label="تحديد كل الإجازات" onChange={(e) => setChecked(e.target.checked ? new Set(holidays.map((h) => h.id)) : new Set())} />
                  </th>
                  <th scope="col" className={th}>اسم الإجازات الرسمية</th>
                  <th scope="col" className={th}>التاريخ</th>
                  <th scope="col" className={`${th} text-center`}>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {holidays.length === 0 && (
                  <tr><td colSpan={4} className={`${td} py-8 text-center text-slate-500`}>لا توجد إجازات رسمية. استخدم زر «إضافة» في الهيدر.</td></tr>
                )}
                {holidays.map((h) => {
                  const isCur = h.id === currentId;
                  const act = isCur ? active : h.active;
                  return (
                    <tr key={h.id} {...rowProps(h)} aria-selected={isCur} onClick={() => select(h.id)}
                      className={`cursor-pointer border-t border-slate-200/80 transition-colors dark:border-slate-700/70 ${isCur ? "bg-blue-50 dark:bg-blue-950/40" : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                      <td className={`${td} text-center ${isCur ? "shadow-[inset_-3px_0_0_#1e40af]" : ""}`} onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" className={checkClass} checked={checked.has(h.id)} aria-label={`تحديد ${h.name}`}
                          onChange={(e) => setChecked((p) => { const n = new Set(p); if (e.target.checked) n.add(h.id); else n.delete(h.id); return n; })} />
                      </td>
                      <td className={`${td} font-semibold`}>{h.name}</td>
                      <td className={`${td} tabular-nums`} dir="ltr">{slash(h.date)}</td>
                      <td className={`${td} whitespace-nowrap text-center`} onClick={(e) => e.stopPropagation()}>
                        <button type="button" disabled={!canManage || !isCur} title={isCur && canManage ? "اضغط لتبديل الحالة (ثم احفظ)" : undefined}
                          onClick={() => setDraft({ working: new Set(working), active: !act })}
                          className={`inline-flex min-w-13 items-center justify-center rounded-full px-2 py-0.5 text-[10.5px] font-bold disabled:cursor-default ${act
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}`}>
                          {act ? "مفعلة" : "غير مفعلة"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
            <span>يمكن تحديد الموظفين المكلفين بالعمل خلال الإجازة الرسمية المحددة في القائمة.</span>
          </div>
        </section>

        {/* موقف الموظفين خلال الإجازة المعروضة (اليسار) */}
        <section aria-label="موقف الموظفين خلال الإجازة" className={panel}>
          {current ? (
            <HolidayEmployeesTable key={current.id} rows={rows} workingIds={working} readOnly={!canManage}
              onChange={(next) => setDraft({ working: next, active })} />
          ) : (
            <p className="py-16 text-center text-[12px] text-slate-500">اختر إجازة رسمية من القائمة لعرض موقف الموظفين خلالها.</p>
          )}
        </section>
      </div>

      {menu && (
        <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات ${menu.item.name}`} onClose={closeMenu}
          items={[
            { key: "edit", label: "تعديل الإجازة", icon: <Pencil />, onSelect: () => { setCurrentId(menu.item.id); openEdit(menu.item); } },
            { key: "delete", label: "مسح الإجازة", icon: <Eraser />, danger: true, onSelect: () => { setChecked(new Set([menu.item.id])); setCurrentId(menu.item.id); window.setTimeout(removeSelected); } },
          ]} />
      )}

      <Modal open={!!form} onClose={() => setForm(null)} size="full" closeOnBackdrop={false}
        title={form?.isNew ? "إضافة إجازة رسمية" : "تعديل إجازة رسمية"}
        subtitle="حدد الموظفين الذين سيعملون في هذا اليوم؛ الباقون إجازة رسمية دون احتساب غياب."
        footer={<>
          <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
          <Button onClick={submitForm}><Save className="h-4 w-4" />حفظ</Button>
        </>}>
        {form && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input label="اسم الإجازة الرسمية" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input label="تاريخ الإجازة" required type="date" dir="ltr" className="text-right" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <div className="flex flex-col gap-1">
                <span className={labelClass}>الحالة</span>
                <select className={`${fieldClass} h-(--ui-input-height)`} value={form.active ? "1" : "0"} onChange={(e) => setForm({ ...form, active: e.target.value === "1" })}>
                  <option value="1">مفعلة</option>
                  <option value="0">غير مفعلة</option>
                </select>
              </div>
            </div>
            <Textarea label="ملاحظات (اختياري)" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <HolidayEmployeesTable key={form.id} rows={rows} workingIds={form.working}
              onChange={(next) => setForm({ ...form, working: next })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

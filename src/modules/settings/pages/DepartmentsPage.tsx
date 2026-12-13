import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, Plus, Save, Trash2 } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { cellInput, checkClass, tdClass, thClass } from "../../hr/components/ledgerStyles";
import { useHeaderShortcuts } from "../../hr/components/useHeaderShortcuts";
import {
  cleanName, deleteDepartment, listBranches, listDepartments, newDepartmentId, saveDepartments,
  validateDepartments, type Department, type DepartmentErrors,
} from "../services/organizationStore";
import { commitWithCodes, reserveCodes, withLock } from "../services/codeSequence";

interface Row {
  id: string;
  code: string;
  name: string;
  branchId: string;
  branchName?: string;
  active: boolean;
  /** صف لم يُحفظ بعد. */
  isNew: boolean;
}

const toRow = (d: Department): Row => ({ ...d, isNew: false });
/** الأقسام المحفوظة مرتبة بالكود (رقمياً)، كما في الشاشة المرجعية. */
const sortRows = (rows: Row[]) => [...rows].sort((a, b) => a.code.localeCompare(b.code, "ar", { numeric: true }));
const signature = (rows: Row[]) => JSON.stringify(rows.map((r) => [r.id, r.code, r.name, r.branchId, r.active]));
const isBlankNew = (r: Row) => r.isNew && !r.name.trim() && !r.branchId;

/**
 * شاشة الأقسام (الإعدادات ← الهيكل التنظيمي ← الأقسام).
 * العمليات تتم من أزرار الهيدر الموجودة: إضافة (+) تفتح صفاً جديداً، حفظ يحفظ الإضافات والتعديلات،
 * وحذف يحذف الصف المحدد بعد التأكيد. التعديل مباشرة داخل الجدول.
 */
export default function DepartmentsPage() {
  const [saved, setSaved] = useState<Department[]>(listDepartments);
  const [rows, setRows] = useState<Row[]>(() => sortRows(listDepartments().map(toRow)));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errors, setErrors] = useState<DepartmentErrors>({});
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmRow, setConfirmRow] = useState<Row | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [branches, setBranches] = useState(listBranches);
  // تتحدث قائمة الفروع عند العودة للنافذة.
  useEffect(() => { setBranches(listBranches()); }, []);

  // السجلات القديمة التي بلا كود تأخذ كوداً مرة واحدة دون تغيير غيرها.
  useEffect(() => {
    if (!listDepartments().some((d) => !d.code.trim())) return;
    void commitWithCodes("departments", [], { read: listDepartments, validate: validateDepartments, write: saveDepartments })
      .then((res) => { if (res.ok) { setSaved(res.list); setRows(sortRows(res.list.map(toRow))); } });
  }, []);

  const dirty = useMemo(() => signature(rows) !== signature(sortRows(saved.map(toRow))), [rows, saved]);
  useWindowDirty(dirty);

  const patch = (id: string, p: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    // يمسح خطأ الحقل المعدَّل فقط.
    setErrors((e) => {
      if (!e[id]) return e;
      const next = { ...e[id] };
      if ("name" in p) delete next.name;
      const { [id]: _drop, ...rest } = e;
      return Object.keys(next).length ? { ...rest, [id]: next } : rest;
    });
  };

  /* ---------- أزرار الهيدر ---------- */
  function addRow() {
    const id = newDepartmentId();
    setRows((rs) => [...rs, { id, code: "", name: "", branchId: "", active: true, isNew: true }]);
    setSelectedId(id);
    setFocusId(id);
    setNotice(null);
  }

  async function saveAll() {
    const changes = rows.filter((r) => !isBlankNew(r) && (r.isNew || signature([r]) !== signature(saved.filter((d) => d.id === r.id).map(toRow))))
      .map((r) => ({
        isNew: r.isNew,
        record: {
          id: r.id, code: r.code, name: cleanName(r.name), branchId: r.branchId, active: r.active,
          branchName: r.branchId ? (branches.find((b) => b.id === r.branchId)?.name ?? r.branchName) : undefined,
        } as Department,
      }));
    const res = await commitWithCodes("departments", changes, { read: listDepartments, validate: validateDepartments, write: saveDepartments });
    if (!res.ok) {
      const errs = res.errors;
      if (errs) setErrors(errs);
      setNotice({ tone: "err", text: errs ? `تعذّر الحفظ: ${Object.keys(errs).length} صف به أخطاء. صحّحها ثم اضغط حفظ.` : "تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتم حفظ التغييرات." });
      return;
    }
    setSaved(res.list);
    setRows(sortRows(res.list.map(toRow)));
    setErrors({});
    setSelectedId((cur) => (cur && res.list.some((d) => d.id === cur) ? cur : null));
    setNotice({ tone: "ok", text: `تم حفظ الأقسام (${res.list.length}).` });
  }

  function askDelete() {
    const r = rows.find((x) => x.id === selectedId);
    if (r) setConfirmRow(r);
  }

  async function doDelete(r: Row) {
    setConfirmRow(null);
    if (!r.isNew && !(await withLock(() => { reserveCodes("departments", listDepartments()); return deleteDepartment(r.id); }))) { setNotice({ tone: "err", text: "تعذّر الحذف (مساحة التخزين غير متاحة)." }); return; }
    if (!r.isNew) setSaved((s) => s.filter((d) => d.id !== r.id));
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    setErrors((e) => { const { [r.id]: _drop, ...rest } = e; return rest; });
    setSelectedId(null);
    setNotice({ tone: "ok", text: r.isNew ? "تم تجاهل الصف الجديد." : `تم حذف القسم: ${r.name || r.code}` });
  }

  // أحدث نسخة من المعالجات دون إعادة تسجيل أزرار الهيدر مع كل ضغطة مفتاح.
  const handlers = useRef({ addRow, saveAll, askDelete });
  handlers.current = { addRow, saveAll, askDelete };
  const onAdd = useCallback(() => handlers.current.addRow(), []);
  const onSave = useCallback(() => handlers.current.saveAll(), []);
  const onDelete = useCallback(() => handlers.current.askDelete(), []);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: onAdd, shortcut: "Alt+N" },
    { id: "save", label: "حفظ", icon: Save, onClick: onSave, shortcut: "Ctrl+S", disabled: !dirty },
    // لا حذف دون تحديد صف.
    { id: "delete", label: "حذف", icon: Trash2, onClick: onDelete, disabled: !selectedId },
  ], [onAdd, onSave, onDelete, dirty, selectedId]);

  // Alt+N وCtrl+S كزرَّي الهيدر (معطّلان أثناء نافذة تأكيد الحذف).
  useHeaderShortcuts({ add: onAdd, save: () => { if (dirty) onSave(); } }, !confirmRow);

  // بعد الإضافة: المؤشر في حقل كود الصف الجديد.
  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById(`dept-name-${focusId}`);
    el?.scrollIntoView({ block: "nearest" });
    el?.focus();
    setFocusId(null);
  }, [focusId, rows]);

  const errCls = "border-rose-400 ring-1 ring-rose-300 dark:border-rose-500";

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <div role={notice.tone === "err" ? "alert" : "status"} className={`max-w-4xl rounded-xl border px-3 py-2 text-sm ${notice.tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>
          {notice.text}
        </div>
      )}
      {dirty && (
        <div role="status" className="max-w-4xl rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          لديك تغييرات غير محفوظة. اضغط «حفظ» في الهيدر (Ctrl+S).
        </div>
      )}

      {/* Enter داخل الجدول = زر الحفظ. */}
      <section onKeyDown={(ev) => {
          if (ev.key !== "Enter" || ev.repeat || ev.nativeEvent.isComposing) return;
          ev.preventDefault();
          if (dirty) onSave();
        }} aria-label="الأقسام" className="w-full max-w-4xl overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${thClass} w-20`}>فعال</th>
              <th scope="col" className={`${thClass} w-32`}>الكود</th>
              <th scope="col" className={`${thClass} min-w-64`}>القسم</th>
              <th scope="col" className={`${thClass} w-56`}>الفرع</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Building2 aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  لا توجد أقسام. استخدم زر «إضافة» في الهيدر لإضافة قسم.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const isSel = r.id === selectedId;
              const e = errors[r.id] ?? {};
              const branchMissing = !!r.branchId && !branches.some((b) => b.id === r.branchId);
              return (
                <tr key={r.id} data-inactive={!r.active || undefined} data-selected={isSel || undefined}
                  onClick={() => setSelectedId(r.id)} onFocusCapture={() => setSelectedId(r.id)}
                  className={`group border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                    <input type="checkbox" className={checkClass} checked={r.active} aria-label={`فعال — ${r.name || r.code || "قسم جديد"}`}
                      onChange={(ev) => patch(r.id, { active: ev.target.checked })} />
                  </td>
                  <td className={`${tdClass} p-1 align-top`}>
                    <input dir="ltr" readOnly tabIndex={-1} aria-label="الكود" placeholder="تلقائي" title="يُنشأ الكود تلقائياً عند الحفظ"
                      className={`${cellInput} cursor-default text-center font-semibold tabular-nums group-data-[inactive]:text-slate-400`}
                      value={r.code} />
                  </td>
                  <td className={`${tdClass} p-1 align-top`}>
                    <input id={`dept-name-${r.id}`} aria-label="القسم" aria-invalid={!!e.name || undefined}
                      className={`${cellInput} font-medium group-data-[inactive]:text-slate-400 ${e.name ? errCls : ""}`}
                      value={r.name} onChange={(ev) => patch(r.id, { name: ev.target.value })} />
                    {e.name && <p className="px-1 pt-0.5 text-[11px] leading-tight text-rose-600 dark:text-rose-400">{e.name}</p>}
                  </td>
                  <td className={`${tdClass} p-1 align-top`}>
                    <select aria-label="الفرع" className={`${cellInput} cursor-pointer group-data-[inactive]:text-slate-400`}
                      value={r.branchId} disabled={branches.length === 0 && !r.branchId}
                      title={branches.length === 0 ? "لا توجد فروع بعد. تُضاف من شاشة الفروع." : undefined}
                      onChange={(ev) => patch(r.id, { branchId: ev.target.value, branchName: branches.find((b) => b.id === ev.target.value)?.name })}>
                      <option value="">{branches.length === 0 ? "— لا توجد فروع —" : "— بدون فرع —"}</option>
                      {branchMissing && <option value={r.branchId}>{`${r.branchName ?? "فرع محذوف"} (غير متاح)`}</option>}
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <Modal open={!!confirmRow} onClose={() => setConfirmRow(null)} title="تأكيد الحذف" size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmRow(null)}>رجوع</Button>
            <Button variant="danger" onClick={() => confirmRow && doDelete(confirmRow)}>حذف</Button>
          </>
        }>
        <p className="text-sm text-slate-700 dark:text-slate-200">
          {confirmRow?.isNew
            ? "سيتم تجاهل هذا الصف الجديد غير المحفوظ."
            : <>هل تريد حذف القسم <b>«{confirmRow?.name || confirmRow?.code}»</b> نهائياً؟ لا يمكن التراجع عن هذا الإجراء.</>}
        </p>
      </Modal>
    </div>
  );
}

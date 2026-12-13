import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Plus, Save, Trash2 } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { cellInput, checkClass, tdClass, thClass } from "../../hr/components/ledgerStyles";
import { useHeaderShortcuts } from "../../hr/components/useHeaderShortcuts";
import {
  cleanName, deleteMaster, listMaster, newMasterId, saveMaster, validateMaster,
  type MasterErrors, type MasterKind, type MasterRecord,
} from "../services/masterDataStore";
import { commitWithCodes, reserveCodes, withLock } from "../services/codeSequence";

type Row = MasterRecord & { isNew: boolean };

const TEXT: Record<MasterKind, { title: string; one: string; column: string }> = {
  governorates: { title: "المحافظات", one: "المحافظة", column: "اسم المحافظة" },
  areas: { title: "المناطق", one: "المنطقة", column: "اسم المنطقة" },
  nationalities: { title: "الجنسيات", one: "الجنسية", column: "اسم الجنسية" },
  units: { title: "الوحدات", one: "الوحدة", column: "الوحدة" },
  branches: { title: "الفروع", one: "الفرع", column: "الفرع" },
  rooms: { title: "الغرف", one: "الغرفة", column: "الغرفة" },
  jobTitles: { title: "المسميات الوظيفية", one: "المسمى الوظيفي", column: "المسمى الوظيفي" },
};

const toRow = (d: MasterRecord): Row => ({ ...d, isNew: false });
const sortRows = (rows: Row[]) => [...rows].sort((a, b) => a.code.localeCompare(b.code, "ar", { numeric: true }));
const signature = (rows: Row[]) => JSON.stringify(rows.map((r) => [r.id, r.code, r.name, r.governorateId, r.active]));
const isBlankNew = (r: Row) => r.isNew && !r.name.trim() && !r.governorateId;

/**
 * شاشة الأكواد (المحافظات / المناطق / الجنسيات / المسميات الوظيفية) على نمط شاشة الأقسام:
 * إضافة وحفظ وحذف من أزرار الهيدر، والتعديل مباشرة داخل الجدول.
 */
export default function MasterDataPage({ kind }: { kind: MasterKind }) {
  const t = TEXT[kind];
  const isAreas = kind === "areas";
  const [saved, setSaved] = useState<MasterRecord[]>(() => listMaster(kind));
  const [rows, setRows] = useState<Row[]>(() => sortRows(listMaster(kind).map(toRow)));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errors, setErrors] = useState<MasterErrors>({});
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmRow, setConfirmRow] = useState<Row | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [governorates, setGovernorates] = useState(() => listMaster("governorates"));
  // النوافذ تبقى حيّة: التأثير يُعاد عند إظهار الشاشة فتتحدث قائمة المحافظات.
  useEffect(() => { setGovernorates(listMaster("governorates")); }, []);

  // السجلات القديمة التي بلا كود تأخذ كوداً مرة واحدة دون تغيير غيرها.
  useEffect(() => {
    if (!listMaster(kind).some((d) => !d.code.trim())) return;
    void commitWithCodes(kind, [], { read: () => listMaster(kind), validate: (l) => validateMaster(kind, l), write: (l) => saveMaster(kind, l) })
      .then((res) => { if (res.ok) { setSaved(res.list); setRows(sortRows(res.list.map(toRow))); } });
  }, []);

  const dirty = useMemo(() => signature(rows) !== signature(sortRows(saved.map(toRow))), [rows, saved]);
  useWindowDirty(dirty);

  const patch = (id: string, p: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    setErrors((e) => { const { [id]: _drop, ...rest } = e; return rest; });
  };

/* ---------- أزرار الهيدر ---------- */
  function addRow() {
    const id = newMasterId();
    setRows((rs) => [...rs, { id, code: "", name: "", active: true, isNew: true, ...(isAreas ? { governorateId: "" } : {}) }]);
    setSelectedId(id);
    setFocusId(id);
    setNotice(null);
  }

  async function saveAll() {
    const changes = rows.filter((r) => !isBlankNew(r) && (r.isNew || signature([r]) !== signature(saved.filter((d) => d.id === r.id).map(toRow))))
      .map(({ isNew, ...r }) => ({ isNew, record: { ...r, name: cleanName(r.name) } as MasterRecord }));
    const res = await commitWithCodes(kind, changes, {
      read: () => listMaster(kind), validate: (list) => validateMaster(kind, list), write: (list) => saveMaster(kind, list),
    });
    if (!res.ok) {
      const errs = res.errors;
      if (errs) setErrors(errs);
      setNotice({ tone: "err", text: errs ? `تعذّر الحفظ: ${Object.keys(errs).length} صف به أخطاء. صحّحها ثم اضغط حفظ.` : "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
      return;
    }
    setSaved(res.list);
    setRows(sortRows(res.list.map(toRow)));
    setErrors({});
    setSelectedId((cur) => (cur && res.list.some((d) => d.id === cur) ? cur : null));
    setNotice({ tone: "ok", text: `تم حفظ ${t.title} (${res.list.length}).` });
  }

  function askDelete() {
    const r = rows.find((x) => x.id === selectedId);
    if (r) setConfirmRow(r);
  }

  async function doDelete(r: Row) {
    setConfirmRow(null);
    const failure = r.isNew ? null : await withLock(() => { reserveCodes(kind, listMaster(kind)); return deleteMaster(kind, r.id); });
    if (failure) { setNotice({ tone: "err", text: failure }); return; }
    if (!r.isNew) setSaved((s) => s.filter((d) => d.id !== r.id));
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    setErrors((e) => { const { [r.id]: _drop, ...rest } = e; return rest; });
    setSelectedId(null);
    setNotice({ tone: "ok", text: r.isNew ? "تم تجاهل الصف الجديد." : `تم حذف ${t.one}: ${r.name || r.code}` });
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
    const el = document.getElementById(`master-name-${kind}-${focusId}`);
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
        }} aria-label={t.title} className="w-full max-w-4xl overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${thClass} w-20`}>فعال</th>
              <th scope="col" className={`${thClass} w-32`}>الكود</th>
              <th scope="col" className={`${thClass} min-w-64`}>{t.column}</th>
              {isAreas && <th scope="col" className={`${thClass} w-56`}>المحافظة</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={isAreas ? 4 : 3} className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                  <MapPin aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  لا توجد بيانات في {t.title}. استخدم زر «إضافة» في الهيدر.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const isSel = r.id === selectedId;
              const e = errors[r.id] ?? {};
              return (
                <tr key={r.id} data-inactive={!r.active || undefined} data-selected={isSel || undefined}
                  onClick={() => setSelectedId(r.id)} onFocusCapture={() => setSelectedId(r.id)}
                  className={`group border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                    <input type="checkbox" className={checkClass} checked={r.active} aria-label={`فعال — ${r.name || r.code || "سجل جديد"}`}
                      onChange={(ev) => patch(r.id, { active: ev.target.checked })} />
                  </td>
                  <td className={`${tdClass} p-1 align-top`}>
                    <input dir="ltr" readOnly tabIndex={-1} aria-label="الكود" placeholder="تلقائي" title="يُنشأ الكود تلقائياً عند الحفظ"
                      className={`${cellInput} cursor-default text-center font-semibold tabular-nums group-data-[inactive]:text-slate-400`}
                      value={r.code} />
                  </td>
                  <td className={`${tdClass} p-1 align-top`}>
                    <input id={`master-name-${kind}-${r.id}`} aria-label={t.column} aria-invalid={!!e.name || undefined}
                      className={`${cellInput} font-medium group-data-[inactive]:text-slate-400 ${e.name ? errCls : ""}`}
                      value={r.name} onChange={(ev) => patch(r.id, { name: ev.target.value })} />
                    {e.name && <p className="px-1 pt-0.5 text-[11px] leading-tight text-rose-600 dark:text-rose-400">{e.name}</p>}
                  </td>
                  {isAreas && (
                    <td className={`${tdClass} p-1 align-top`}>
                      <select aria-label="المحافظة" aria-invalid={!!e.governorateId || undefined}
                        className={`${cellInput} cursor-pointer group-data-[inactive]:text-slate-400 ${e.governorateId ? errCls : ""}`}
                        value={r.governorateId} onChange={(ev) => patch(r.id, { governorateId: ev.target.value })}>
                        <option value="">{governorates.length ? "— اختر المحافظة —" : "— لا توجد محافظات —"}</option>
                        {governorates.map((g) => <option key={g.id} value={g.id}>{g.active ? g.name : `${g.name} (موقوفة)`}</option>)}
                      </select>
                      {e.governorateId && <p className="px-1 pt-0.5 text-[11px] leading-tight text-rose-600 dark:text-rose-400">{e.governorateId}</p>}
                    </td>
                  )}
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
            : <>هل تريد حذف {t.one} <b>«{confirmRow?.name || confirmRow?.code}»</b> نهائياً؟ لا يمكن التراجع عن هذا الإجراء.</>}
        </p>
      </Modal>
    </div>
  );
}

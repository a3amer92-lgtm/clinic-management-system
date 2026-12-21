import { useCallback, useRef, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { cellInput, checkClass, tdClass, thClass } from "../../hr/components/ledgerStyles";
import { useHeaderShortcuts } from "../../hr/components/useHeaderShortcuts";
import {
  deleteSalarySystem, listSalarySystems, newSalarySystem, validateSalarySystems, writeSalarySystems,
  type SalarySystem,
} from "../../hr/services/salarySystemsStore";
import { commitWithCodes, reserveCodes, withLock } from "../services/codeSequence";

const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const box = `${cellInput} !border !border-slate-300 dark:!border-slate-700`;

/** شاشة أنظمة المرتبات: قائمة الأنظمة يميناً وتفاصيل النظام المحدد. العمليات من أزرار الهيدر. */
export default function SalarySystemsPage() {
  const [saved, setSaved] = useState(listSalarySystems);
  const [rows, setRows] = useState(saved);
  const [selectedId, setSelectedId] = useState<string | null>(saved[0]?.id ?? null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<SalarySystem | null>(null);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  useWindowDirty(dirty);

  const sel = rows.find((r) => r.id === selectedId);
  const isNew = (id: string) => !saved.some((s) => s.id === id);
  const patch = (p: Partial<SalarySystem>) => setRows((rs) => rs.map((r) => (r.id === selectedId ? { ...r, ...p } : r)));

  function add() {
    const s = newSalarySystem();
    setRows((rs) => [...rs, s]);
    setSelectedId(s.id);
    setNotice(null);
  }

  async function save() {
    const changes = rows
      .filter((r) => JSON.stringify(r) !== JSON.stringify(saved.find((s) => s.id === r.id)))
      .map((record) => ({ record, isNew: isNew(record.id) }));
    const res = await commitWithCodes("salarySystems", changes, { read: listSalarySystems, validate: validateSalarySystems, write: writeSalarySystems });
    if (!res.ok) {
      const [id, list] = Object.entries(res.errors ?? {})[0] ?? [];
      if (id) setSelectedId(id);
      setNotice({ ok: false, text: `تعذّر الحفظ. ${list?.join(" ") ?? ""}` });
      return;
    }
    const list = listSalarySystems();
    setSaved(list);
    setRows(list);
    setNotice({ ok: true, text: "تم حفظ أنظمة المرتبات." });
  }

  async function remove(r: SalarySystem) {
    setConfirm(null);
    if (!isNew(r.id)) {
      const failure = await withLock(() => { reserveCodes("salarySystems", listSalarySystems()); return deleteSalarySystem(r.id); });
      if (failure) { setNotice({ ok: false, text: failure }); return; }
      setSaved((s) => s.filter((x) => x.id !== r.id));
    }
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    setSelectedId(null);
    setNotice({ ok: true, text: "تم الحذف." });
  }

  const handlers = useRef({ add, save, sel });
  handlers.current = { add, save, sel };
  const onAdd = useCallback(() => handlers.current.add(), []);
  const onSave = useCallback(() => handlers.current.save(), []);
  const onDelete = useCallback(() => setConfirm(handlers.current.sel ?? null), []);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: onAdd, shortcut: "Alt+N" },
    { id: "save", label: "حفظ", icon: Save, onClick: onSave, shortcut: "Ctrl+S", disabled: !dirty },
    { id: "delete", label: "حذف", icon: Trash2, onClick: onDelete, disabled: !sel },
  ], [onAdd, onSave, onDelete, dirty, !!sel]);
  useHeaderShortcuts({ add: onAdd, save: () => { if (dirty) onSave(); } }, !confirm);

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-3 py-2 text-sm ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"}`}>{notice.text}</div>
      )}
      <div className="grid items-start gap-3 lg:grid-cols-[22rem_1fr]"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) { e.preventDefault(); if (dirty) onSave(); } }}>
        <section aria-label="أنظمة المرتبات" className={card}>
          <table className="w-full border-collapse">
            <thead><tr><th className={`${thClass} w-16`}>الكود</th><th className={thClass}>نظام المرتب</th><th className={`${thClass} w-16`}>فعال</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={3} className="py-10 text-center text-sm text-slate-500">لا توجد أنظمة. استخدم زر «إضافة» في الهيدر.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} tabIndex={0} onClick={() => setSelectedId(r.id)} onFocus={() => setSelectedId(r.id)}
                  className={`cursor-pointer border-y border-slate-200/80 ${r.id === selectedId ? "bg-blue-50 dark:bg-blue-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center font-semibold`}>{r.code || "تلقائي"}</td>
                  <td className={`${tdClass} px-2 py-2`}>{r.name || "نظام جديد"}</td>
                  <td className={`${tdClass} text-center`}><input type="checkbox" className={checkClass} checked={r.active} readOnly tabIndex={-1} aria-label="فعال" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {sel && (
          <div className="flex flex-col gap-3">
            <section aria-label="البيانات الأساسية" className={`${card} grid gap-3 p-4 sm:grid-cols-[7rem_1fr_auto]`}>
              <label className="flex flex-col gap-1 text-sm font-semibold">الكود
                <input readOnly tabIndex={-1} placeholder="تلقائي" className={`${box} text-center`} value={sel.code} /></label>
              <label className="flex flex-col gap-1 text-sm font-semibold">اسم نظام المرتب
                <input key={sel.id} autoFocus={isNew(sel.id)} className={box} value={sel.name} onChange={(e) => patch({ name: e.target.value })} /></label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold">
                <input type="checkbox" className={checkClass} checked={sel.active} onChange={(e) => patch({ active: e.target.checked })} />فعال</label>
            </section>
          </div>
        )}
      </div>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="تأكيد الحذف" size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>رجوع</Button><Button variant="danger" onClick={() => confirm && remove(confirm)}>حذف</Button></>}>
        <p className="text-sm text-slate-700 dark:text-slate-200">هل تريد حذف نظام المرتب <b>«{confirm?.name || "جديد"}»</b>؟</p>
      </Modal>
    </div>
  );
}

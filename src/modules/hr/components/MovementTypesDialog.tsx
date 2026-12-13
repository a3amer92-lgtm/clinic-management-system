import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import {
  KIND_LABEL, listMovementTypes, newMovementTypeId, saveMovementTypes, validateTypeName,
  type MovementKind, type MovementType,
} from "../services/movementTypesStore";
import { fieldClass } from "./ledgerStyles";

const KINDS: MovementKind[] = ["deduction", "addition"];

/**
 * إدارة أنواع الحركات (إضافة / إعادة تسمية / تغيير التصنيف / حذف) — تُحفظ فوراً.
 * السجلات المسجَّلة تحتفظ باسم النوع نصاً، فلا يتأثر منها شيء بحذف نوع أو تعديله.
 */
export default function MovementTypesDialog({ onClose }: { onClose: () => void }) {
  const [types, setTypes] = useState<MovementType[]>(listMovementTypes);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<MovementKind>("deduction");
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  function commit(next: MovementType[]) {
    if (!saveMovementTypes(next)) { setError("تعذّر الحفظ (مساحة التخزين غير متاحة)."); return; }
    setTypes(next);
    setError(null);
  }

  function rename(t: MovementType) {
    const draft = names[t.id];
    if (draft === undefined || draft === t.name) return;
    const err = validateTypeName(types, draft, t.kind, t.id);
    if (err) { setError(err); setNames((n) => { const { [t.id]: _drop, ...rest } = n; return rest; }); return; }
    commit(types.map((x) => (x.id === t.id ? { ...x, name: draft.replace(/\s+/g, " ").trim() } : x)));
    setNames((n) => { const { [t.id]: _drop, ...rest } = n; return rest; });
  }

  function changeKind(t: MovementType, kind: MovementKind) {
    const err = validateTypeName(types, t.name, kind, t.id);
    if (err) { setError(err); return; }
    commit(types.map((x) => (x.id === t.id ? { ...x, kind } : x)));
  }

  function add() {
    const err = validateTypeName(types, newName, newKind);
    if (err) { setError(err); return; }
    commit([...types, { id: newMovementTypeId(), name: newName.replace(/\s+/g, " ").trim(), kind: newKind }]);
    setNewName("");
  }

  const kindSelect = "h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:bg-slate-800 dark:border-slate-600 dark:text-slate-100";

  return (
    <Modal open onClose={onClose} title="إدارة أنواع الحركات" subtitle="الأنواع المتاحة عند تسجيل خصم أو إضافة" size="lg"
      footer={<Button variant="outline" onClick={onClose}>إغلاق</Button>}>
      <div className="flex flex-col gap-3">
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{error}</div>}

        <ul className="flex flex-col gap-2" aria-label="أنواع الحركات">
          {types.length === 0 && <li className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">لا توجد أنواع. أضف نوعاً جديداً بالأسفل.</li>}
          {types.map((t) => (
            <li key={t.id} className="flex items-center gap-2">
              <input className={`${fieldClass} flex-1 min-w-0`} aria-label={`اسم النوع ${t.name}`} value={names[t.id] ?? t.name}
                onChange={(e) => setNames((n) => ({ ...n, [t.id]: e.target.value }))} onBlur={() => rename(t)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
              <select className={kindSelect} aria-label={`تصنيف ${t.name}`} value={t.kind} onChange={(e) => changeKind(t, e.target.value as MovementKind)}>
                {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
              {confirmId === t.id ? (
                <Button variant="danger" size="sm" onClick={() => { commit(types.filter((x) => x.id !== t.id)); setConfirmId(null); }}>تأكيد الحذف</Button>
              ) : (
                <button type="button" onClick={() => setConfirmId(t.id)} aria-label={`حذف النوع ${t.name}`} title="حذف"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-800">
                  <Trash2 aria-hidden="true" className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <input className={`${fieldClass} flex-1 min-w-0`} placeholder="اسم نوع جديد" aria-label="اسم نوع جديد" value={newName}
            onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <select className={kindSelect} aria-label="تصنيف النوع الجديد" value={newKind} onChange={(e) => setNewKind(e.target.value as MovementKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
          <Button size="sm" icon={<Plus aria-hidden="true" className="w-4 h-4" />} onClick={add}>إضافة</Button>
        </div>
      </div>
    </Modal>
  );
}

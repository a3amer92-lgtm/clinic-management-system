import { useCallback, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import AdditionalPayrollItemsPanel from "../components/payroll/AdditionalPayrollItemsPanel";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";

/**
 * الإعدادات ← الموارد البشرية ← بنود المرتبات.
 * شاشة مستقلة لتعريفات بنود المرتبات (كانت تبويباً داخل «إعدادات الرواتب»)؛ نفس اللوحة ونفس المخزن دون تكرار بيانات.
 * زر «حذف» في الهيدر الرئيسي يعمل على الصف المحدد في الجدول، وزر «إضافة» (Alt+N) يبدأ بنداً جديداً.
 * تغيير «موظفي البند» بنقر مزدوج على الخلية يبقى تعديلاً معلّقاً محلياً حتى زر «حفظ» في الهيدر (Ctrl+S)، وتنبيه عند الخروج قبل الحفظ.
 */
export default function PayrollItemsPage() {
  const [itemsDelete, setItemsDelete] = useState<(() => void) | null>(null);
  const onItemsDelete = useCallback((fn: (() => void) | null) => setItemsDelete(() => fn), []);
  const [itemsAdd, setItemsAdd] = useState<(() => void) | null>(null);
  const onItemsAdd = useCallback((fn: (() => void) | null) => setItemsAdd(() => fn), []);
  const [itemsSave, setItemsSave] = useState<(() => void) | null>(null);
  const onItemsSave = useCallback((fn: (() => void) | null) => setItemsSave(() => fn), []);
  const [dirty, setDirty] = useState(false);
  useWindowDirty(dirty);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, variant: "primary", shortcut: "Alt+N", onClick: () => itemsAdd?.(), disabled: !itemsAdd },
    { id: "save", label: "حفظ", icon: Save, shortcut: "Ctrl+S", onClick: () => itemsSave?.(), disabled: !dirty || !itemsSave },
    { id: "delete", label: "حذف", icon: Trash2, onClick: () => itemsDelete?.(), disabled: !itemsDelete },
  ], [itemsDelete, itemsAdd, itemsSave, dirty]);
  useHeaderShortcuts({ add: () => itemsAdd?.(), save: () => { if (dirty) itemsSave?.(); } });
  return <AdditionalPayrollItemsPanel onDeleteAction={onItemsDelete} onAddAction={onItemsAdd} onSaveAction={onItemsSave} onDirtyChange={setDirty} />;
}

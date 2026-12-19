import { useCallback, useState } from "react";
import { Trash2 } from "lucide-react";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import AdditionalPayrollItemsPanel from "../components/payroll/AdditionalPayrollItemsPanel";

/**
 * الإعدادات ← الموارد البشرية ← بنود المرتبات.
 * شاشة مستقلة لتعريفات بنود المرتبات (كانت تبويباً داخل «إعدادات الرواتب»)؛ نفس اللوحة ونفس المخزن دون تكرار بيانات.
 * زر «حذف» في الهيدر الرئيسي يعمل على الصف المحدد في الجدول.
 */
export default function PayrollItemsPage() {
  const [itemsDelete, setItemsDelete] = useState<(() => void) | null>(null);
  const onItemsDelete = useCallback((fn: (() => void) | null) => setItemsDelete(() => fn), []);
  useToolbarActions([
    { id: "delete", label: "حذف", icon: Trash2, onClick: () => itemsDelete?.(), disabled: !itemsDelete },
  ], [itemsDelete]);
  return <AdditionalPayrollItemsPanel onDeleteAction={onItemsDelete} />;
}

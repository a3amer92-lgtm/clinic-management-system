import { useState } from "react";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useContracts } from "../../../shared/context/ContractsContext";
import { SHARE_TYPE_LABELS, validateContract, type Contract, type ContractErrors, type ShareType } from "../../../shared/data/contracts";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const errClass = "border-red-300 focus:ring-red-100 focus:border-red-300";
const labelClass = "block text-xs font-medium text-slate-500 mb-1";

const describe = (c: Contract) =>
  c.patientShareType === "percent"
    ? `المريض ${c.patientShareValue}% — التعاقد ${Math.round((100 - c.patientShareValue) * 100) / 100}%`
    : `المريض ${c.patientShareValue.toLocaleString("en-US")} لكل خدمة — والباقي على التعاقد`;

/**
 * «التعاقدات»: لكل تعاقد قاعدة حصة المريض (نسبة أو قيمة)، وحصة التعاقد هي الباقي.
 * تُستخدم في شاشة الاستقبال لتقسيم مستحق الخدمات تلقائيًا.
 */
export default function ContractsSettingsPage() {
  const { contracts, addContract, updateContract, deleteContract } = useContracts();
  const [name, setName] = useState("");
  const [type, setType] = useState<ShareType>("percent");
  const [valueText, setValueText] = useState("");
  const [active, setActive] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ContractErrors>({});

  function reset() { setName(""); setType("percent"); setValueText(""); setActive(true); setEditingId(null); setErrors({}); }

  function startEdit(c: Contract) {
    setName(c.name); setType(c.patientShareType); setValueText(String(c.patientShareValue)); setActive(c.active); setEditingId(c.id); setErrors({});
  }

  function handleSave() {
    const d = { name: name.trim(), patientShareType: type, patientShareValue: valueText.trim() === "" ? NaN : Number(valueText), active };
    const e = validateContract(d, contracts, editingId ?? undefined);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (editingId) updateContract(editingId, d); else addContract(d);
    reset();
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">التعاقدات</h1>
        <p className="text-sm text-slate-500 mt-0.5">قواعد تقسيم المستحق بين المريض وجهة التعاقد — تُستخدم تلقائيًا في الحساب المالي بالاستقبال</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-3">{editingId ? "تعديل تعاقد" : "إضافة تعاقد"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className={labelClass} htmlFor="ct-name">اسم التعاقد *</label>
            <input id="ct-name" className={`${inputClass} ${errors.name ? errClass : ""}`} value={name} onChange={(e) => setName(e.target.value)} />
            {errors.name && <p className="text-xs text-red-600 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label className={labelClass} htmlFor="ct-type">حصة المريض بـ</label>
            <select id="ct-type" className={inputClass} value={type} onChange={(e) => setType(e.target.value as ShareType)}>
              {(Object.keys(SHARE_TYPE_LABELS) as ShareType[]).map((k) => <option key={k} value={k}>{SHARE_TYPE_LABELS[k]}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="ct-value">{type === "percent" ? "نسبة المريض %" : "قيمة المريض لكل خدمة"} *</label>
            <input id="ct-value" className={`${inputClass} ${errors.patientShareValue ? errClass : ""}`} dir="ltr" inputMode="decimal" value={valueText} onChange={(e) => setValueText(e.target.value)} placeholder={type === "percent" ? "مثال: 20" : "مثال: 50"} />
            {errors.patientShareValue && <p className="text-xs text-red-600 mt-1">{errors.patientShareValue}</p>}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 mt-3"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />تعاقد فعّال (يظهر في الاستقبال)</label>
        <p className="text-xs text-slate-400 mt-2">حصة التعاقد = المستحق − حصة المريض. عند القيمة: إن زادت عن مستحق الخدمة يتحمل المريض مستحق الخدمة كاملًا.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={handleSave} className="flex items-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}{editingId ? "حفظ التعديل" : "إضافة"}
          </button>
          {editingId && <button type="button" onClick={reset} className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl"><X className="w-4 h-4" />إلغاء</button>}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-3">قائمة التعاقدات ({contracts.length})</h2>
        {contracts.length === 0 && <p className="text-sm text-slate-400 py-6 text-center">لا توجد تعاقدات بعد — بدون تعاقد يتحمل المريض كامل المستحق (كاش).</p>}
        <div className="flex flex-col divide-y divide-slate-50">
          {contracts.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className={c.active ? "" : "opacity-50"}>
                <div className="text-sm font-medium text-slate-800">{c.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">{describe(c)}</div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={c.active} onChange={(e) => updateContract(c.id, { active: e.target.checked })} />فعّال</label>
                <button type="button" aria-label="تعديل" title="تعديل" onClick={() => startEdit(c)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><Pencil className="w-4 h-4" /></button>
                <button type="button" aria-label="حذف" title="حذف" onClick={() => { if (window.confirm(`حذف التعاقد «${c.name}»؟ الزيارات المسجلة سابقًا تحتفظ بشروطه وقت تسجيلها.`)) { deleteContract(c.id); if (editingId === c.id) reset(); } }} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

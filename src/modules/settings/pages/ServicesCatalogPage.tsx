import { useMemo, useState } from "react";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useServicesCatalog } from "../../../shared/context/ServicesCatalogContext";
import { useReceptionData } from "../../reception/context/ReceptionDataContext";
import {
  EMPTY_DRAFT, PRICE_NATURE_LABELS, averagePrice, formatMoney, nextServiceCode, validateService,
  type CatalogService, type PriceNature, type ServiceDraft, type ServiceErrors,
} from "../../../shared/data/servicesCatalog";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const errClass = "border-red-300 focus:ring-red-100 focus:border-red-300";
const labelClass = "block text-xs font-medium text-slate-500 mb-1";

/**
 * «الخدمات والأسعار»: دليل الخدمات الذي تُنشأ فيه الخدمات بأسعارها (والفئات السعرية)،
 * ويُستخدم لاحقًا كمصدر لاختيار الخدمات في شاشة الاستقبال.
 */
export default function ServicesCatalogPage() {
  const { services, categories, addService, updateService, deleteService, setCategoryPrice, addCategory, deleteCategory } = useServicesCatalog();
  const { doctors } = useReceptionData();

  // ===== الفلاتر =====
  const [fName, setFName] = useState("");
  const [fCode, setFCode] = useState("");
  const [fSpecialty, setFSpecialty] = useState("");
  const [fCategory, setFCategory] = useState("");
  const [fStatus, setFStatus] = useState<"all" | "active" | "inactive">("all");

  // ===== النموذج (إضافة / تعديل) =====
  const [draft, setDraft] = useState<ServiceDraft>({ ...EMPTY_DRAFT, code: nextServiceCode(services) });
  const [priceText, setPriceText] = useState("");
  const [vatText, setVatText] = useState("0");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ServiceErrors>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newCat, setNewCat] = useState("");

  const specialtyOptions = useMemo(
    () => Array.from(new Set([...doctors.map((d) => d.specialty), ...services.map((s) => s.specialty)].filter(Boolean))),
    [doctors, services],
  );
  const categoryOptions = useMemo(() => Array.from(new Set(services.map((s) => s.category).filter(Boolean))), [services]);

  const filtered = services.filter((s) => {
    if (fName && !s.name.toLowerCase().includes(fName.trim().toLowerCase())) return false;
    if (fCode && !s.code.toLowerCase().includes(fCode.trim().toLowerCase())) return false;
    if (fSpecialty && s.specialty !== fSpecialty) return false;
    if (fCategory && s.category !== fCategory) return false;
    if (fStatus === "active" && !s.active) return false;
    if (fStatus === "inactive" && s.active) return false;
    return true;
  });
  const selected = services.find((s) => s.id === selectedId) ?? null;

  function resetForm(nextList = services) {
    setDraft({ ...EMPTY_DRAFT, code: nextServiceCode(nextList) });
    setPriceText(""); setVatText("0"); setEditingId(null); setErrors({});
  }

  function startEdit(s: CatalogService) {
    const { id: _id, createdAt: _c, categoryPrices: _p, ...rest } = s;
    void _id; void _c; void _p;
    setDraft(rest); setPriceText(String(s.basePrice)); setVatText(String(s.vatPct));
    setEditingId(s.id); setErrors({}); setSelectedId(s.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleSave() {
    const d: ServiceDraft = {
      ...draft, code: draft.code.trim(), name: draft.name.trim(), specialty: draft.specialty.trim(), category: draft.category.trim(), egsCode: draft.egsCode.trim(),
      basePrice: priceText.trim() === "" ? NaN : Number(priceText), vatPct: vatText.trim() === "" ? 0 : Number(vatText),
    };
    const e = validateService(d, services, editingId ?? undefined);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (editingId) { updateService(editingId, d); resetForm(); }
    else { const s = addService(d); setSelectedId(s.id); resetForm([s, ...services]); }
  }

  function handleDelete(s: CatalogService) {
    if (!window.confirm(`حذف الخدمة «${s.name}» من الدليل؟`)) return;
    deleteService(s.id);
    if (selectedId === s.id) setSelectedId(null);
    if (editingId === s.id) resetForm();
  }

  const set = <K extends keyof ServiceDraft>(k: K, v: ServiceDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">الخدمات والأسعار</h1>
        <p className="text-sm text-slate-500 mt-0.5">دليل الخدمات الطبية وأسعارها — المصدر الذي تُختار منه الخدمات في شاشة الاستقبال</p>
      </div>

      {/* ===== إضافة / تعديل خدمة ===== */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-3">{editingId ? "تعديل خدمة" : "إضافة خدمة جديدة"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass} htmlFor="sv-code">كود الخدمة *</label>
            <input id="sv-code" className={`${inputClass} ${errors.code ? errClass : ""}`} dir="ltr" value={draft.code} onChange={(e) => set("code", e.target.value)} />
            {errors.code && <p className="text-xs text-red-600 mt-1">{errors.code}</p>}
          </div>
          <div className="lg:col-span-2">
            <label className={labelClass} htmlFor="sv-name">اسم الخدمة *</label>
            <input id="sv-name" className={`${inputClass} ${errors.name ? errClass : ""}`} value={draft.name} onChange={(e) => set("name", e.target.value)} />
            {errors.name && <p className="text-xs text-red-600 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-price">السعر الأساسي *</label>
            <input id="sv-price" className={`${inputClass} ${errors.basePrice ? errClass : ""}`} dir="ltr" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} placeholder="0.00" />
            {errors.basePrice && <p className="text-xs text-red-600 mt-1">{errors.basePrice}</p>}
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-specialty">التخصص</label>
            <input id="sv-specialty" list="sv-specialties" className={inputClass} value={draft.specialty} onChange={(e) => set("specialty", e.target.value)} />
            <datalist id="sv-specialties">{specialtyOptions.map((o) => <option key={o} value={o} />)}</datalist>
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-category">التصنيف</label>
            <input id="sv-category" list="sv-categories" className={inputClass} value={draft.category} onChange={(e) => set("category", e.target.value)} />
            <datalist id="sv-categories">{categoryOptions.map((o) => <option key={o} value={o} />)}</datalist>
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-vat">VAT %</label>
            <input id="sv-vat" className={`${inputClass} ${errors.vatPct ? errClass : ""}`} dir="ltr" inputMode="decimal" value={vatText} onChange={(e) => setVatText(e.target.value)} />
            {errors.vatPct && <p className="text-xs text-red-600 mt-1">{errors.vatPct}</p>}
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-nature">طبيعة السعر</label>
            <select id="sv-nature" className={inputClass} value={draft.priceNature} onChange={(e) => set("priceNature", e.target.value as PriceNature)}>
              {(Object.keys(PRICE_NATURE_LABELS) as PriceNature[]).map((k) => <option key={k} value={k}>{PRICE_NATURE_LABELS[k]}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="sv-egs">EGS Code</label>
            <input id="sv-egs" className={inputClass} dir="ltr" value={draft.egsCode} onChange={(e) => set("egsCode", e.target.value)} />
          </div>
          <div className="flex items-end gap-5 pb-2 lg:col-span-3">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.isConsultation} onChange={(e) => set("isConsultation", e.target.checked)} />كشف / استشارة</label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} />متاحة / فعالة</label>
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={handleSave} className="flex items-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}{editingId ? "حفظ التعديل" : "إضافة الخدمة"}
          </button>
          {editingId && (
            <button type="button" onClick={() => resetForm()} className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
              <X className="w-4 h-4" />إلغاء
            </button>
          )}
        </div>
      </div>

      {/* ===== الفلاتر ===== */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><label className={labelClass} htmlFor="sf-name">اسم الخدمة</label><input id="sf-name" className={inputClass} value={fName} onChange={(e) => setFName(e.target.value)} /></div>
          <div><label className={labelClass} htmlFor="sf-code">كود الخدمة</label><input id="sf-code" className={inputClass} dir="ltr" value={fCode} onChange={(e) => setFCode(e.target.value)} /></div>
          <div><label className={labelClass} htmlFor="sf-spec">التخصص</label>
            <select id="sf-spec" className={inputClass} value={fSpecialty} onChange={(e) => setFSpecialty(e.target.value)}><option value="">الكل</option>{specialtyOptions.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
          <div><label className={labelClass} htmlFor="sf-cat">التصنيف</label>
            <select id="sf-cat" className={inputClass} value={fCategory} onChange={(e) => setFCategory(e.target.value)}><option value="">الكل</option>{categoryOptions.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
          <div><label className={labelClass} htmlFor="sf-status">الحالة</label>
            <select id="sf-status" className={inputClass} value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)}>
              <option value="all">الكل</option><option value="active">متاحة / فعالة</option><option value="inactive">غير فعالة</option></select></div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px] items-start">
        {/* ===== جدول الخدمات ===== */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-amber-50 text-slate-700">
                <tr className="text-right">
                  <th className="px-3 py-2.5 font-semibold">متاحة</th><th className="px-3 py-2.5 font-semibold">الكود</th><th className="px-3 py-2.5 font-semibold">اسم الخدمة</th>
                  <th className="px-3 py-2.5 font-semibold">السعر الأساسي</th><th className="px-3 py-2.5 font-semibold">VAT %</th><th className="px-3 py-2.5 font-semibold">طبيعة السعر</th>
                  <th className="px-3 py-2.5 font-semibold">كشف / استشارة</th><th className="px-3 py-2.5 font-semibold">التخصص</th><th className="px-3 py-2.5 font-semibold">التصنيف</th>
                  <th className="px-3 py-2.5 font-semibold">EGS Code</th><th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 && (
                  <tr><td colSpan={11} className="px-3 py-10 text-center text-slate-400">{services.length === 0 ? "لا توجد خدمات بعد — أضف أول خدمة من النموذج أعلاه" : "لا توجد خدمات مطابقة للفلاتر"}</td></tr>
                )}
                {filtered.map((s) => (
                  <tr key={s.id} onClick={() => setSelectedId(s.id)} className={`cursor-pointer ${selectedId === s.id ? "bg-sky-50" : "hover:bg-slate-50"} ${s.active ? "" : "text-slate-400"}`}>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label="متاحة / فعالة" checked={s.active} onChange={(e) => updateService(s.id, { active: e.target.checked })} />
                    </td>
                    <td className="px-3 py-2 font-mono" dir="ltr">{s.code}</td>
                    <td className="px-3 py-2 font-medium">{s.name}</td>
                    <td className="px-3 py-2 tabular-nums" dir="ltr">{formatMoney(s.basePrice)}</td>
                    <td className="px-3 py-2 tabular-nums" dir="ltr">{s.vatPct}</td>
                    <td className="px-3 py-2">{PRICE_NATURE_LABELS[s.priceNature]}</td>
                    <td className="px-3 py-2">{s.isConsultation ? "✓" : ""}</td>
                    <td className="px-3 py-2">{s.specialty}</td>
                    <td className="px-3 py-2">{s.category}</td>
                    <td className="px-3 py-2 font-mono text-xs" dir="ltr">{s.egsCode}</td>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1">
                        <button type="button" aria-label="تعديل" title="تعديل" onClick={() => startEdit(s)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><Pencil className="w-4 h-4" /></button>
                        <button type="button" aria-label="حذف" title="حذف" onClick={() => handleDelete(s)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 py-2.5 border-t border-slate-100 bg-slate-50 text-xs text-slate-600">
            <span>عدد الخدمات: <b dir="ltr">{filtered.length} / {services.length}</b></span>
            <span>متوسط السعر: <b dir="ltr">{formatMoney(averagePrice(filtered))}</b></span>
          </div>
        </div>

        {/* ===== الفئات السعرية للخدمة المحددة ===== */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3">
          <h2 className="font-semibold text-slate-800">الفئات السعرية</h2>
          <div className="flex gap-2">
            <input className={inputClass} placeholder="فئة جديدة (مثال: عميل عادي)" value={newCat} onChange={(e) => setNewCat(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (addCategory(newCat)) setNewCat(""); } }} />
            <button type="button" aria-label="إضافة فئة سعرية" onClick={() => { if (addCategory(newCat)) setNewCat(""); }} className="bg-primary-700 hover:bg-primary-800 text-white rounded-xl px-3 shrink-0"><Plus className="w-4 h-4" /></button>
          </div>
          {categories.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد فئات سعرية. بدونها تُستخدم السعر الأساسي لكل الخدمات.</p>
          ) : !selected ? (
            <p className="text-xs text-slate-400">اختر خدمة من الجدول لعرض أسعارها حسب الفئة.</p>
          ) : (
            <div>
              <p className="text-xs text-slate-500 mb-2">{selected.name} — السعر الأساسي <b dir="ltr">{formatMoney(selected.basePrice)}</b></p>
              <table className="w-full text-sm">
                <thead className="bg-amber-50 text-slate-700"><tr className="text-right"><th className="px-2 py-2 font-semibold">الفئة السعرية</th><th className="px-2 py-2 font-semibold">السعر</th><th /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((c) => (
                    <tr key={c.id}>
                      <td className="px-2 py-1.5">{c.name}</td>
                      <td className="px-2 py-1.5">
                        <input key={`${selected.id}-${c.id}-${selected.categoryPrices[c.id] ?? ""}`} className={`${inputClass} !py-1`} dir="ltr" inputMode="decimal" placeholder={formatMoney(selected.basePrice)}
                          defaultValue={selected.categoryPrices[c.id] ?? ""}
                          onBlur={(e) => {
                            const t = e.target.value.trim();
                            if (t === "") { setCategoryPrice(selected.id, c.id, null); return; }
                            const n = Number(t);
                            if (Number.isFinite(n) && n >= 0) setCategoryPrice(selected.id, c.id, n); else e.target.value = String(selected.categoryPrices[c.id] ?? "");
                          }} />
                      </td>
                      <td className="px-1"><button type="button" aria-label="حذف الفئة" title="حذف الفئة" onClick={() => { if (window.confirm(`حذف الفئة السعرية «${c.name}» وأسعارها؟`)) deleteCategory(c.id); }} className="p-1 rounded-lg hover:bg-red-50 text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-slate-400 mt-2">الخانة الفارغة = يُستخدم السعر الأساسي.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

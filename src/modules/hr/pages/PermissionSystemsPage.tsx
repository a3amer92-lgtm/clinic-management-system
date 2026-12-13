import { useCallback, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { tdClass, thClass } from "../components/ledgerStyles";
import {
  clearSelectedPermissionSystem, cleanPermissionSystemName, getSelectedPermissionSystemId, listPermissionSystems,
  newPermissionSystemId, savePermissionSystems, saveSelectedPermissionSystem, validatePermissionSystemName,
  type PermissionSystem,
} from "../services/permissionSystemsStore";

const checkClass = "h-[18px] w-[18px] rounded accent-primary-700 cursor-pointer";
/** حقل داخل خلية الجدول: يبدو كنص عادي ويظهر إطاره عند المرور أو التركيز. */
const cellInput =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 " +
  "hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 " +
  "dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800";
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);

type Draft = { name?: string; count?: string };

/**
 * أنظمة الاستئذان: قائمة قابلة للتعديل والإضافة والحذف، واعتماد نظام واحد فقط.
 * كل تغيير يُحفظ فوراً ويُحمَّل تلقائياً عند فتح الشاشة.
 */
export default function PermissionSystemsPage() {
  const [systems, setSystems] = useState<PermissionSystem[]>(listPermissionSystems);
  const [selectedId, setSelectedId] = useState<string | null>(getSelectedPermissionSystemId);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [newName, setNewName] = useState("");
  const [newCount, setNewCount] = useState("0");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  /** يمنع حفظ التعديل عند الخروج من الحقل بعد Escape (التراجع). */
  const skipBlur = useRef(false);
  const newNameRef = useRef<HTMLInputElement>(null);
  // زر «إضافة» في الهيدر يضع المؤشر في صف إضافة نظام جديد (يُسجَّل طالما الشاشة ظاهرة فقط).
  const focusAdd = useCallback(() => { newNameRef.current?.scrollIntoView({ block: "nearest" }); newNameRef.current?.focus(); }, []);
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: focusAdd, shortcut: "Alt+N" }], [focusAdd]);
  useHeaderShortcuts({ add: focusAdd });

  const err = (text: string) => setNotice({ tone: "err", text });
  const ok = (text: string) => setNotice({ tone: "ok", text });
  const setDraft = (id: string, p: Draft) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...p } }));
  const dropDraft = (id: string, key: keyof Draft) =>
    setDrafts((d) => { const { [key]: _drop, ...rest } = d[id] ?? {}; return { ...d, [id]: rest }; });

  /** حفظ القائمة ثم تحديث الشاشة. عند الفشل تبقى الحالة السابقة. */
  function commit(next: PermissionSystem[]): boolean {
    if (!savePermissionSystems(next)) { err("تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتم التغيير."); return false; }
    setSystems(next);
    return true;
  }

  /** اعتماد نظام جديد يستبدل السابق. إعادة النقر على المعتمد لا تُلغيه (يجب أن يبقى الموظف مرتبطاً بنظام واحد). */
  function choose(id: string) {
    if (id === selectedId) return;
    if (!saveSelectedPermissionSystem(id)) { err("تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتغير النظام المعتمد."); return; }
    setSelectedId(id);
    ok(`تم اعتماد النظام: ${systems.find((s) => s.id === id)?.name}`);
  }

  function commitName(s: PermissionSystem) {
    if (skipBlur.current) { skipBlur.current = false; return; }
    const draft = drafts[s.id]?.name;
    if (draft === undefined) return;
    dropDraft(s.id, "name");
    const clean = cleanPermissionSystemName(draft);
    if (clean === s.name) return;
    const e = validatePermissionSystemName(systems, draft, s.id);
    if (e) { err(e); return; }
    if (commit(systems.map((x) => (x.id === s.id ? { ...x, name: clean } : x)))) ok("تم تعديل اسم النظام.");
  }

  function commitCount(s: PermissionSystem) {
    if (skipBlur.current) { skipBlur.current = false; return; }
    const draft = drafts[s.id]?.count;
    if (draft === undefined) return;
    dropDraft(s.id, "count");
    const n = draft.trim() === "" ? NaN : parseInt(draft, 10);
    if (!Number.isFinite(n) || n < 0) { err("أدخل عدد أذونات صحيحاً (0 أو أكثر)."); return; }
    if (n === s.monthlyCount) return;
    if (commit(systems.map((x) => (x.id === s.id ? { ...x, monthlyCount: n } : x)))) ok("تم تعديل عدد الأذونات.");
  }

  function addNew() {
    const e = validatePermissionSystemName(systems, newName);
    if (e) { err(e); return; }
    const n = newCount.trim() === "" ? 0 : parseInt(newCount, 10);
    const item: PermissionSystem = { id: newPermissionSystemId(), name: cleanPermissionSystemName(newName), monthlyCount: n };
    if (commit([...systems, item])) { setNewName(""); setNewCount("0"); ok(`تمت إضافة النظام: ${item.name}`); }
  }

  /** حذف نظام. حذف النظام المعتمد يُلغي اعتماده (لا يبقى معتمداً نظام محذوف). */
  function remove(s: PermissionSystem) {
    setConfirmId(null);
    if (!commit(systems.filter((x) => x.id !== s.id))) return;
    if (s.id === selectedId) { clearSelectedPermissionSystem(); setSelectedId(null); ok(`تم حذف النظام «${s.name}» وكان معتمداً، فلا يوجد نظام معتمد الآن. اختر نظاماً آخر.`); }
    else ok(`تم حذف النظام: ${s.name}`);
  }

  const onKey = (revert: () => void) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
    if (e.key === "Escape") { skipBlur.current = true; revert(); e.currentTarget.blur(); skipBlur.current = false; }
  };

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <div role={notice.tone === "err" ? "alert" : "status"} className={`max-w-3xl rounded-xl border px-3 py-2 text-sm ${notice.tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>
          {notice.text}
        </div>
      )}

      <section aria-label="أنظمة الاستئذان" className="w-full max-w-3xl overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${thClass} w-24`}>الاختيار</th>
              <th scope="col" className={thClass}>
                اسم نظام الاستئذان
                <span className="mt-0.5 block text-[11px] font-normal text-blue-200">الحد الأدنى للإذن نصف ساعة</span>
              </th>
              <th scope="col" className={`${thClass} w-44`}>عدد الأذونات شهرياً</th>
              <th scope="col" className={`${thClass} w-44`}><span className="sr-only">إجراءات</span></th>
            </tr>
          </thead>
          <tbody>
            {systems.map((s) => {
              const isSel = s.id === selectedId;
              return (
                <tr key={s.id} data-selected={isSel || undefined}
                  className={`border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                    <input type="checkbox" className={checkClass} checked={isSel} aria-label={`اعتماد: ${s.name}`}
                      onChange={(e) => { if (e.target.checked) choose(s.id); }} />
                  </td>
                  <td className={`${tdClass} p-1`}>
                    <input className={`${cellInput} ${isSel ? "font-bold" : "font-medium"}`} aria-label={`اسم النظام ${s.name}`}
                      value={drafts[s.id]?.name ?? s.name}
                      onChange={(e) => setDraft(s.id, { name: e.target.value })} onBlur={() => commitName(s)}
                      onKeyDown={onKey(() => dropDraft(s.id, "name"))} />
                  </td>
                  <td className={`${tdClass} p-1`}>
                    <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="numeric" aria-label={`عدد الأذونات شهرياً ${s.name}`}
                      value={drafts[s.id]?.count ?? String(s.monthlyCount)}
                      onChange={(e) => setDraft(s.id, { count: digits(e.target.value) })} onBlur={() => commitCount(s)}
                      onKeyDown={onKey(() => dropDraft(s.id, "count"))} />
                  </td>
                  <td className={`${tdClass} text-center`}>
                    {confirmId === s.id ? (
                      <span className="inline-flex items-center gap-1">
                        <Button variant="danger" size="sm" className="whitespace-nowrap" onClick={() => remove(s)}>تأكيد الحذف</Button>
                        <button type="button" onClick={() => setConfirmId(null)} aria-label="تراجع عن الحذف" title="تراجع"
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">✕</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirmId(s.id)} aria-label={`حذف النظام ${s.name}`} title="حذف"
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-800">
                        <Trash2 aria-hidden="true" className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}

            {systems.length === 0 && (
              <tr><td colSpan={4} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">لا توجد أنظمة. أضف نظاماً جديداً من الصف الأخير.</td></tr>
            )}

            {/* صف الإضافة: اسم + عدد ثم زر «إضافة» (أو Enter) */}
            <tr className="border-y border-slate-200/80 bg-slate-50/60 dark:border-slate-700/70 dark:bg-slate-800/30">
              <td className={`${tdClass} text-center`}><span aria-hidden="true" className="text-slate-300 dark:text-slate-600">—</span></td>
              <td className={`${tdClass} p-1`}>
                <input ref={newNameRef} className={`${cellInput} border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800`} placeholder="اسم نظام جديد" aria-label="اسم نظام جديد" value={newName}
                  onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNew(); } }} />
              </td>
              <td className={`${tdClass} p-1`}>
                <input className={`${cellInput} border-slate-200 bg-white text-center font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800`} dir="ltr" inputMode="numeric" aria-label="عدد الأذونات شهرياً للنظام الجديد"
                  value={newCount} onChange={(e) => setNewCount(digits(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNew(); } }} />
              </td>
              <td className={`${tdClass} text-center`}>
                <Button size="sm" icon={<Plus aria-hidden="true" className="w-4 h-4" />} onClick={addNew}>إضافة</Button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}

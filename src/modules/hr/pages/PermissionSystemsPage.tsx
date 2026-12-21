import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { tdClass, thClass } from "../components/ledgerStyles";
import {
  clearSelectedPermissionSystem, cleanPermissionHours, cleanPermissionSystemName, getSelectedPermissionSystemId, listPermissionSystems,
  newPermissionSystemId, savePermissionSystems, saveSelectedPermissionSystem, validatePermissionSystemName,
  type PermissionSystem,
} from "../services/permissionSystemsStore";

// نفس أنماط شاشة أنظمة الإجازات (LeaveSystemsPage) حرفياً.
const checkClass = "h-[18px] w-[18px] rounded accent-primary-700 cursor-pointer disabled:cursor-default disabled:opacity-40";
const cellInput =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 " +
  "hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 " +
  "group-data-[inactive]:text-slate-400 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800 dark:group-data-[inactive]:text-slate-500";
const viewOnly = " read-only:cursor-default read-only:hover:border-transparent read-only:focus:border-transparent read-only:focus:bg-transparent read-only:focus:ring-0";
const panelClass = "min-w-0 min-h-[60vh] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);
/** ساعات الإذن: أرقام مع نقطة عشرية واحدة (مثل 0.5). */
const decimals = (v: string) => v.replace(/[^\d.]/g, "").replace(/^(\d*\.?\d*).*$/, "$1").slice(0, 5);

type Draft = { name?: string; count?: string; hours?: string };

/**
 * أنظمة الاستئذان: قائمة قابلة للتعديل والإضافة والحذف، واعتماد نظام واحد فقط.
 * كل تغيير يُحفظ فوراً ويُحمَّل تلقائياً عند فتح الشاشة.
 */
export default function PermissionSystemsPage() {
  const [systems, setSystems] = useState<PermissionSystem[]>(listPermissionSystems);
  const [selectedId, setSelectedId] = useState<string | null>(getSelectedPermissionSystemId);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [newName, setNewName] = useState("");
  const [newCount, setNewCount] = useState("");
  const [newHours, setNewHours] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  /** الصف المفتوح للتعديل؛ يُفتح من قائمة الصف كما في أنظمة الإجازات. */
  const [editingId, setEditingId] = useState<string | null>(null);

  /** يمنع حفظ التعديل عند الخروج من الحقل بعد Escape (التراجع). */
  const skipBlur = useRef(false);
  const newNameRef = useRef<HTMLInputElement>(null);
  // زر «إضافة» في الهيدر يضع المؤشر في صف إضافة نظام جديد (يُسجَّل طالما الشاشة ظاهرة فقط).
  const focusAdd = useCallback(() => { newNameRef.current?.scrollIntoView({ block: "nearest" }); newNameRef.current?.focus(); }, []);
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: focusAdd, shortcut: "Alt+N" }], [focusAdd]);
  useHeaderShortcuts({ add: focusAdd });

  const err = setNotice;
  const { menu, rowProps, closeMenu } = useRowContextMenu<PermissionSystem>();
  useEffect(() => {
    const row = document.querySelector("tr[data-permission-editing]");
    if (row && !row.contains(document.activeElement)) row.querySelector<HTMLInputElement>("input[data-name]")?.focus();
  }, [editingId]);
  const setDraft = (id: string, p: Draft) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...p } }));
  const dropDraft = (id: string, key: keyof Draft) =>
    setDrafts((d) => { const { [key]: _drop, ...rest } = d[id] ?? {}; return { ...d, [id]: rest }; });

  /** حفظ القائمة ثم تحديث الشاشة. عند الفشل تبقى الحالة السابقة. */
  function commit(next: PermissionSystem[]): boolean {
    if (!savePermissionSystems(next)) { err("تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتم التغيير."); return false; }
    setSystems(next);
    setNotice(null);
    return true;
  }

  /** اعتماد نظام جديد يستبدل السابق. إعادة النقر على المعتمد لا تُلغيه (يجب أن يبقى الموظف مرتبطاً بنظام واحد). */
  function choose(id: string) {
    if (id === selectedId) return;
    if (!saveSelectedPermissionSystem(id)) { err("تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتغير النظام المعتمد."); return; }
    setSelectedId(id);
    setNotice(null);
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
    commit(systems.map((x) => (x.id === s.id ? { ...x, name: clean } : x)));
  }

  function commitCount(s: PermissionSystem) {
    if (skipBlur.current) { skipBlur.current = false; return; }
    const draft = drafts[s.id]?.count;
    if (draft === undefined) return;
    dropDraft(s.id, "count");
    const n = draft.trim() === "" ? NaN : parseInt(draft, 10);
    if (!Number.isFinite(n) || n < 0) { err("أدخل عدد أذونات صحيحاً (0 أو أكثر)."); return; }
    if (n === s.monthlyCount) return;
    commit(systems.map((x) => (x.id === s.id ? { ...x, monthlyCount: n } : x)));
  }

  function commitHours(s: PermissionSystem) {
    if (skipBlur.current) { skipBlur.current = false; return; }
    const draft = drafts[s.id]?.hours;
    if (draft === undefined) return;
    dropDraft(s.id, "hours");
    const h = cleanPermissionHours(draft);
    if (h === undefined) { err("أدخل عدد ساعات صحيحاً للإذن الواحد (من 0 إلى 24)."); return; }
    if (h === s.permissionHours) return;
    commit(systems.map((x) => (x.id === s.id ? { ...x, permissionHours: h } : x)));
  }

  function addNew() {
    const e = validatePermissionSystemName(systems, newName);
    if (e) { err(e); return; }
    const h = cleanPermissionHours(newHours);
    if (h === undefined) { err("أدخل عدد ساعات الإذن الواحد للنظام الجديد (من 0 إلى 24)."); return; }
    const n = newCount.trim() === "" ? 0 : parseInt(newCount, 10);
    const item: PermissionSystem = { id: newPermissionSystemId(), name: cleanPermissionSystemName(newName), monthlyCount: n, permissionHours: h };
    if (commit([...systems, item])) { setNewName(""); setNewCount(""); setNewHours(""); }
  }

  /** حذف نظام بعد التأكيد. حذف النظام المعتمد يُلغي اعتماده. */
  function remove(s: PermissionSystem) {
    const warn = s.id === selectedId ? "\nهذا هو النظام المعتمد، ولن يبقى نظام معتمد بعد حذفه." : "";
    if (!window.confirm(`حذف نظام الأذونات «${s.name}»؟${warn}`)) return;
    if (!commit(systems.filter((x) => x.id !== s.id))) return;
    if (s.id === selectedId) { clearSelectedPermissionSystem(); setSelectedId(null); }
  }

  /** Enter يحفظ (بمغادرة الحقل)، وEsc يتراجع؛ وكلاهما يغلق وضع التعديل. */
  function onRowKey(e: KeyboardEvent<HTMLTableRowElement>, id: string) {
    const row = e.currentTarget;
    if (e.key === "Escape") { skipBlur.current = true; setDrafts((d) => ({ ...d, [id]: {} })); row.focus(); skipBlur.current = false; }
    else if (e.key === "Enter") row.focus();
    else return;
    setEditingId(null);
  }
  const onNewKey = (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === "Enter") { e.preventDefault(); addNew(); }
    else if (e.key === "Escape") { setNewName(""); setNewCount(""); setNewHours(""); setNotice(null); }
  };

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          {notice}
        </div>
      )}

      <section aria-label="أنظمة الأذونات" className={`${panelClass} w-full`}>
        <table className="w-full min-w-[760px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-16`}>الاختيار</th>
              <th scope="col" className={`${thClass} min-w-48`}>
                اسم نظام الأذونات <span className="text-xs font-normal text-blue-200">(الحد الأدنى للإذن نصف ساعة)</span>
              </th>
              <th scope="col" className={`${thClass} w-32`}>عدد الأذونات شهرياً</th>
              <th scope="col" className={`${thClass} w-40`}>عدد ساعات الإذن الواحد</th>
            </tr>
          </thead>
          <tbody>
            {systems.map((s) => {
              const isSel = s.id === selectedId;
              const editing = s.id === editingId;
              const props = rowProps(s);
              return (
                <tr key={s.id} {...props} tabIndex={0} aria-selected={isSel} data-permission-editing={editing || undefined}
                  onKeyDown={(e) => (editing ? onRowKey(e, s.id) : props.onKeyDown(e))}
                  onBlur={(e) => {
                    const row = e.currentTarget;
                    window.setTimeout(() => { if (!row.contains(document.activeElement)) setEditingId((id) => (id === s.id ? null : id)); });
                  }}
                  className={`group border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                    <input type="checkbox" className={checkClass} checked={isSel} aria-label={`اعتماد: ${s.name}`}
                      onChange={(e) => { if (e.target.checked) choose(s.id); }} />
                  </td>
                  <td className={`${tdClass} p-1`}>
                    <input data-name readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center font-semibold${viewOnly}`} aria-label={`اسم النظام ${s.name}`}
                      value={drafts[s.id]?.name ?? s.name} onChange={(e) => setDraft(s.id, { name: e.target.value })} onBlur={() => commitName(s)} />
                  </td>
                  <td className={`${tdClass} p-1`}>
                    <input readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center font-semibold tabular-nums${viewOnly}`} dir="ltr" inputMode="numeric" aria-label={`عدد الأذونات شهرياً ${s.name}`}
                      value={drafts[s.id]?.count ?? String(s.monthlyCount)} onChange={(e) => setDraft(s.id, { count: digits(e.target.value) })} onBlur={() => commitCount(s)} />
                  </td>
                  <td className={`${tdClass} p-1`}>
                    {/* الأنظمة القديمة التي لم تُحدَّد ساعاتها تظهر فارغة (يبقى رصيدها من اسمها حتى تُدخل القيمة). */}
                    <input readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center font-semibold tabular-nums${viewOnly}`} dir="ltr" inputMode="decimal" placeholder="—" aria-label={`عدد ساعات الإذن الواحد ${s.name}`}
                      value={drafts[s.id]?.hours ?? (s.permissionHours === undefined ? "" : String(s.permissionHours))} onChange={(e) => setDraft(s.id, { hours: decimals(e.target.value) })} onBlur={() => commitHours(s)} />
                  </td>
                </tr>
              );
            })}

            {/* الصف الفارغ الأخير للإضافة: يُحفظ بـ Enter أو بمغادرة الصف. */}
            <tr onKeyDown={onNewKey}
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && (newName.trim() || newCount || newHours)) addNew(); }}
              className="group border-y border-slate-200/80 bg-white dark:border-slate-700/70 dark:bg-slate-900">
              <td className={`${tdClass} text-center`}><input type="checkbox" className={checkClass} checked={false} disabled readOnly aria-label="اعتماد — صف جديد" /></td>
              <td className={`${tdClass} p-1`}>
                <input ref={newNameRef} className={`${cellInput} text-center font-semibold`} aria-label="اسم نظام جديد" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </td>
              <td className={`${tdClass} p-1`}>
                <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="numeric" aria-label="عدد الأذونات شهرياً للنظام الجديد"
                  value={newCount} onChange={(e) => setNewCount(digits(e.target.value))} />
              </td>
              <td className={`${tdClass} p-1`}>
                <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="decimal" aria-label="عدد ساعات الإذن الواحد للنظام الجديد"
                  value={newHours} onChange={(e) => setNewHours(decimals(e.target.value))} />
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      {menu && (
        <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات ${menu.item.name}`} onClose={closeMenu}
          items={[{ key: "edit", label: "تعديل النظام", icon: <Pencil />, onSelect: () => setEditingId(menu.item.id) },
            { key: "delete", label: "حذف النظام", icon: <Trash2 />, danger: true, onSelect: () => remove(menu.item) }]} />
      )}
    </div>
  );
}

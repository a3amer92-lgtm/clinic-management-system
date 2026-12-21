import { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { tdClass, thClass } from "../components/ledgerStyles";
import {
  listLeaveSystems, newLeaveSystem, newLeaveSystemId, saveLeaveSystems,
  type HrLeaveSystem,
} from "../services/leaveSystemsStore";

const checkClass = "h-[18px] w-[18px] rounded accent-primary-700 cursor-pointer disabled:cursor-default disabled:opacity-40";
/** حقل داخل خلية الجدول: يبدو كنص عادي ويظهر إطاره عند المرور أو التركيز. */
const cellInput =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 " +
  "hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 " +
  "group-data-[inactive]:text-slate-400 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800 dark:group-data-[inactive]:text-slate-500";
/** صف العرض: الحقول للقراءة فقط ولا يظهر عليها إطار. */
const viewOnly = " read-only:cursor-default read-only:hover:border-transparent read-only:focus:border-transparent read-only:focus:bg-transparent read-only:focus:ring-0";
const panelClass = "min-w-0 min-h-[60vh] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
/** رقم أيام فقط: يقبل الأرقام العربية ويحوّلها، ويسمح بفاصلة عشرية واحدة. */
const decimal = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".")
    .replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

export default function LeaveSystemsPage() {
  const [systems, setSystems] = useState<HrLeaveSystem[]>(listLeaveSystems);
  const [selectedId, setSelectedId] = useState<string | null>(() => listLeaveSystems()[0]?.id ?? null);
  /** معرّف الصف الفارغ الأخير: يصبح نظاماً فعلياً عند أول إدخال فيه (بنفس العنصر فلا يضيع التركيز). */
  const [pendingId, setPendingId] = useState(newLeaveSystemId);
  const [saveFailed, setSaveFailed] = useState(false);
  /** الصف المفتوح للتعديل؛ لا يُفتح إلا من قائمة الزر الأيمن (أو أثناء إدخال نظام جديد). */
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const row = document.querySelector("tr[data-editing]");
    if (row && !row.contains(document.activeElement)) row.querySelector<HTMLInputElement>("input[data-name]")?.focus();
  }, [editingId]);

  function commit(next: HrLeaveSystem[]) {
    setSystems(next);
    setSaveFailed(!saveLeaveSystems(next));
  }
  const patch = (id: string, p: Partial<HrLeaveSystem>) => commit(systems.map((s) => (s.id === id ? { ...s, ...p } : s)));

  /** الإدخال في الصف الفارغ الأخير ينشئ نظاماً جديداً (لا يُنشأ بقيمة فارغة). */
  function patchGhost(p: Partial<Pick<HrLeaveSystem, "name" | "annualDays" | "notes">>) {
    if (!Object.values(p).some((v) => (v ?? "").trim() !== "")) return;
    commit([...systems, { ...newLeaveSystem(pendingId), ...p }]);
    setSelectedId(pendingId);
    setEditingId(pendingId);
    setPendingId(newLeaveSystemId());
  }

  const nameOf = (s: HrLeaveSystem) => s.name || "نظام جديد";
  const { menu, rowProps, closeMenu } = useRowContextMenu<HrLeaveSystem>();

  /** حذف نظام بعد التأكيد (من قائمة الصف: الزر الأيمن أو الضغط المطوّل). */
  function remove(s: HrLeaveSystem) {
    if (!window.confirm(`حذف نظام الإجازات «${nameOf(s)}»؟\nالموظفون المسجَّل لهم هذا النظام لن يُحتسب لهم رصيده.`)) return;
    const next = systems.filter((x) => x.id !== s.id);
    commit(next);
    if (s.id === selectedId) setSelectedId(next[0]?.id ?? null);
  }

  /** صف نظام فعلي. */
  const renderRow = (s: HrLeaveSystem) => {
                const isSel = s.id === selectedId;
                const editing = s.id === editingId;
                const props = rowProps(s);
                return (
                  <tr key={s.id} {...props} tabIndex={0} data-editing={editing || undefined}
                    onKeyDown={(e) => {
                      if (editing && (e.key === "Enter" || e.key === "Escape")) { e.currentTarget.focus(); setEditingId(null); }
                      else props.onKeyDown(e);
                    }}
                    onBlur={(e) => {
                      const row = e.currentTarget;
                      window.setTimeout(() => { if (!row.contains(document.activeElement)) setEditingId((id) => (id === s.id ? null : id)); });
                    }}
                    data-inactive={!s.active || undefined} aria-selected={isSel}
                    onClick={() => setSelectedId(s.id)} onFocusCapture={() => setSelectedId(s.id)}
                    className={`group border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                      ? "bg-blue-50 dark:bg-blue-950/40"
                      : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                    <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                      <input type="checkbox" className={`${checkClass} ${editing ? "" : "pointer-events-none"}`} tabIndex={editing ? 0 : -1} aria-readonly={!editing} checked={s.active} aria-label={`فعال — ${nameOf(s)}`}
                        onChange={(e) => editing && patch(s.id, { active: e.target.checked })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input data-name readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center font-semibold${viewOnly}`} value={s.name} aria-label={`اسم نظام الإجازات — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { name: e.target.value })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center font-semibold tabular-nums${viewOnly}`} dir="ltr" inputMode="decimal" value={s.annualDays}
                        aria-label={`رصيد النظام — ${nameOf(s)}`} onChange={(e) => patch(s.id, { annualDays: decimal(e.target.value) })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input readOnly={!editing} tabIndex={editing ? 0 : -1} className={`${cellInput} text-center${viewOnly}`} value={s.notes} aria-label={`سياسة النظام — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { notes: e.target.value })} />
                    </td>
                  </tr>
                );
  };

  /**
   * الصف الفارغ الأخير (للإدخال الجديد) كما في الشاشة المرجعية.
   * يُرسم داخل نفس المصفوفة وبنفس المفتاح الذي سيحمله النظام بعد إنشائه،
   * فيحتفظ React بنفس عناصر الإدخال ولا يضيع التركيز أثناء الكتابة.
   */
  const renderGhost = () => (
              <tr key={pendingId} className="group border-y border-slate-200/80 bg-white dark:border-slate-700/70 dark:bg-slate-900">
                <td className={`${tdClass} text-center`}><input type="checkbox" className={checkClass} checked disabled aria-label="فعال — صف جديد" readOnly /></td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${cellInput} text-center font-semibold`} value="" aria-label="اسم نظام الإجازات — صف جديد"
                    onChange={(e) => patchGhost({ name: e.target.value })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="decimal" value=""
                    aria-label="رصيد النظام — صف جديد" onChange={(e) => patchGhost({ annualDays: decimal(e.target.value) })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${cellInput} text-center`} value="" aria-label="سياسة النظام — صف جديد" onChange={(e) => patchGhost({ notes: e.target.value })} />
                </td>
              </tr>
  );

  return (
    <div className="flex flex-col gap-3">
      {saveFailed && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          تعذّر الحفظ (مساحة التخزين غير متاحة). آخر تعديل لم يُحفظ.
        </div>
      )}

      <section aria-label="نظام الإجازات للموظفين" className={`${panelClass} w-full`}>
        <table className="w-full min-w-[640px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-16`}>فعال</th>
              <th scope="col" className={`${thClass} w-[30%] min-w-48`}>اسم نظام الإجازات</th>
              <th scope="col" className={`${thClass} w-32`}>رصيد النظام</th>
              <th scope="col" className={`${thClass} min-w-52`}>سياسة النظام</th>
            </tr>
          </thead>
          <tbody>
            {[...systems.map(renderRow), renderGhost()]}
          </tbody>
        </table>
      </section>

      {menu && (
        <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات ${nameOf(menu.item)}`} onClose={closeMenu}
          items={[{ key: "edit", label: "تعديل النظام", icon: <Pencil />, onSelect: () => { setSelectedId(menu.item.id); setEditingId(menu.item.id); } },
            { key: "delete", label: "حذف النظام", icon: <Trash2 />, danger: true, onSelect: () => remove(menu.item) }]} />
      )}
    </div>
  );
}

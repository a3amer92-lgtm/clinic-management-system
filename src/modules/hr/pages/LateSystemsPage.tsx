import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { cellInput, tdClass, thClass } from "../components/ledgerStyles";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import {
  ROW_KEYS, SYSTEM_KEYS, listLateSystems, newLateId, saveLateSystems, validateRow, validateSystem,
  type LateFactorRow, type LateSystem, type Values,
} from "../services/lateSystemsStore";

const panelClass = "min-w-0 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const viewOnly = " read-only:cursor-default read-only:hover:border-transparent read-only:focus:border-transparent read-only:focus:bg-transparent read-only:focus:ring-0";

/**
 * كثافة ERP خاصة بهذه الشاشة فقط: تُركَّب فوق الأنماط المشتركة (ledgerStyles) دون تعديلها.
 * اللاحقة ! لازمة لتغلب على أصناف النمط المشترك المتعارضة معها.
 */
const headCell = `${thClass} px-1! py-1.5! text-[12px]! leading-4! font-semibold!`;
const bodyCell = `${tdClass} p-0.5!`;
const field = `${cellInput} h-7! px-1! text-center font-medium!`;
const textField = `${field} text-[13px]!`;
const selectField = `${field} text-[12px]!`;

/** تمييز هادئ لخلايا السماح والشرائح فقط؛ رؤوس الأعمدة كأنظمة الإجازات. */
const TINT = {
  grace: "bg-emerald-50/60 dark:bg-emerald-950/20",
  t1: "bg-slate-50 dark:bg-slate-800/50",
  t2: "bg-sky-50/60 dark:bg-sky-950/20",
  t3: "bg-violet-50/60 dark:bg-violet-950/20",
  t4: "bg-rose-50/60 dark:bg-rose-950/20",
} as const;

interface Column { key: string; label: string; hint?: string; tint?: keyof typeof TINT; options?: [string, string][] }

const toValues = (o: object, keys: readonly string[]): Values =>
  Object.fromEntries(keys.map((k) => [k, String((o as Record<string, unknown>)[k] ?? "")]));

interface RowProps {
  columns: Column[];
  values: Values;
  label: string;
  editing: boolean;
  selected?: boolean;
  isNew?: boolean;
  rowProps?: HTMLAttributes<HTMLTableRowElement>;
  onSelect?: () => void;
  /** يعيد رسالة الخطأ، أو null عند نجاح الحفظ. */
  onSave: (v: Values) => string | null;
  onDone?: () => void;
}

/** صف جدول بمسودة خاصة: يُحفظ عند Enter أو مغادرة الصف بعد التحقق، وEsc يتراجع. */
function EditableRow({ columns, values, label, editing, selected, isNew, rowProps, onSelect, onSave, onDone }: RowProps) {
  const [draft, setDraft] = useState<Values | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = draft ?? values;
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (editing && !isNew) rowRef.current?.querySelector("input")?.focus();
  }, [editing, isNew]);

  function reset() { setDraft(null); setError(null); onDone?.(); }
  function save() {
    if (!draft) { if (!isNew) reset(); return; }
    if (isNew && Object.entries(draft).every(([k, x]) => k === "method" || !x.trim())) { reset(); return; }
    const problem = onSave(draft);
    if (problem) setError(problem); else reset();
  }

  return (
    <>
      <tr ref={rowRef} {...(editing ? {} : rowProps)} tabIndex={isNew ? undefined : 0} aria-selected={selected}
        onClick={onSelect} onFocus={onSelect}
        onBlur={(e) => { if (editing && !e.currentTarget.contains(e.relatedTarget)) save(); }}
        onKeyDown={(e) => {
          if (editing && e.key === "Enter") save();
          else if (editing && e.key === "Escape") reset();
          else if (!editing) rowProps?.onKeyDown?.(e);
        }}
        className={`border-y border-slate-200/80 dark:border-slate-700/70 ${selected ? "bg-blue-50 dark:bg-blue-950/40" : "bg-white dark:bg-slate-900"}`}>
        {columns.map((c, i) => (
          <td key={c.key} className={`${bodyCell} ${c.tint ? TINT[c.tint] : ""} ${selected && i === 0 ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
            {c.options && editing ? (
              <select className={selectField} value={shown[c.key] || c.options[0][0]} aria-label={`${c.label} — ${label}`}
                onChange={(e) => { setDraft({ ...shown, [c.key]: e.target.value }); setError(null); }}>
                {c.options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
              </select>
            ) : (
              <input size={1} title={c.key === "name" ? shown[c.key] : undefined} className={`${textField} tabular-nums${viewOnly}`} readOnly={!editing} tabIndex={editing ? 0 : -1} inputMode={c.key === "name" ? "text" : "decimal"} value={c.options?.find(([v]) => v === shown[c.key])?.[1] ?? shown[c.key] ?? ""}
                aria-label={`${c.label} — ${label}`} data-new={isNew && i === 0 ? c.key : undefined}
                onChange={(e) => { setDraft({ ...shown, [c.key]: e.target.value }); setError(null); }} />
            )}
          </td>
        ))}
      </tr>
      {error && (
        <tr><td colSpan={columns.length} role="alert" className="bg-rose-50 px-2 py-1 text-[12px] text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{error}</td></tr>
      )}
    </>
  );
}

function Panel({ title, columns, minWidth, children }: { title: string; columns: Column[]; minWidth: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={panelClass}>
    <table className={`w-full border-collapse ${minWidth}`}>
        <thead className="sticky top-0 z-10">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" title={c.hint} className={`${headCell} ${c.key === "name" ? "w-[40%]" : c.options ? "w-28 min-w-28" : ""}`}>
                  {c.label}
                </th>

            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

const SYSTEM_COLUMNS: Column[] = [
  { key: "name", label: "اسم النظام" },
  { key: "graceMinutes", label: "السماح", hint: "فترة السماح بالدقائق", tint: "grace" },
  { key: "tier1", label: "شريحة 1", hint: "حد الشريحة الأولى بالدقائق", tint: "t1" },
  { key: "tier2", label: "شريحة 2", hint: "حد الشريحة الثانية بالدقائق", tint: "t2" },
  { key: "tier3", label: "شريحة 3", hint: "حد الشريحة الثالثة بالدقائق", tint: "t3" },
];

const factorColumns = (s: LateSystem): Column[] => [
  { key: "count", label: "عدد المرات" },
  { key: "method", label: "طريقة الحساب", options: [["minutes", "دقائق التأخير"], ["shift", "قيمة الشيفت"]] },
  { key: "grace", label: "السماح", tint: "grace" },
  { key: "f1", label: "معامل 1", hint: `1 – ${s.tier1}`, tint: "t1" },
  { key: "f2", label: "معامل 2", hint: `أكبر من ${s.tier1} – ${s.tier2}`, tint: "t2" },
  { key: "f3", label: "معامل 3", hint: `أكبر من ${s.tier2} – ${s.tier3}`, tint: "t3" },
  { key: "f4", label: "معامل 4", hint: `أكبر من ${s.tier3}`, tint: "t4" },
];

export default function LateSystemsPage() {
  const [systems, setSystems] = useState<LateSystem[]>(listLateSystems);
  const [selectedId, setSelectedId] = useState<string | null>(() => listLateSystems()[0]?.id ?? null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const systemMenu = useRowContextMenu<LateSystem>();
  const factorMenu = useRowContextMenu<LateFactorRow>();
  const selected = systems.find((s) => s.id === selectedId) ?? null;

  const focusAdd = useCallback(() => root.current?.querySelector<HTMLInputElement>('input[data-new="name"]')?.focus(), []);
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: focusAdd, shortcut: "Alt+N" }], [focusAdd]);
  useHeaderShortcuts({ add: focusAdd });

  /** يعيد رسالة خطأ عند تعذّر التخزين، ولا تتغير الشاشة. */
  function commit(next: LateSystem[]): string | null {
    if (!saveLateSystems(next)) return "تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتم التغيير.";
    setSystems(next);
    return null;
  }

  function saveSystem(id: string | null, v: Values) {
    const r = validateSystem(v, systems.filter((s) => s.id !== id));
    if ("error" in r) return r.error;
    if (id) return commit(systems.map((s) => (s.id === id ? { ...s, ...r.data } : s)));
    const created = { id: newLateId("lt"), ...r.data, rows: [] };
    const problem = commit([...systems, created]);
    if (!problem) setSelectedId(created.id);
    return problem;
  }

  function saveRow(system: LateSystem, id: string | null, v: Values) {
    const r = validateRow(v, system.rows.filter((x) => x.id !== id));
    if ("error" in r) return r.error;
    const rows = id ? system.rows.map((x) => (x.id === id ? { id, ...r.data } : x)) : [...system.rows, { id: newLateId("lr"), ...r.data }];
    rows.sort((a, b) => a.count - b.count);
    return commit(systems.map((s) => (s.id === system.id ? { ...s, rows } : s)));
  }

  function removeSystem(s: LateSystem) {
    if (!window.confirm(`حذف نظام التأخير «${s.name}»؟\nسيُحذف معه جدول معاملات الخصم الخاص به.\nالموظفون المربوطون به لن يُحتسب لهم تأخير حتى يُختار لهم نظام آخر.`)) return;
    const next = systems.filter((x) => x.id !== s.id);
    if (!commit(next) && s.id === selectedId) setSelectedId(next[0]?.id ?? null);
  }

  function removeRow(system: LateSystem, row: LateFactorRow) {
    if (!window.confirm(`حذف معاملات عدد مرات التأخير (${row.count})؟`)) return;
    commit(systems.map((s) => (s.id === system.id ? { ...s, rows: s.rows.filter((x) => x.id !== row.id) } : s)));
  }

  return (
    <div ref={root} className="grid grid-cols-1 gap-2 lg:grid-cols-2">
      <Panel title="أنظمة التأخير" columns={SYSTEM_COLUMNS} minWidth="min-w-[420px]">
        {systems.map((s) => (
          <EditableRow key={s.id} columns={SYSTEM_COLUMNS} values={toValues(s, SYSTEM_KEYS)} label={s.name}
            editing={editingId === s.id} selected={selectedId === s.id} rowProps={systemMenu.rowProps(s)}
            onSelect={() => setSelectedId(s.id)} onSave={(v) => saveSystem(s.id, v)} onDone={() => setEditingId(null)} />
        ))}
        <EditableRow key="new" isNew editing columns={SYSTEM_COLUMNS} values={{}} label="نظام جديد" onSave={(v) => saveSystem(null, v)} />
      </Panel>

      {selected ? (
        <Panel title={`معاملات الخصم — ${selected.name}`} columns={factorColumns(selected)} minWidth="min-w-[450px]">
          {selected.rows.map((r) => (
            <EditableRow key={r.id} columns={factorColumns(selected)} values={toValues(r, [...ROW_KEYS, "method"])} label={`المرة ${r.count}`}
              editing={editingId === r.id} rowProps={factorMenu.rowProps(r)}
              onSave={(v) => saveRow(selected, r.id, v)} onDone={() => setEditingId(null)} />
          ))}
          <EditableRow key={`new-${selected.id}`} isNew editing columns={factorColumns(selected)} values={{}} label="صف جديد"
            onSave={(v) => saveRow(selected, null, v)} />
        </Panel>
      ) : (
        <p className="rounded-2xl border border-dashed border-slate-300 p-4 text-center text-[13px] text-slate-500 dark:border-slate-700">
          أضف نظام تأخير أو اختر نظاماً لعرض معاملات الخصم الخاصة به.
        </p>
      )}

      {systemMenu.menu && (
        <RowContextMenu x={systemMenu.menu.x} y={systemMenu.menu.y} label={`إجراءات ${systemMenu.menu.item.name}`} onClose={systemMenu.closeMenu}
          items={[
            { key: "edit", label: "تعديل النظام", icon: <Pencil />, onSelect: () => { setSelectedId(systemMenu.menu!.item.id); setEditingId(systemMenu.menu!.item.id); } },
            { key: "delete", label: "حذف النظام", icon: <Trash2 />, danger: true, onSelect: () => removeSystem(systemMenu.menu!.item) },
          ]} />
      )}
      {factorMenu.menu && selected && (
        <RowContextMenu x={factorMenu.menu.x} y={factorMenu.menu.y} label={`إجراءات المرة ${factorMenu.menu.item.count}`} onClose={factorMenu.closeMenu}
          items={[
            { key: "edit", label: "تعديل الصف", icon: <Pencil />, onSelect: () => setEditingId(factorMenu.menu!.item.id) },
            { key: "delete", label: "حذف الصف", icon: <Trash2 />, danger: true, onSelect: () => removeRow(selected, factorMenu.menu!.item) },
          ]} />
      )}
    </div>
  );
}

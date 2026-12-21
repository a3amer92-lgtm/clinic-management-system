import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ClipboardList, Search, Trash2, X } from "lucide-react";
import { Badge, Button, Card, Input, Modal, Select } from "../../../../shared/ui";
import PayrollScopeDropdown, { type ScopeLookups } from "./PayrollScopeDropdown";
import InlineScopeSelect from "./InlineScopeSelect";
import { listEmployees } from "../../services/employeeDirectory";
import { listDepartments } from "../../../settings/services/organizationStore";
import { listMaster } from "../../../settings/services/masterDataStore";
import { listSalarySystems } from "../../services/salarySystemsStore";
import {
  ITEM_KINDS, KIND_LABEL, applyPayrollItemScopes, createPayrollItem, deletePayrollItem, setPayrollItemFlag, formatPct, getPayrollItemUsage, inputFromItem, listPayrollItems,
  loadPayrollItems, matchesItemSearch, emptyPayrollItemInput, setPayrollItemActive, updatePayrollItem,
  type PayrollItemDef, type PayrollItemErrors, type PayrollItemInput, type PayrollItemScope,
} from "../../services/payrollItemsStore";

/*
 * المرحلة الثانية (أ): إدارة تعريفات البنود (إضافة/تعديل/تعطيل/مسح) في payrollItemsStore.
 * الإضافة والتعديل داخل الجدول نفسه (Inline): نقر مزدوج على الصف يحوّله بالكامل إلى وضع التعديل، و«إضافة بند جديد» تضيف صفاً في وضع التعديل؛
 * لا نافذة منبثقة. تُحفظ تغييرات الصف دفعة واحدة بزر «حفظ» (أو Enter) وتُتجاهل بزر «إلغاء» (أو Esc).
 * تعريفات فقط: لا ربط بكارت الموظف ولا بمحرك الاحتساب ولا بمسير الرواتب، ولا حساب ضرائب أو تأمينات (المرحلة الثانية «ب»).
 */

const COLUMNS = [
  "فعال", "الكود", "اسم البند", "نوع البند", "الضريبة", "مرتب متغير",
  "خصم وإضافة", "تأمينات موظف (%)", "تأمينات مستشفى (%)", "موظفي البند",
];

const TYPE_OPTIONS = [{ value: "", label: "الكل" }, { value: "earning", label: "استحقاق" }, { value: "deduction", label: "استقطاع" }];
const STATUS_OPTIONS = [{ value: "", label: "الكل" }, { value: "active", label: "فعال" }, { value: "inactive", label: "غير فعال" }];
const PAGE_SIZES = ["10", "25", "50", "100"];

const checkClass = "h-[18px] w-[18px] rounded accent-primary-700";
/** عناصر إدخال صغيرة داخل الخلية (لا تتجاوز ارتفاع الصف ولا عرض العمود). */
const cellField = (invalid?: boolean) =>
  `h-8 w-full rounded-(--ui-radius-md) border bg-white px-2 text-(length:--ui-font-size-control) text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/60 ${
    invalid ? "border-rose-400" : "border-slate-300 focus:border-primary-400 dark:border-slate-600"}`;
/** الصف الجاري تعديله: خلفية فاتحة جداً وحدود زرقاء خفيفة. */
const editRowClass = "border-t border-primary-300 bg-primary-50/70 dark:border-primary-700 dark:bg-primary-950/30";
const tdClass = "px-(--ui-space-3) py-(--ui-space-2) text-center align-middle";

type Notice = { ok: boolean; text: string } | null;

export default function AdditionalPayrollItemsPanel({ onDeleteAction, onAddAction, onSaveAction, onDirtyChange }: {
  /** يُمرّر دالة المسح للصف المحدد (أو null) لزر «حذف» في الهيدر الرئيسي؛ الصفحة الأم هي التي تسجّل أزرار الهيدر. */
  onDeleteAction?: (fn: (() => void) | null) => void;
  /** يُمرّر دالة «إضافة بند جديد» لزر «إضافة» في الهيدر الرئيسي (لا زر إضافة داخل الشاشة). */
  onAddAction?: (fn: (() => void) | null) => void;
  /** يُمرّر دالة حفظ التعديلات المعلّقة (تغيير «موظفي البند» داخل الخلية) لزر «حفظ» في الهيدر الرئيسي. */
  onSaveAction?: (fn: (() => void) | null) => void;
  /** يُبلغ الصفحة الأم بوجود تعديلات غير محفوظة (لتفعيل زر الحفظ وتنبيه الخروج). */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [items, setItems] = useState<PayrollItemDef[]>(listPayrollItems);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [pageSize, setPageSize] = useState("25");
  const [page, setPage] = useState(1);
  /** الصف الجاري تعديله: id = null يعني صفاً جديداً لم يُحفظ بعد. صف واحد فقط في كل مرة. */
  const [edit, setEdit] = useState<{ id: string | null; draft: PayrollItemInput } | null>(null);
  const [errors, setErrors] = useState<PayrollItemErrors>({});
  const [removing, setRemoving] = useState<PayrollItemDef | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  /** تغييرات «موظفي البند» المعلّقة داخل الشاشة (لم تُحفظ بعد): لا تُكتب في المخزن إلا بزر «حفظ» في الهيدر. */
  const [pending, setPending] = useState<Record<string, PayrollItemScope>>({});
  /** الخلية الجاري تعديلها بالنقر المزدوج (قائمة منسدلة داخل الخلية). */
  const [cellEditId, setCellEditId] = useState<string | null>(null);
  const dirty = Object.keys(pending).length > 0;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  /** الصف المحدد بنقرة واحدة (للمسح من الهيدر)؛ النقر المزدوج يفتح التعديل. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((i) => i.id === selectedId) ?? null;
  // زر «حذف» في الهيدر الرئيسي يعمل على الصف المحدد؛ يُعطَّل (null) دون تحديد، ويُفرَّغ عند مغادرة الشاشة.
  useEffect(() => {
    if (!onDeleteAction) return;
    onDeleteAction(selected ? () => { setNotice(null); setRemoving(selected); } : null);
    return () => onDeleteAction(null);
  }, [selected, onDeleteAction]);

  // زر «إضافة» في الهيدر الرئيسي يبدأ صفاً جديداً (بدل الزر الذي كان داخل الشاشة). المعالج عبر ref فلا يُعاد تسجيله كل رسم.
  const startNewRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!onAddAction) return;
    onAddAction(() => startNewRef.current());
    return () => onAddAction(null);
  }, [onAddAction]);

  // مصادر النطاق من بيانات النظام الموجودة (قراءة فقط) — تُحمَّل عند فتح الشاشة.
  const lookups = useMemo<ScopeLookups>(() => ({
    employees: listEmployees().map((e) => ({ id: e.id, name: e.name, hint: e.zkCode })).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    departments: listDepartments().filter((d) => d.active).map((d) => ({ id: d.id, name: d.name })),
    jobTitles: listMaster("jobTitles").filter((t) => t.active).map((t) => ({ id: t.id, name: t.name })),
    // المصدر الفعلي لأنظمة المرتبات (نفسه الذي يختار منه كارت الموظف): لا قائمة مستقلة.
    salarySystems: listSalarySystems().map((x) => ({ id: x.id, name: x.name, hint: x.active ? undefined : "غير فعال" })),
  }), []);

  const nameOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of [...lookups.employees, ...lookups.departments, ...lookups.jobTitles, ...lookups.salarySystems]) m.set(o.id, o.name);
    return m;
  }, [lookups]);

  const [openScope, setOpenScope] = useState<string | null>(null);
  const scopeNames = (scope: PayrollItemScope) => scope.ids.map((id) => nameOf.get(id) ?? "غير موجود").join("، ");
  const reload = () => setItems(listPayrollItems());
  const say = (ok: boolean, text: string) => setNotice({ ok, text });
  function toggleFlag(it: PayrollItemDef, flag: "taxable" | "variableSalary" | "addAndDeduct", value: boolean, label: string) {
    const res = setPayrollItemFlag(it.id, flag, value);
    if (!res.ok) { say(false, "تعذّر الحفظ: التخزين في المتصفح غير متاح. لم يتم التغيير."); return; }
    reload();
    say(true, `${label} — «${it.name}»: ${value ? "نعم" : "لا"}.`);
  }

  function scopeLabel(scope: PayrollItemScope): string {
    const { mode, ids } = scope;
    if (mode === "all") return "جميع الموظفين";
    const names = ids.map((id) => nameOf.get(id)).filter((n): n is string => !!n);
    const unit = mode === "employees" ? "موظف" : mode === "departments" ? "قسم" : mode === "salarySystems" ? "نظام" : "مسمى";
    if (names.length === 0) return `${unit} غير موجود`;
    if (mode === "salarySystems") return names.length === 1 ? names[0] : `${names.length} أنظمة`;
    if (mode === "employees") return names.length <= 2 ? names.join("، ") : `${names.length} موظفين`;
    return names.length <= 2 ? names.join("، ") : `${names.length} ${mode === "departments" ? "أقسام" : "مسميات"}`;
  }

  const sameScope = (a: PayrollItemScope, b: PayrollItemScope) => a.mode === b.mode && a.ids.length === b.ids.length && a.ids.every((x, i) => x === b.ids[i]);
  const dropPending = (id: string) => setPending((p) => { if (!(id in p)) return p; const { [id]: _removed, ...rest } = p; return rest; });
  /** اختيار نطاق جديد من القائمة: يحدّث الحالة المحلية فقط (أو يزيل التعديل المعلّق لو رجع للقيمة المحفوظة). */
  function pickScope(it: PayrollItemDef, scope: PayrollItemScope) {
    setCellEditId(null); setNotice(null);
    if (sameScope(scope, it.scope)) dropPending(it.id);
    else setPending((p) => ({ ...p, [it.id]: scope }));
  }
  function startCellEdit(it: PayrollItemDef) {
    if (edit) { if (edit.id !== it.id) busyHint(); return; }
    setNotice(null); setSelectedId(it.id); setOpenScope(null); setCellEditId(it.id);
  }
  /** حفظ كل التعديلات المعلّقة مع آلية الحفظ الرئيسية (زر «حفظ» في الهيدر / Ctrl+S)؛ عند الفشل تبقى التعديلات ظاهرة. */
  function savePending() {
    if (!dirty) return;
    setCellEditId(null);
    const res = applyPayrollItemScopes(pending);
    if (res.ok) { setPending({}); reload(); say(true, `تم حفظ تعديلات «موظفي البند» (${res.count}).`); return; }
    if (res.storage) { say(false, "تعذّر الحفظ: التخزين في المتصفح غير متاح. التعديلات ما زالت غير محفوظة."); return; }
    if (res.missing?.length) {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !res.missing!.includes(id))));
      reload(); say(false, "بعض البنود لم تعد موجودة وأُلغيت تعديلاتها. راجع الجدول ثم احفظ من جديد.");
      return;
    }
    const names = Object.keys(res.errors).map((id) => items.find((i) => i.id === id)?.name ?? "").filter(Boolean).join("، ");
    say(false, `تعذّر الحفظ: بيانات «موظفي البند» غير صالحة${names ? ` (${names})` : ""}. التعديلات ما زالت غير محفوظة.`);
  }
  const savePendingRef = useRef(savePending);
  useEffect(() => { savePendingRef.current = savePending; });
  useEffect(() => {
    if (!onSaveAction) return;
    onSaveAction(() => savePendingRef.current());
    return () => onSaveAction(null);
  }, [onSaveAction]);

  const filtered = useMemo(() => items.filter((it) =>
    (!type || it.kind === type) && (!status || (status === "active") === it.active) && matchesItemSearch(it, search)), [items, type, status, search]);

  const size = Number(pageSize);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  const from = filtered.length === 0 ? 0 : (current - 1) * size + 1;
  const to = Math.min(current * size, filtered.length);
  const rows = filtered.slice((current - 1) * size, current * size);

  // لو خرج الصف الجاري تعديله من الصفوف الظاهرة (تغيير بحث/فلتر/صفحة) يُلغى تعديله كي لا يبقى وضع تعديل غير مرئي.
  useEffect(() => { if (edit?.id && !rows.some((r) => r.id === edit.id)) { setEdit(null); setErrors({}); } }, [rows, edit?.id]);


  /* ---------- التعديل داخل الصف ---------- */
  const busyHint = () => say(false, "احفظ تعديل الصف الجاري أو ألغِه أولاً.");
  function startEdit(it: PayrollItemDef) {
    if (edit) { if (edit.id !== it.id) busyHint(); return; }
    setNotice(null); setErrors({}); setSelectedId(it.id); setOpenScope(null);
    setCellEditId(null);
    const base = inputFromItem(it);
    setEdit({ id: it.id, draft: pending[it.id] ? { ...base, scope: { mode: pending[it.id].mode, ids: [...pending[it.id].ids] } } : base });
  }
  function startNew() {
    if (edit) { busyHint(); return; }
    setNotice(null); setErrors({}); setSelectedId(null); setOpenScope(null); setCellEditId(null);
    // المبلغ يؤخذ من كارت الموظف افتراضياً (لا عمود للمبلغ في الجدول)؛ الكود يُولَّد عند الحفظ بالتسلسل.
    setEdit({ id: null, draft: { ...emptyPayrollItemInput(), calcMethod: "fromEmployeeCard" } });
  }
  useEffect(() => { startNewRef.current = startNew; });
  const setDraft = (patch: Partial<PayrollItemInput>) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e));
  function cancelEdit() { setEdit(null); setErrors({}); }
  function saveEdit() {
    if (!edit) return;
    const res = edit.id ? updatePayrollItem(edit.id, edit.draft) : createPayrollItem(edit.draft);
    if (!res.ok) {
      setErrors(res.errors);
      if (res.storage) say(false, "تعذّر الحفظ: التخزين في المتصفح غير متاح. لم يتم التغيير.");
      else if (res.notFound) { setEdit(null); reload(); say(false, "هذا البند لم يعد موجوداً."); }
      return;
    }
    const created = edit.id === null;
    if (edit.id) dropPending(edit.id);
    setEdit(null); setErrors({}); reload(); if (created) setSelectedId(res.item.id);
    say(true, created ? `تمت إضافة «${res.item.name}» بكود ${res.item.code}.` : `تم حفظ تعديلات «${res.item.name}».`);
  }
  const rowKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); cancelEdit(); return; }
    const t = e.target as HTMLElement;
    if (e.key === "Enter" && t.tagName !== "BUTTON") { e.preventDefault(); saveEdit(); }
  };
  const draftOk = edit?.draft;
  const editingItem = edit?.id ? items.find((i) => i.id === edit.id) ?? null : null;
  const locked = editingItem?.legacy === true;
  const nextCode = edit && edit.id === null ? loadPayrollItems().nextCode : 0;

  /** خلايا صف التعديل بنفس ترتيب أعمدة العرض. */
  const editCells = (d: PayrollItemInput, code: number) => (
    <>
      <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={d.active} aria-label="فعال" onChange={(e) => setDraft({ active: e.target.checked })} /></td>
      <td className={`${tdClass} tabular-nums`}>{code}</td>
      <td className={`${tdClass} min-w-[8rem]`}>
        <input className={cellField(!!errors.name)} value={d.name} disabled={locked} aria-label="اسم البند" aria-invalid={!!errors.name} autoFocus={!locked}
          onChange={(e) => setDraft({ name: e.target.value })} />
      </td>
      <td className={`${tdClass} min-w-[6.5rem]`}>
        <select className={cellField(!!errors.kind)} value={d.kind} aria-label="نوع البند" autoFocus={locked} onChange={(e) => setDraft({ kind: e.target.value as PayrollItemInput["kind"] })}>
          {ITEM_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </td>
      <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={d.taxable} aria-label="الضريبة" onChange={(e) => setDraft({ taxable: e.target.checked })} /></td>
      <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={d.variableSalary} aria-label="مرتب متغير" onChange={(e) => setDraft({ variableSalary: e.target.checked })} /></td>
      <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={d.addAndDeduct} aria-label="خصم وإضافة" onChange={(e) => setDraft({ addAndDeduct: e.target.checked })} /></td>
      <td className={`${tdClass} min-w-[5.5rem]`}>
        <div className="relative mx-auto max-w-[6rem]">
          <input className={`${cellField(!!errors.employeeInsurancePct)} pe-6 text-center tabular-nums`} dir="ltr" inputMode="decimal" value={d.employeeInsurancePct} aria-label="تأمينات الموظف (%)"
            aria-invalid={!!errors.employeeInsurancePct} onChange={(e) => setDraft({ employeeInsurancePct: e.target.value })} />
          <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden>%</span>
        </div>
      </td>
      <td className={`${tdClass} min-w-[5.5rem]`}>
        <div className="relative mx-auto max-w-[6rem]">
          <input className={`${cellField(!!errors.hospitalInsurancePct)} pe-6 text-center tabular-nums`} dir="ltr" inputMode="decimal" value={d.hospitalInsurancePct} aria-label="تأمينات المستشفى (%)"
            aria-invalid={!!errors.hospitalInsurancePct} onChange={(e) => setDraft({ hospitalInsurancePct: e.target.value })} />
          <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden>%</span>
        </div>
      </td>
      <td className={`${tdClass} min-w-[8rem]`}>
        <PayrollScopeDropdown systems={lookups.salarySystems} value={d.scope} label={scopeLabel(d.scope)} invalid={!!errors.scope} onChange={(scope) => setDraft({ scope })}
          legacyNote={editingItem && editingItem.scope.mode !== "all" && editingItem.scope.mode !== "salarySystems" ? scopeLabel(editingItem.scope) : undefined} />
      </td>
    </>
  );
  const editActions = () => {
    const msgs = Object.values(errors).filter(Boolean) as string[];
    return (
      <tr className={`${editRowClass} border-b`}>
        <td colSpan={COLUMNS.length} className="px-(--ui-space-3) py-(--ui-space-1)">
          <div className="flex flex-wrap items-center justify-between gap-(--ui-space-2)">
            <div role={msgs.length ? "alert" : undefined} className="min-w-0 flex-1 text-(length:--ui-font-size-helper) text-rose-600">{msgs.join(" • ")}</div>
            <div className="flex items-center gap-(--ui-space-2)">
              <Button size="sm" icon={<Check className="size-4" aria-hidden />} onClick={saveEdit}>حفظ</Button>
              <Button size="sm" variant="outline" icon={<X className="size-4" aria-hidden />} onClick={cancelEdit}>إلغاء</Button>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  function toggleActive(it: PayrollItemDef, active: boolean) {
    const res = setPayrollItemActive(it.id, active);
    if (!res.ok) { say(false, "تعذّر الحفظ: التخزين في المتصفح غير متاح. لم يتم التغيير."); return; }
    reload();
    say(true, active ? `تم تفعيل «${it.name}».` : `تم تعطيل «${it.name}».`);
  }

  function confirmDelete(it: PayrollItemDef) {
    const res = deletePayrollItem(it.id);
    setRemoving(null);
    if (res.ok) { dropPending(it.id); reload(); say(true, `تم مسح «${it.name}».`); return; }
    if (res.reason === "used") { say(false, `لا يمكن مسح «${it.name}» لأنه مستخدم (${res.usage.reasons.join("، ")}).`); return; }
    if (res.reason === "notFound") { reload(); say(false, "هذا البند لم يعد موجوداً."); return; }
    say(false, "تعذّر الحفظ: التخزين في المتصفح غير متاح. لم يتم المسح.");
  }

  /**
   * خلية «موظفي البند» في وضع العرض: نقر مزدوج = قائمة منسدلة داخل الخلية نفسها (تعديل Inline).
   * النص الأصلي يبقى في مكانه (مخفياً أثناء التعديل) فلا يتغير عرض العمود ولا ارتفاع الصف.
   */
  function scopeCell(it: PayrollItemDef) {
    const eff = pending[it.id] ?? it.scope;
    const editingCell = cellEditId === it.id;
    const changed = it.id in pending;
    return (
      <td
        className={`${tdClass} relative ${changed ? "bg-amber-50 dark:bg-amber-950/20" : ""}`}
        title={changed ? "تعديل غير محفوظ — اضغط «حفظ» في الهيدر" : undefined}
        onDoubleClick={(e) => { e.stopPropagation(); startCellEdit(it); }}
      >
        <div className={editingCell ? "invisible" : undefined}>
          {eff.mode === "all" ? scopeLabel(eff) : (
            <button type="button" className="text-primary-700 underline-offset-2 hover:underline dark:text-primary-300" aria-expanded={openScope === it.id}
              title={scopeNames(eff)} onClick={() => setOpenScope(openScope === it.id ? null : it.id)}>{scopeLabel(eff)}</button>
          )}
          {openScope === it.id && eff.mode !== "all" && <div className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{scopeNames(eff)}</div>}
        </div>
        {editingCell && (
          <InlineScopeSelect systems={lookups.salarySystems} value={eff} currentLabel={scopeLabel(eff)}
            onPick={(scope) => pickScope(it, scope)} onClose={() => setCellEditId(null)} />
        )}
      </td>
    );
  }

  const removingUsage = removing ? getPayrollItemUsage(removing) : null;

  return (
    <Card>
      <div className="flex flex-col gap-(--ui-section-gap)">
        {notice && (
          <div role={notice.ok ? "status" : "alert"} className={`rounded-(--ui-radius-lg) border px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-control) ${
            notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"}`}>{notice.text}</div>
        )}

        {/* البحث والفلاتر: لا تغيّر البيانات المحفوظة */}
        <div className="grid gap-(--ui-component-gap) md:grid-cols-[2fr_1fr_1fr]">
          <Input
            label="بحث" placeholder="بحث باسم البند أو كوده..." value={search}
            icon={<Search className="size-4" aria-hidden />} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
          <Select label="نوع البند" value={type} options={TYPE_OPTIONS} onChange={(e) => { setType(e.target.value); setPage(1); }} />
          <Select label="حالة البند" value={status} options={STATUS_OPTIONS} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        </div>

        {/* الجدول: لا عمود إجراءات ولا قائمة كليك يمين ولا نافذة منبثقة؛ نقر مزدوج = تعديل الصف كاملاً داخل الجدول، ونقرة واحدة تحدد الصف ثم زر «حذف» في الهيدر الرئيسي */}
        <div className="overflow-x-auto rounded-(--ui-radius-md) border border-slate-200 dark:border-slate-700">
          <table className="w-full min-w-[56rem] border-collapse text-(length:--ui-font-size-control)">
            <thead>
              <tr className="bg-primary-700 text-white dark:bg-primary-800">
                {COLUMNS.map((c) => (
                  <th key={c} scope="col" className="px-(--ui-space-3) py-(--ui-space-2) text-center font-(weight:--ui-font-weight-semibold)">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {edit && edit.id === null && draftOk && (
                <>
                  <tr className={editRowClass} onKeyDown={rowKeys} aria-label="بند جديد">{editCells(draftOk, nextCode)}</tr>
                  {editActions()}
                </>
              )}
              {rows.length === 0 && !(edit && edit.id === null) && (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-(--ui-space-3) py-10 text-center text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
                    <ClipboardList className="mx-auto mb-(--ui-space-2) size-6 text-slate-300 dark:text-slate-600" aria-hidden />
                    {items.length === 0 ? "لا توجد بنود. اضغط «إضافة بند جديد» لتعريف أول بند." : "لا توجد بنود مطابقة للبحث أو الفلاتر الحالية."}
                  </td>
                </tr>
              )}
              {rows.map((it) => (edit && edit.id === it.id && draftOk) ? (
                <Fragment key={it.id}>
                  <tr className={editRowClass} onKeyDown={rowKeys} aria-label={`تعديل البند ${it.name}`}>{editCells(draftOk, it.code)}</tr>
                  {editActions()}
                </Fragment>
              ) : (
                <tr
                  key={it.id} tabIndex={0} aria-label={`البند ${it.name}`} aria-selected={selectedId === it.id}
                  onClick={() => setSelectedId(it.id)} onDoubleClick={() => startEdit(it)}
                  onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) startEdit(it); }}
                  className={`cursor-pointer select-none border-t border-slate-100 ${selectedId === it.id ? "bg-primary-50 dark:bg-primary-950/30" : ""} hover:bg-slate-50 focus:bg-slate-50 focus:outline-none dark:border-slate-800 dark:hover:bg-slate-800/60 dark:focus:bg-slate-800/60 ${it.active ? "" : "text-slate-400 dark:text-slate-500"}`}
                >
                  <td className={tdClass}>
                    <input type="checkbox" className={`${checkClass} cursor-pointer`} checked={it.active} aria-label={`تفعيل ${it.name}`}
                      onChange={(e) => toggleActive(it, e.target.checked)} />
                  </td>
                  <td className={`${tdClass} tabular-nums`}>{it.code}</td>
                  <td className={`${tdClass} font-(weight:--ui-font-weight-medium)`}>{it.name}</td>
                  <td className={tdClass}><Badge tone={it.kind === "earning" ? "sky" : "rose"} size="sm">{KIND_LABEL[it.kind]}</Badge></td>
                  <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={it.taxable} aria-label={`خاضع للضريبة: ${it.name}`} onChange={(e) => toggleFlag(it, "taxable", e.target.checked, "خاضع للضريبة")} /></td>
                  <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={it.variableSalary} aria-label={`مرتب متغير: ${it.name}`} onChange={(e) => toggleFlag(it, "variableSalary", e.target.checked, "مرتب متغير")} /></td>
                  <td className={tdClass}><input type="checkbox" className={`${checkClass} cursor-pointer`} checked={it.addAndDeduct} aria-label={`خصم وإضافة: ${it.name}`} onChange={(e) => toggleFlag(it, "addAndDeduct", e.target.checked, "خصم وإضافة")} /></td>
                  <td className={`${tdClass} tabular-nums`}>{formatPct(it.employeeInsurancePct)}</td>
                  <td className={`${tdClass} tabular-nums`}>{formatPct(it.hospitalInsurancePct)}</td>
                  {scopeCell(it)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* أسفل الجدول */}
        <div className="flex flex-wrap items-center justify-between gap-(--ui-component-gap) text-(length:--ui-font-size-control) text-slate-600 dark:text-slate-300">
          <span aria-live="polite">عرض {from} - {to} من {filtered.length} {filtered.length === 1 ? "بند" : "بنود"}</span>
          <div className="flex items-center gap-(--ui-space-1)">
            <Button variant="outline" size="sm" disabled={current <= 1} aria-label="الصفحة السابقة" onClick={() => setPage(current - 1)} icon={<ChevronRight className="size-4" aria-hidden />}>{""}</Button>
            <span aria-current="page" className="inline-flex h-(--ui-button-height-sm) min-w-8 items-center justify-center rounded-(--ui-radius-md) bg-primary-700 px-(--ui-space-2) text-white dark:bg-primary-600">{current}</span>
            <Button variant="outline" size="sm" disabled={current >= pages} aria-label="الصفحة التالية" onClick={() => setPage(current + 1)} icon={<ChevronLeft className="size-4" aria-hidden />}>{""}</Button>
          </div>
          <div className="flex items-center gap-(--ui-space-2)">
            <span>الصفوف في الصفحة</span>
            <div className="w-24">
              <Select aria-label="عدد الصفوف في الصفحة" value={pageSize} options={PAGE_SIZES.map((v) => ({ value: v, label: v }))} onChange={(e) => { setPageSize(e.target.value); setPage(1); }} />
            </div>
          </div>
        </div>
      </div>

      {/* تأكيد المسح: البند المستخدم لا يُمسح، ويُقترح تعطيله */}
      <Modal
        open={removing !== null} onClose={() => setRemoving(null)} size="md" title="مسح البند"
        subtitle={removing ? `${removing.name} — الكود ${removing.code}` : undefined} icon={<Trash2 className="size-4" aria-hidden />}
        footer={removing && removingUsage && (
          <div className="flex items-center justify-end gap-(--ui-space-2)">
            <Button variant="outline" onClick={() => setRemoving(null)}>إلغاء</Button>
            {removingUsage.used
              ? (removing.active && <Button onClick={() => { toggleActive(removing, false); setRemoving(null); }}>تعطيل البند بدلاً من مسحه</Button>)
              : <Button variant="danger" onClick={() => confirmDelete(removing)}>مسح نهائياً</Button>}
          </div>
        )}
      >
        {removing && removingUsage && (removingUsage.used ? (
          <div className="flex flex-col gap-(--ui-space-2) text-(length:--ui-font-size-control) text-slate-700 dark:text-slate-200">
            <p>لا يمكن مسح هذا البند لأنه مرتبط ببيانات قائمة، ومسحه قد يفقد بيانات مرتبطة به:</p>
            <ul className="list-disc ps-(--ui-space-5)">{removingUsage.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            <p>{removing.active ? "يمكنك تعطيله بدلاً من مسحه ليتوقف استخدامه مع بقاء بياناته." : "هذا البند معطَّل بالفعل وتبقى بياناته محفوظة."}</p>
          </div>
        ) : (
          <p className="text-(length:--ui-font-size-control) text-slate-700 dark:text-slate-200">
            سيتم مسح هذا البند نهائياً. هذا البند غير مستخدم في أي كارت موظف أو مسير محفوظ، ولن يُعاد استخدام كوده.
          </p>
        ))}
      </Modal>
    </Card>
  );
}

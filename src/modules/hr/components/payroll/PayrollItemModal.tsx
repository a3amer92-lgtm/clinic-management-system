import { useMemo, useState, type ReactNode } from "react";
import { ClipboardList, Search } from "lucide-react";
import { Button, Input, Modal, Select } from "../../../../shared/ui";
import {
  ITEM_CALC_METHODS, ITEM_KINDS, SCOPE_MODES, createPayrollItem, emptyPayrollItemInput, inputFromItem, updatePayrollItem,
  type PayrollItemDef, type PayrollItemErrors, type PayrollItemInput, type PayrollItemScopeMode,
} from "../../services/payrollItemsStore";

/* مصادر نطاق الموظفين: تُقرأ من بيانات النظام الموجودة (لا بيانات تجريبية ولا مخزن موظفين منفصل). */
export interface ScopeOption { id: string; name: string; hint?: string }
export interface ScopeLookups { employees: ScopeOption[]; departments: ScopeOption[]; jobTitles: ScopeOption[]; salarySystems: ScopeOption[] }

const checkClass = "h-[18px] w-[18px] shrink-0 rounded accent-primary-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";
const FORM_ID = "payroll-item-form";

function CheckRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-(--ui-space-2) py-(--ui-space-1) ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
      <input type="checkbox" className={`${checkClass} mt-0.5`} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-(length:--ui-font-size-control) text-slate-800 dark:text-slate-100">{label}</span>
        {hint && <span className="block text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

function Field({ children, error }: { children: ReactNode; error?: string }) {
  return (
    <div>
      {children}
      {error && <p role="alert" className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-600">{error}</p>}
    </div>
  );
}

/* ---------- اختيار أفراد النطاق (موظفون/أقسام/مسميات) ---------- */

function ScopePicker({ options, value, onChange, noun }: { options: ScopeOption[]; value: string[]; onChange: (ids: string[]) => void; noun: string }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const t = q.trim();
    return t ? options.filter((o) => o.name.includes(t) || (o.hint ?? "").includes(t)) : options;
  }, [options, q]);
  const picked = new Set(value);
  // معرّفات محفوظة لم تعد موجودة في النظام: تبقى كما هي ولا تُحذف بصمت، وتُعرض كعدد.
  const known = new Set(options.map((o) => o.id));
  const missing = value.filter((id) => !known.has(id)).length;

  if (options.length === 0) {
    return <p className="rounded-(--ui-radius-md) border border-dashed border-slate-300 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:border-slate-700 dark:text-slate-400">لا توجد بيانات متاحة لاختيار {noun} منها.</p>;
  }
  const toggle = (id: string, on: boolean) => onChange(on ? [...value, id] : value.filter((x) => x !== id));
  return (
    <div className="rounded-(--ui-radius-md) border border-slate-200 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-(--ui-space-2) border-b border-slate-100 p-(--ui-space-2) dark:border-slate-800">
        <div className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute start-2 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`بحث في ${noun}...`} aria-label={`بحث في ${noun}`}
            className="h-(--ui-button-height-sm) w-full rounded-(--ui-radius-md) border border-slate-200 bg-white ps-8 pe-2 text-(length:--ui-font-size-control) focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...new Set([...value, ...shown.map((o) => o.id)])])}>تحديد الظاهر</Button>
        <Button type="button" size="sm" variant="outline" disabled={value.length === 0} onClick={() => onChange([])}>مسح التحديد</Button>
      </div>
      <ul className="max-h-48 overflow-y-auto p-(--ui-space-1)" aria-label={noun}>
        {shown.length === 0 && <li className="px-(--ui-space-2) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500">لا نتائج.</li>}
        {shown.map((o) => (
          <li key={o.id}>
            <label className="flex cursor-pointer items-center gap-(--ui-space-2) rounded-(--ui-radius-md) px-(--ui-space-2) py-(--ui-space-1) hover:bg-slate-50 dark:hover:bg-slate-800">
              <input type="checkbox" className={checkClass} checked={picked.has(o.id)} onChange={(e) => toggle(o.id, e.target.checked)} />
              <span className="min-w-0 flex-1 truncate text-(length:--ui-font-size-control) text-slate-800 dark:text-slate-100">{o.name}</span>
              {o.hint && <span className="shrink-0 text-(length:--ui-font-size-caption) text-slate-400">{o.hint}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className="border-t border-slate-100 px-(--ui-space-3) py-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-500 dark:border-slate-800 dark:text-slate-400">
        المحدد: {value.length - missing}{missing > 0 ? ` (+${missing} غير موجود حالياً في النظام)` : ""}
      </div>
    </div>
  );
}

/* ---------- النموذج ---------- */

function ItemForm({ item, lookups, onSaved, onNotice }: {
  item: PayrollItemDef | null; lookups: ScopeLookups; onSaved: (it: PayrollItemDef) => void; onNotice: (text: string) => void;
}) {
  const [f, setF] = useState<PayrollItemInput>(() => (item ? inputFromItem(item) : emptyPayrollItemInput()));
  const [errors, setErrors] = useState<PayrollItemErrors>({});
  const locked = item?.legacy === true;
  const set = (p: Partial<PayrollItemInput>) => { setF((d) => ({ ...d, ...p })); };

  function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const res = item ? updatePayrollItem(item.id, f) : createPayrollItem(f);
    if (!res.ok) {
      setErrors(res.errors);
      if (res.storage) onNotice("تعذّر الحفظ: التخزين في المتصفح غير متاح. لم يتم التغيير.");
      else if (res.notFound) onNotice("هذا البند لم يعد موجوداً.");
      return;
    }
    onSaved(res.item);
  }

  const scopeSource: Record<Exclude<PayrollItemScopeMode, "all">, { options: ScopeOption[]; noun: string }> = {
    salarySystems: { options: lookups.salarySystems, noun: "أنظمة المرتبات" },
    employees: { options: lookups.employees, noun: "الموظفين" },
    departments: { options: lookups.departments, noun: "الأقسام" },
    jobTitles: { options: lookups.jobTitles, noun: "المسميات الوظيفية" },
  };
  const usesValue = f.calcMethod === "fixed" || f.calcMethod === "percentOfSalary";
  const scopeModes = SCOPE_MODES.map((m) => ({
    value: m.id, label: m.label,
    // «حسب المسمى الوظيفي» تُعطَّل إن لم توجد مسميات في النظام (ما لم يكن محفوظاً مسبقاً).
    disabled: m.id === "jobTitles" && lookups.jobTitles.length === 0 && f.scope.mode !== "jobTitles",
  }));

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate dir="rtl" className="flex flex-col gap-(--ui-section-gap)">
      {locked && (
        <div role="note" className="rounded-(--ui-radius-md) border border-primary-100 bg-primary-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) text-primary-900 dark:border-primary-900/50 dark:bg-primary-950/30 dark:text-primary-200">
          هذا بند أساسي مرتبط بكارت الموظف: الاسم وطريقة الاحتساب مقفلان، ويمكن تعديل النوع وبقية الخصائص.
        </div>
      )}

      <Group title="بيانات البند">
        <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label="اسم البند" required value={f.name} disabled={locked} error={errors.name} autoFocus={!locked}
              onChange={(e) => set({ name: e.target.value })} />
          </div>
          <Select label="نوع البند" value={f.kind} error={errors.kind}
            options={ITEM_KINDS.map((k) => ({ value: k.id, label: k.label }))} onChange={(e) => set({ kind: e.target.value as PayrollItemInput["kind"] })} />
          <Select label="حالة البند" value={f.active ? "active" : "inactive"}
            options={[{ value: "active", label: "فعال" }, { value: "inactive", label: "غير فعال" }]}
            onChange={(e) => set({ active: e.target.value === "active" })} />
        </div>
      </Group>

      <Group title="طريقة الاحتساب">
        <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
          <Select label="طريقة الاحتساب" value={f.calcMethod} disabled={locked} error={errors.calcMethod}
            options={ITEM_CALC_METHODS.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(e) => set({ calcMethod: e.target.value as PayrollItemInput["calcMethod"], value: "" })} />
          {usesValue && (
            <Input label={f.calcMethod === "fixed" ? "المبلغ" : "النسبة من الراتب (%)"} required inputMode="decimal" dir="ltr" className="text-end"
              value={f.value} error={errors.value} onChange={(e) => set({ value: e.target.value })} />
          )}
          {f.calcMethod === "fromEmployeeCard" && (
            <p className="self-end pb-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">يؤخذ المبلغ من كارت كل موظف، فلا توجد قيمة افتراضية هنا.</p>
          )}
        </div>
      </Group>

      <Group title="خصائص البند">
        <CheckRow label="خاضع لضريبة كسب العمل" hint="خاصية محفوظة فقط؛ لا يُحتسب بها أي ضريبة في هذه المرحلة." checked={f.taxable} onChange={(taxable) => set({ taxable })} />
        <CheckRow label="مرتب متغير" checked={f.variableSalary} onChange={(variableSalary) => set({ variableSalary })} />
        <CheckRow label="خصم وإضافة" checked={f.addAndDeduct} onChange={(addAndDeduct) => set({ addAndDeduct })} />
      </Group>

      <Group title="التأمينات">
        <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
          <Input label="تأمينات الموظف (%)" inputMode="decimal" dir="ltr" className="text-end" value={f.employeeInsurancePct}
            error={errors.employeeInsurancePct} placeholder="غير محددة" onChange={(e) => set({ employeeInsurancePct: e.target.value })} />
          <Input label="تأمينات المستشفى (%)" inputMode="decimal" dir="ltr" className="text-end" value={f.hospitalInsurancePct}
            error={errors.hospitalInsurancePct} placeholder="غير محددة" onChange={(e) => set({ hospitalInsurancePct: e.target.value })} />
        </div>
      </Group>

      <Group title="موظفو البند">
        <Select label="نطاق الموظفين" value={f.scope.mode} options={scopeModes}
          onChange={(e) => set({ scope: { mode: e.target.value as PayrollItemScopeMode, ids: [] } })} />
        {f.scope.mode !== "all" && (
          <Field error={errors.scope}>
            <ScopePicker key={f.scope.mode} {...scopeSource[f.scope.mode]} value={f.scope.ids} onChange={(ids) => set({ scope: { mode: f.scope.mode, ids } })} />
          </Field>
        )}
      </Group>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-(--ui-component-gap) rounded-(--ui-radius-md) border border-slate-200 px-(--ui-space-3) pb-(--ui-space-3) pt-(--ui-space-1) dark:border-slate-700">
      <legend className="px-(--ui-space-2) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-primary-800 dark:text-primary-300">{title}</legend>
      {children}
    </fieldset>
  );
}

export default function PayrollItemModal({ open, item, lookups, onClose, onSaved }: {
  open: boolean; item: PayrollItemDef | null; lookups: ScopeLookups; onClose: () => void; onSaved: (it: PayrollItemDef, created: boolean) => void;
}) {
  const [notice, setNotice] = useState("");
  const close = () => { setNotice(""); onClose(); };
  return (
    <Modal
      open={open} onClose={close} size="lg" closeOnBackdrop={false}
      title={item ? "تعديل بند" : "إضافة بند جديد"} subtitle={item ? `الكود ${item.code}` : "تعريف بند استحقاق أو استقطاع"}
      icon={<ClipboardList className="size-4" aria-hidden />}
      footer={
        <div className="flex items-center justify-end gap-(--ui-space-2)">
          <Button type="button" variant="outline" onClick={close}>إلغاء</Button>
          <Button type="submit" form={FORM_ID}>{item ? "حفظ التعديل" : "حفظ البند"}</Button>
        </div>
      }
    >
      {notice && <div role="alert" className="mb-(--ui-component-gap) rounded-(--ui-radius-md) border border-rose-200 bg-rose-50 px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-control) text-rose-900">{notice}</div>}
      <ItemForm item={item} lookups={lookups} onNotice={setNotice} onSaved={(it) => { setNotice(""); onSaved(it, !item); }} />
    </Modal>
  );
}

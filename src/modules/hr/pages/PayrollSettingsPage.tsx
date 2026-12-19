import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Calculator, CheckCircle2, UserCheck, Clock, FileText, Gift, Info, MinusCircle, PlusCircle, Printer, Save, Settings, CalendarDays, ShieldAlert,
} from "lucide-react";
import { Badge, Button, Card, Input, Select, Textarea } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { useAuth } from "../../../auth/AuthContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { listLateSystems } from "../services/lateSystemsStore";
import { listMovementTypes } from "../services/movementTypesStore";
import { MOVEMENT_STATUSES } from "../services/movementsStore";
import { listShifts } from "../services/shiftsStore";
import { CARD_LINE_OPTIONS } from "../services/employeeCardStore";
import {
  CALC_METHODS, CURRENCIES, CYCLES, ERROR_TAB, HOURLY_METHODS, MAX_CYCLE_START_DAY, MONTHLY_METHODS, PAYROLL_RUN_STATUSES,
  SHIFT_METHODS, PAY_BASIS_LABEL, RESPONSIBLE_LABEL, RESPONSIBLE_ROLES, SAME_AS_REVIEW_LABEL, loadPayrollSettings, savePayrollSettings,
  type ResponsibleChoice, type SendResponsibleChoice,
  type BasisPolicy, type LateItem, type MethodOption, type PayBasis, type PayrollSettings, type SettingsErrors, type TypeSetting,
} from "../services/payrollSettingsStore";

type TabId = "general" | "absence" | "overtime" | "allowances" | "deductions" | "approval";

const TABS: { id: TabId; label: string; icon: typeof Settings }[] = [
  { id: "general", label: "عام", icon: Settings },
  { id: "absence", label: "الغياب والتأخير", icon: Clock },
  { id: "overtime", label: "الإضافي", icon: PlusCircle },
  { id: "allowances", label: "البدلات والمكافآت", icon: Gift },
  { id: "deductions", label: "الاستقطاعات", icon: MinusCircle },
  { id: "approval", label: "الاعتماد والصرف", icon: CheckCircle2 },
];

const CYCLE_DAYS = Array.from({ length: MAX_CYCLE_START_DAY }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/* ---------- عناصر صغيرة محلية (لا يوجد Switch في المكونات المشتركة) ---------- */

function Toggle({ checked, onChange, label, hint, disabled }: {
  checked: boolean; onChange?: (v: boolean) => void; label: string; hint?: string; disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-(--ui-space-3) py-(--ui-space-2)">
      <div className="min-w-0">
        <div className="text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) text-slate-800 dark:text-slate-100">{label}</div>
        {hint && <div className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{hint}</div>}
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-(--ui-radius-full) transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:cursor-not-allowed disabled:opacity-60 ${
          checked ? "bg-primary-700 dark:bg-primary-600" : "bg-slate-300 dark:bg-slate-600"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-(--ui-radius-full) bg-white shadow transition-all ${checked ? "end-0.5" : "start-0.5"}`} />
      </button>
    </div>
  );
}

function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const cls = tone === "warn"
    ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
    : "border-primary-100 bg-primary-50 text-primary-900 dark:border-primary-900/50 dark:bg-primary-950/30 dark:text-primary-200";
  const Icon = tone === "warn" ? ShieldAlert : Info;
  return (
    <div role="note" className={`flex items-start gap-(--ui-space-2) rounded-(--ui-radius-md) border px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-helper) ${cls}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

const Grid = ({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) => (
  <div className={`grid gap-(--ui-section-gap) ${cols === 3 ? "md:grid-cols-2 xl:grid-cols-3" : "lg:grid-cols-2"}`}>{children}</div>
);

const Stack = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-(--ui-component-gap)">{children}</div>;

/* ---------- بطاقة سياسة حسب أساس الراتب (الغياب والإجازة بدون راتب) ---------- */

function PolicyRow<M extends string>({ basis, options, value, onChange }: {
  basis: PayBasis; options: MethodOption<Exclude<M, "unset">>[];
  value: { enabled: boolean; method: M }; onChange: (v: { enabled: boolean; method: M }) => void;
}) {
  const picked = options.find((o) => o.id === value.method);
  return (
    <div className="rounded-(--ui-radius-md) border border-slate-100 p-(--ui-space-3) dark:border-slate-800">
      <div className="mb-(--ui-space-2) flex items-center justify-between gap-(--ui-space-2)">
        <span className="text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">{PAY_BASIS_LABEL[basis]}</span>
        <Badge tone={value.enabled ? "emerald" : "slate"} size="sm">{value.enabled ? "مفعّلة" : "غير مفعّلة"}</Badge>
      </div>
      <Select
        label="طريقة حساب الخصم"
        value={value.method === "unset" ? "" : value.method}
        placeholder="لم تُحدَّد بعد"
        options={options.map((o) => ({ value: o.id, label: o.label }))}
        onChange={(e) => {
          const method = (e.target.value || "unset") as M;
          // تغيير الطريقة أو مسحها يوقف السياسة حتى تُفعَّل صراحةً.
          onChange({ enabled: false, method });
        }}
      />
      {picked && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{picked.hint}</p>}
      <Toggle
        label="تفعيل هذه السياسة" disabled={!value.method || value.method === "unset"}
        hint={value.method && value.method !== "unset" ? undefined : "حدّد الطريقة أولاً. لا تُطبَّق أي سياسة قبل ضبطها وتفعيلها وحفظها."}
        checked={value.enabled} onChange={(enabled) => onChange({ ...value, enabled })}
      />
    </div>
  );
}

function BasisPolicyCard({ title, icon, subtitle, value, onChange }: {
  title: string; icon: ReactNode; subtitle: string; value: BasisPolicy; onChange: (v: BasisPolicy) => void;
}) {
  return (
    <Card title={title} subtitle={subtitle} icon={icon}>
      <Stack>
        <PolicyRow basis="monthly" options={MONTHLY_METHODS} value={value.monthly} onChange={(monthly) => onChange({ ...value, monthly })} />
        <PolicyRow basis="hourly" options={HOURLY_METHODS} value={value.hourly} onChange={(hourly) => onChange({ ...value, hourly })} />
        <PolicyRow basis="shift" options={SHIFT_METHODS} value={value.shift} onChange={(shift) => onChange({ ...value, shift })} />
      </Stack>
    </Card>
  );
}

function LateCard({ title, subtitle, icon, value, onChange, systems, error }: {
  title: string; subtitle: string; icon: ReactNode; value: LateItem; onChange: (v: LateItem) => void;
  systems: { id: string; name: string }[]; error?: string;
}) {
  return (
    <Card title={title} subtitle={subtitle} icon={icon}>
      <Stack>
        <Toggle label="تفعيل الخصم" checked={value.enabled} onChange={(enabled) => onChange({ ...value, enabled })} hint="يعتمد على أنظمة التأخير المسجّلة في الإعدادات." />
        <Select
          label="نظام التأخير المستخدم" value={value.source}
          options={[{ value: "employeeCard", label: "نظام التأخير المربوط بكارت كل موظف" }, { value: "fixedSystem", label: "نظام محدد لكل الموظفين" }]}
          onChange={(e) => onChange({ ...value, source: e.target.value as LateItem["source"] })}
        />
        {value.source === "fixedSystem" && (
          <Select
            label="النظام" value={value.systemId} placeholder="اختر نظام التأخير" error={error}
            options={systems.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(e) => onChange({ ...value, systemId: e.target.value })}
          />
        )}
        {systems.length === 0 && <Notice tone="warn">لا توجد أنظمة تأخير مسجّلة. أضفها من الإعدادات ← الموارد البشرية ← أنظمة التأخير.</Notice>}
      </Stack>
    </Card>
  );
}

/* ---------- إعدادات أنواع الحركات ---------- */

function TypesList({ names, value, onChange, empty }: {
  names: string[]; value: Record<string, TypeSetting>; onChange: (v: Record<string, TypeSetting>) => void; empty: string;
}) {
  if (names.length === 0) return <p className="text-(length:--ui-font-size-helper) text-slate-500">{empty}</p>;
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {names.map((n) => (
        <Toggle key={n} label={n} checked={value[n]?.include ?? false}
          hint={value[n]?.include ? "تُدرج الحركات المعتمدة من هذا النوع في الرواتب." : "غير مُدرج في الرواتب."}
          onChange={(include) => onChange({ ...value, [n]: { include } })} />
      ))}
    </div>
  );
}

/* ---------- الصفحة ---------- */

export default function PayrollSettingsPage() {
  const { user } = useAuth();
  const [saved, setSaved] = useState<PayrollSettings>(loadPayrollSettings);
  const [draft, setDraft] = useState<PayrollSettings>(saved);
  const [tab, setTab] = useState<TabId>("general");
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useWindowDirty(dirty);

  // مصادر القراءة فقط من الشاشات الأخرى (لا تُكتب هنا).
  const lateSystems = useMemo(() => listLateSystems().map((s) => ({ id: s.id, name: s.name })), []);
  const movementTypes = useMemo(() => listMovementTypes(), []);
  const additionNames = useMemo(() => [...new Set(movementTypes.filter((t) => t.kind === "addition").map((t) => t.name))], [movementTypes]);
  const deductionNames = useMemo(() => [...new Set(movementTypes.filter((t) => t.kind === "deduction").map((t) => t.name))], [movementTypes]);
  const shiftOvertime = useMemo(() => {
    const days = listShifts().flatMap((s) => s.days).filter((d) => d.autoOvertime);
    return { count: days.length, factors: [...new Set(days.map((d) => d.overtimeFactor))].sort((a, b) => a - b) };
  }, []);

  const set = useCallback((fn: (d: PayrollSettings) => PayrollSettings) => { setDraft((d) => fn(d)); setNotice(null); }, []);
  const setGeneral = (p: Partial<PayrollSettings["general"]>) => set((d) => ({ ...d, general: { ...d.general, ...p } }));
  const setAbsenceLate = (p: Partial<PayrollSettings["absenceLate"]>) => set((d) => ({ ...d, absenceLate: { ...d.absenceLate, ...p } }));
  const setOvertime = (p: Partial<PayrollSettings["overtime"]>) => set((d) => ({ ...d, overtime: { ...d.overtime, ...p } }));
  const setAllowances = (p: Partial<PayrollSettings["allowances"]>) => set((d) => ({ ...d, allowances: { ...d.allowances, ...p } }));
  const setDeductions = (p: Partial<PayrollSettings["deductions"]>) => set((d) => ({ ...d, deductions: { ...d.deductions, ...p } }));
  const setApproval = (p: Partial<PayrollSettings["approval"]>) => set((d) => ({ ...d, approval: { ...d.approval, ...p } }));
  const setResponsibles = (p: Partial<PayrollSettings["approval"]["responsibles"]>) =>
    set((d) => ({ ...d, approval: { ...d.approval, responsibles: { ...d.approval.responsibles, ...p } } }));

  function save() {
    const res = savePayrollSettings(draft, user?.name ?? "", lateSystems.map((s) => s.id));
    if (!res.ok) {
      setErrors(res.errors);
      const first = Object.keys(res.errors)[0];
      if (first && ERROR_TAB[first]) setTab(ERROR_TAB[first]);
      setNotice({ ok: false, text: res.storage ? "تعذّر الحفظ: التخزين في المتصفح غير متاح." : "تعذّر الحفظ. راجع الحقول المعلَّمة." });
      return;
    }
    setErrors({});
    setSaved(res.settings);
    setDraft(res.settings);
    setNotice({ ok: true, text: "تم حفظ إعدادات الرواتب." });
  }

  const handlers = useRef({ save, dirty });
  handlers.current = { save, dirty };
  const onSave = useCallback(() => { if (handlers.current.dirty) handlers.current.save(); }, []);
  useToolbarActions([{ id: "save", label: "حفظ", icon: Save, onClick: onSave, shortcut: "Ctrl+S", disabled: !dirty }], [onSave, dirty]);
  useHeaderShortcuts({ save: onSave });

  const g = draft.general;
  const ov = draft.overtime;
  const errCount = (t: TabId) => Object.keys(errors).filter((k) => ERROR_TAB[k] === t).length;

  return (
    <div className="flex flex-col gap-(--ui-section-gap)">
      {/* شريط الحالة وزر الحفظ */}
      <div className="flex flex-wrap items-center justify-between gap-(--ui-component-gap)">
        <div className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400" aria-live="polite">
          {dirty ? "تغييرات غير محفوظة" : saved.updatedAt ? `آخر حفظ: ${new Date(saved.updatedAt).toLocaleString("ar-EG")}${saved.updatedBy ? ` — ${saved.updatedBy}` : ""}` : "لم تُحفظ إعدادات بعد (القيم الظاهرة افتراضية آمنة)."}
        </div>
        <Button icon={<Save className="size-4" aria-hidden />} onClick={onSave} disabled={!dirty}>حفظ التغييرات</Button>
      </div>

      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-(--ui-radius-lg) border px-(--ui-space-3) py-(--ui-space-2) text-(length:--ui-font-size-control) ${
          notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"}`}>{notice.text}</div>
      )}

      {/* التبويبات: تبقى كل الحالة في draft فلا تضيع القيم عند التنقل */}
      <div role="tablist" aria-label="أقسام إعدادات الرواتب" className="grid grid-cols-2 gap-(--ui-space-1) rounded-(--ui-radius-lg) border border-slate-200 bg-white p-(--ui-space-1) sm:grid-cols-3 xl:grid-cols-6 dark:border-slate-800 dark:bg-slate-900">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          const n = errCount(id);
          return (
            <button key={id} type="button" role="tab" id={`pst-${id}`} aria-selected={active} aria-controls={`psp-${id}`} onClick={() => setTab(id)}
              className={`flex h-(--ui-button-height-lg) items-center justify-center gap-(--ui-space-2) rounded-(--ui-radius-md) px-(--ui-space-3) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                active ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200 dark:bg-primary-950/40 dark:text-primary-300 dark:ring-primary-800"
                  : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{label}</span>
              {n > 0 && <span className="rounded-(--ui-radius-full) bg-rose-600 px-1.5 text-(length:--ui-font-size-caption) text-white">{n}</span>}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`psp-${tab}`} aria-labelledby={`pst-${tab}`} className="flex flex-col gap-(--ui-section-gap)">
        {/* ============ عام ============ */}
        {tab === "general" && (
          <>
            <div className="grid gap-(--ui-section-gap) lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
              <Card title="إعدادات الرواتب" icon={<CalendarDays className="size-4" aria-hidden />}>
                <Toggle label="إظهار الرواتب بعد الاعتماد" checked={g.showRunAfterApproval} onChange={(v) => setGeneral({ showRunAfterApproval: v })} />
                <Toggle label="إغلاق الرواتب تلقائياً بعد الصرف" hint="يُغلق الشهر بعد تسجيل الصرف ولا يُعاد فتحه إلا بإجراء صريح." checked={g.autoCloseAfterPayment} onChange={(v) => setGeneral({ autoCloseAfterPayment: v })} />
              </Card>
              <Card title="إعدادات عامة" icon={<Settings className="size-4" aria-hidden />}>
                <div className="grid gap-(--ui-component-gap) sm:grid-cols-3">
                  <Select label="العملة المستخدمة" value={g.currency} options={CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
                    onChange={(e) => setGeneral({ currency: e.target.value as typeof g.currency })} />
                  <Select label="فترة الرواتب" value={g.cycle} options={CYCLES.map((c) => ({ value: c.id, label: c.label }))} onChange={() => undefined} />
                  <Select label="يوم بداية دورة الرواتب" value={String(g.cycleStartDay)} options={CYCLE_DAYS} error={errors["general.cycleStartDay"]}
                    onChange={(e) => setGeneral({ cycleStartDay: Number(e.target.value) })} />
                </div>
              </Card>
              <Card title="إعدادات الطباعة والتصدير" icon={<Printer className="size-4" aria-hidden />}>
                <Toggle label="إظهار شعار المنشأة في قسيمة الراتب" checked={g.print.showLogo} onChange={(v) => setGeneral({ print: { ...g.print, showLogo: v } })} />
                <Toggle label="تضمين تفاصيل التأمينات والضرائب" hint="لا تظهر بيانات فعلية إلا بعد تهيئة التأمينات والضرائب." checked={g.print.includeInsuranceTaxDetails} onChange={(v) => setGeneral({ print: { ...g.print, includeInsuranceTaxDetails: v } })} />
              </Card>
              <Card title="قواعد احتساب الرواتب" icon={<Calculator className="size-4" aria-hidden />}>
                <Select label="طريقة الحساب الافتراضية" value={g.defaultCalcMethod} options={CALC_METHODS.map((m) => ({ value: m.id, label: m.label }))}
                  onChange={(e) => setGeneral({ defaultCalcMethod: e.target.value as typeof g.defaultCalcMethod })} />
              </Card>
            </div>
            <Card title="ملاحظات وتعليمات" icon={<FileText className="size-4" aria-hidden />}>
              <Textarea rows={5} value={g.notes} onChange={(e) => setGeneral({ notes: e.target.value })} placeholder="يمكن إضافة أي ملاحظات أو تعليمات خاصة بسياسة الرواتب هنا..." aria-label="ملاحظات وتعليمات" />
            </Card>
          </>
        )}

        {/* ============ الغياب والتأخير ============ */}
        {tab === "absence" && (
          <>
            <Notice tone="warn">لا تُطبَّق أي سياسة خصم قبل تحديد طريقتها وتفعيلها وحفظها. لا توجد معادلة افتراضية لأي موظف، وكل أساس راتب (شهري، بالساعة، بالشيفت) مستقل عن الآخر.</Notice>
            <Grid>
              <BasisPolicyCard title="خصم الغياب" subtitle="حسب نظام راتب الموظف" icon={<MinusCircle className="size-4" aria-hidden />}
                value={draft.absenceLate.absence} onChange={(absence) => setAbsenceLate({ absence })} />
              <BasisPolicyCard title="خصم الإجازة بدون راتب" subtitle="مستقل عن الغياب ولا يتبع قاعدته تلقائياً" icon={<CalendarDays className="size-4" aria-hidden />}
                value={draft.absenceLate.unpaidLeave} onChange={(unpaidLeave) => setAbsenceLate({ unpaidLeave })} />
            </Grid>
            <Grid>
              <LateCard title="التأخير" subtitle="من أنظمة التأخير الموجودة" icon={<Clock className="size-4" aria-hidden />} systems={lateSystems}
                value={draft.absenceLate.late} error={errors["absence.late.systemId"]} onChange={(late) => setAbsenceLate({ late })} />
              <LateCard title="الانصراف المبكر" subtitle="من أنظمة التأخير الموجودة" icon={<Clock className="size-4" aria-hidden />} systems={lateSystems}
                value={draft.absenceLate.earlyLeave} error={errors["absence.earlyLeave.systemId"]} onChange={(earlyLeave) => setAbsenceLate({ earlyLeave })} />
            </Grid>
          </>
        )}

        {/* ============ الإضافي ============ */}
        {tab === "overtime" && (
          <>
            <Notice>للإضافي مصدر واحد فقط يُختار هنا، حتى لا يُحتسب من الحضور ومن الحركات المعتمدة معاً.</Notice>
            <Grid>
              <Card title="مصدر الإضافي" icon={<PlusCircle className="size-4" aria-hidden />}>
                <Stack>
                  <Select label="يُحتسب الإضافي من" value={ov.source === "unset" ? "" : ov.source} placeholder="لم يُحدَّد بعد" error={errors["overtime.source"]}
                    options={[{ value: "attendance", label: "الحضور والانصراف (معامل الشيفت)" }, { value: "movements", label: "الحركات المعتمدة (خصومات وإضافات)" }]}
                    onChange={(e) => setOvertime({ source: (e.target.value || "unset") as typeof ov.source, enabled: false })} />
                  <Toggle label="تفعيل احتساب الإضافي" checked={ov.enabled} disabled={ov.source === "unset"}
                    hint={ov.source === "unset" ? "حدّد المصدر أولاً." : undefined} onChange={(enabled) => setOvertime({ enabled })} />
                </Stack>
              </Card>
              <Card title="الإضافي العادي" icon={<Clock className="size-4" aria-hidden />}>
                <Stack>
                  <Select label="مصدر المعامل" value={ov.normal.factorSource}
                    options={[{ value: "shift", label: "معامل الإضافي في نظام الشيفت" }, { value: "fixed", label: "معامل ثابت" }]}
                    onChange={(e) => setOvertime({ normal: { ...ov.normal, factorSource: e.target.value as typeof ov.normal.factorSource } })} />
                  {ov.normal.factorSource === "shift" ? (
                    <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
                      {shiftOvertime.count > 0
                        ? `يُقرأ من أنظمة الحضور (${shiftOvertime.count} يوم بإضافي تلقائي، المعاملات الحالية: ${shiftOvertime.factors.join("، ")}).`
                        : "لا توجد أيام شيفت بإضافي تلقائي حالياً. يُضبط المعامل من شاشة مواعيد الشيفتات."}
                    </p>
                  ) : (
                    <Input label="المعامل" inputMode="decimal" value={ov.normal.fixedFactor} error={errors["overtime.normal.fixedFactor"]}
                      onChange={(e) => setOvertime({ normal: { ...ov.normal, fixedFactor: e.target.value } })} />
                  )}
                </Stack>
              </Card>
              <Card title="إضافي أيام الراحة" icon={<CalendarDays className="size-4" aria-hidden />}>
                <Stack>
                  <Input label="المعامل" inputMode="decimal" value={ov.restDay.factor} error={errors["overtime.restDay.factor"]}
                    onChange={(e) => setOvertime({ restDay: { ...ov.restDay, factor: e.target.value } })} />
                  <Toggle label="تفعيل" checked={ov.restDay.enabled} onChange={(enabled) => setOvertime({ restDay: { ...ov.restDay, enabled } })} />
                </Stack>
              </Card>
              <Card title="إضافي العطلات" icon={<CalendarDays className="size-4" aria-hidden />}>
                <Stack>
                  <Input label="المعامل" inputMode="decimal" value={ov.holiday.factor} error={errors["overtime.holiday.factor"]}
                    onChange={(e) => setOvertime({ holiday: { ...ov.holiday, factor: e.target.value } })} />
                  <Toggle label="تفعيل" checked={ov.holiday.enabled} onChange={(enabled) => setOvertime({ holiday: { ...ov.holiday, enabled } })} />
                  <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">شاشة «الإجازات الرسمية» قيد التطوير، فتحديد أيام العطلات سيُربط لاحقاً.</p>
                </Stack>
              </Card>
            </Grid>
          </>
        )}

        {/* ============ البدلات والمكافآت ============ */}
        {tab === "allowances" && (
          <Grid>
            <Card title="أنواع الإضافات" subtitle="من أنواع الحركات الموجودة في «خصومات وإضافات»" icon={<Gift className="size-4" aria-hidden />}>
              <TypesList names={additionNames} value={draft.allowances.types} onChange={(types) => setAllowances({ types })}
                empty="لا توجد أنواع إضافات. تُضاف من شاشة «خصومات وإضافات» وتظهر هنا تلقائياً." />
            </Card>
            <div className="flex flex-col gap-(--ui-section-gap)">
              <Card title="بنود إضافية للراتب (كارت الموظف)" subtitle="اختر البنود التي يأخذ مبلغها من كارت كل موظف ويدخل في مستحقات الراتب" icon={<Gift className="size-4" aria-hidden />}>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {CARD_LINE_OPTIONS.map((o) => {
                    const on = draft.allowances.cardLines[o.id]?.include ?? false;
                    return (
                      <Toggle key={o.id} label={o.label} checked={on}
                        hint={on ? "يُضاف مبلغه من الكارت إلى المستحقات (إن كان البند مفعّلاً في الكارت ومبلغه أكبر من صفر)." : "لا يدخل في الرواتب."}
                        onChange={(include) => setAllowances({ cardLines: { ...draft.allowances.cardLines, [o.id]: { include } } })} />
                    );
                  })}
                </div>
                <p className="mt-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">تنبيه: الراتب الأساسي يُؤخذ أصلاً من نظام المرتب في الكارت، فلا تُفعّل «مرتب أساسى» أو الورديات إلا إذا لم تكن محسوبة فيه، وكذلك «حوافز» و«مكافأت» إن كنت تسجلها كحركات، حتى لا تُحتسب مرتين.</p>
              </Card>
              <Card title="الحركات المحتسبة" icon={<CheckCircle2 className="size-4" aria-hidden />}>
                <p className="mb-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">تنطبق على الإضافات والخصومات معاً: تُحتسب الحركات في الحالات المحددة فقط.</p>
                <div className="flex flex-wrap gap-(--ui-component-gap)">
                  {MOVEMENT_STATUSES.map((s) => {
                    const on = draft.allowances.countedStatuses.includes(s);
                    return (
                      <label key={s} className={`inline-flex h-(--ui-button-height-sm) cursor-pointer items-center gap-(--ui-space-2) rounded-(--ui-radius-md) border px-(--ui-space-3) text-(length:--ui-font-size-control) ${
                        on ? "border-primary-300 bg-primary-50 text-primary-800 dark:border-primary-700 dark:bg-primary-950/40 dark:text-primary-200" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"}`}>
                        <input type="checkbox" className="size-4 accent-primary-700" checked={on}
                          onChange={(e) => setAllowances({ countedStatuses: MOVEMENT_STATUSES.filter((x) => (x === s ? e.target.checked : draft.allowances.countedStatuses.includes(x))) })} />
                        {s}
                      </label>
                    );
                  })}
                </div>
                {errors["allowances.countedStatuses"] && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-600">{errors["allowances.countedStatuses"]}</p>}
              </Card>
              <Card title="تفادي التكرار" icon={<ShieldAlert className="size-4" aria-hidden />}>
                <Stack>
                  <Select label="مصدر الحوافز والمكافآت" value="movements" disabled options={[{ value: "movements", label: "شاشة خصومات وإضافات (الحركات المعتمدة)" }]} />
                  <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">الحوافز والمكافآت تُؤخذ من الحركات المعتمدة في شاشة «خصومات وإضافات»، وبنود كارت الموظف لا تدخل إلا إذا اخترتها في الكارت أعلاه.</p>
                </Stack>
              </Card>
            </div>
          </Grid>
        )}

        {/* ============ الاستقطاعات ============ */}
        {tab === "deductions" && (
          <>
            <Notice tone="warn">التأمينات الاجتماعية والضرائب والسلف غير مهيأة حالياً: لا توجد قواعد ولا مصادر بيانات مكتملة لها في النظام. لا نسب ولا مبالغ ولا معادلات افتراضية، ولن تدخل في أي رواتب قبل تهيئتها في مرحلة لاحقة.</Notice>
            <Grid cols={3}>
              {[
                { t: "التأمينات الاجتماعية", d: "لا توجد نسب أو أوعية احتساب. المتاح في كارت الموظف أرقام وتواريخ تأمينية فقط." },
                { t: "الضرائب", d: "لا توجد شرائح ولا قواعد احتساب." },
                { t: "السلف", d: "لا يوجد سجل سلف ولا شاشة لها بعد." },
              ].map((x) => (
                <Card key={x.t} title={x.t} icon={<MinusCircle className="size-4" aria-hidden />} actions={<Badge tone="amber" size="sm">غير مهيأ</Badge>}>
                  <p className="mb-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{x.d}</p>
                  <Toggle label="التفعيل" checked={false} disabled />
                </Card>
              ))}
            </Grid>
            <Card title="استقطاعات أخرى" subtitle="من أنواع الخصم الموجودة في «خصومات وإضافات»" icon={<MinusCircle className="size-4" aria-hidden />}>
              <TypesList names={deductionNames} value={draft.deductions.types} onChange={(types) => setDeductions({ types })}
                empty="لا توجد أنواع خصم. تُضاف من شاشة «خصومات وإضافات» وتظهر هنا تلقائياً." />
              <p className="mt-(--ui-space-2) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">خصم التأخير والغياب يُضبط في تبويب «الغياب والتأخير»، فلا يُدرج هنا مرة ثانية.</p>
            </Card>
          </>
        )}

        {/* ============ الاعتماد والصرف ============ */}
        {tab === "approval" && (
          <>
            <Notice tone="warn">النظام يعمل حالياً على تخزين المتصفح فقط، بلا خادم مركزي. الاعتماد وسجل المعتمِد هنا محلي لهذا المتصفح ولا يتزامن بين الأجهزة، وليس صلاحية أمنية حقيقية.</Notice>
            <Grid>
              <Card title="خطوات الاعتماد" icon={<CheckCircle2 className="size-4" aria-hidden />}>
                <Toggle label="إعادة احتساب الرواتب قبل الاعتماد" checked={draft.approval.recalcBeforeApproval} onChange={(v) => setApproval({ recalcBeforeApproval: v })} />
                <Toggle label="تأكيد الاعتماد" hint="رسالة تأكيد صريحة قبل اعتماد الرواتب." checked={draft.approval.requireConfirmation} onChange={(v) => setApproval({ requireConfirmation: v })} />
                <Toggle label="تسجيل تاريخ الاعتماد والمستخدم" hint="المستخدم المسجَّل هو مستخدم الجلسة الحالية." checked={draft.approval.recordApprover} onChange={(v) => setApproval({ recordApprover: v })} />
                <Toggle label="حفظ نسخة ثابتة (Snapshot) وقت الاعتماد" hint="إلزامي." checked disabled />
                <Toggle label="منع تعديل الرواتب المعتمدة" hint="إلزامي." checked disabled />
              </Card>
              <Card title="تحديد المسؤولين عن دورة الرواتب" subtitle="لكل مرحلة جهة مستقلة؛ يمكن اختيار جهات مختلفة." icon={<UserCheck className="size-4" aria-hidden />}>
                <Stack>
                  <Select label="مراجعة واعتماد الرواتب" hint="الجهة المسؤولة عن مراجعة الرواتب واعتمادها." value={draft.approval.responsibles.review} placeholder="لم يُحدَّد بعد"
                    options={RESPONSIBLE_ROLES.map((r) => ({ value: r.id, label: r.label }))}
                    onChange={(e) => setResponsibles({ review: e.target.value as ResponsibleChoice })} />
                  <Select label="إرسال الرواتب للصرف"
                    hint={draft.approval.responsibles.send === "sameAsReview"
                      ? (draft.approval.responsibles.review ? `مرتبط بإعداد المراجعة والاعتماد — حالياً: ${RESPONSIBLE_LABEL[draft.approval.responsibles.review]}.` : "مرتبط بإعداد المراجعة والاعتماد، وهو غير محدَّد بعد.")
                      : "الجهة المسؤولة عن إرسال الرواتب بعد اعتمادها إلى مرحلة الصرف."}
                    value={draft.approval.responsibles.send} placeholder="لم يُحدَّد بعد"
                    options={[...RESPONSIBLE_ROLES.map((r) => ({ value: r.id, label: r.label })), { value: "sameAsReview", label: SAME_AS_REVIEW_LABEL }]}
                    onChange={(e) => setResponsibles({ send: e.target.value as SendResponsibleChoice })} />
                  <Select label="تسجيل عملية الصرف" hint="الجهة المسؤولة عن تسجيل الصرف الفعلي للرواتب." value={draft.approval.responsibles.disburse} placeholder="لم يُحدَّد بعد"
                    options={RESPONSIBLE_ROLES.map((r) => ({ value: r.id, label: r.label }))}
                    onChange={(e) => setResponsibles({ disburse: e.target.value as ResponsibleChoice })} />
                  <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">
                    تُحفظ هذه الاختيارات للاستخدام مع نظام الصلاحيات عند تطويره، ولا تمنع المستخدم admin من أي إجراء حالياً.
                  </p>
                </Stack>
              </Card>
              <Card title="حالات الرواتب" icon={<FileText className="size-4" aria-hidden />}>
                <div className="flex flex-col gap-(--ui-component-gap)">
                  {PAYROLL_RUN_STATUSES.map((s) => (
                    <div key={s.id} className="flex items-start gap-(--ui-space-3)">
                      <Badge tone={s.id === "approved" ? "emerald" : s.id === "ready" ? "sky" : "slate"}>{s.label}</Badge>
                      <p className="text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{s.hint}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </Grid>
          </>
        )}
      </div>
    </div>
  );
}

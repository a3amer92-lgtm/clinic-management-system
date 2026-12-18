import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { Badge, Button, Input, Select, Textarea } from "../../../shared/ui";
import PageHeader from "../../../shared/ui/PageHeader";
import { useAuth } from "../../../auth/AuthContext";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import {
  CLAUSE_VARIABLES, DURATION_UNIT_LABEL, MAX_ALERT_DAYS, MAX_PREFIX, MAX_PROBATION_DAYS, MAX_SERIAL_DIGITS, MIN_SERIAL_DIGITS,
  POLICY_ROLES, POLICY_TABS, RENEWAL_MODES, SAMPLE_VALUES, fallbackDuration, formatContractNumber, loadContractPolicy,
  newPolicyId, peekNextContractNumber, renderClauseText, saveContractPolicy, validatePolicy,
  type ContractClause, type ContractPolicy, type ContractTypeSetting, type Duration, type DurationUnit, type PolicyTab,
} from "../services/contractPolicyStore";
import type { ApproverId } from "../services/leaveTypesStore";

const cardClass = "rounded-(--ui-radius-lg) border border-slate-200 bg-white p-(--ui-card-padding) dark:border-slate-800 dark:bg-slate-900";
const titleClass = "text-(length:--ui-font-size-subsection-title) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100";
const helperClass = "text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-1";
const checkClass = `h-(--ui-checkbox-size) w-(--ui-checkbox-size) shrink-0 cursor-pointer accent-primary-700 dark:accent-primary-500 disabled:cursor-default disabled:opacity-40 ${focusRing}`;
const iconBtn = `inline-flex h-8 w-8 items-center justify-center rounded-(--ui-radius-md) text-slate-500 hover:bg-slate-100 hover:text-primary-700 disabled:pointer-events-none disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`;

const toDigits = (v: string, max = 3) =>
  v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, max);

const UNIT_OPTIONS = (Object.keys(DURATION_UNIT_LABEL) as DurationUnit[]).map((u) => ({ value: u, label: DURATION_UNIT_LABEL[u] }));

function Check({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className={`inline-flex items-center gap-(--ui-space-2) text-(length:--ui-font-size-control) text-slate-700 dark:text-slate-200 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" className={checkClass} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** مجموعة أدوار قابلة للتحديد المتعدد (من قائمة الأدوار الموجودة). */
function RoleChips({ label, value, onChange, disabled, error }: { label: string; value: ApproverId[]; onChange: (v: ApproverId[]) => void; disabled?: boolean; error?: string }) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-(--ui-space-1) text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">{label}</legend>
      <div className="flex flex-wrap gap-(--ui-space-2)">
        {POLICY_ROLES.map((r) => {
          const on = value.includes(r.id);
          return (
            <label key={r.id} className={`flex h-(--ui-button-height-sm) cursor-pointer items-center rounded-full border px-(--ui-space-3) text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary-400 ${disabled ? "opacity-50" : ""} ${
              on ? "border-primary-700 bg-primary-700 text-white dark:border-primary-600 dark:bg-primary-600" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== r.id) : [...value, r.id])} />
              {r.label}
            </label>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{error}</p>}
    </fieldset>
  );
}

function DurationField({ value, onChange, error, label }: { value: Duration | null; onChange: (d: Duration) => void; error?: string; label: string }) {
  const v = value ?? fallbackDuration();
  return (
    <div>
      <div className="flex items-center gap-(--ui-space-2)">
        <Input aria-label={`${label} — المدة`} fullWidth={false} className="w-20 text-center tabular-nums" dir="ltr" inputMode="numeric" value={value && value.value > 0 ? value.value : ""}
          error={error ? " " : undefined} onChange={(e) => onChange({ ...v, value: Number(toDigits(e.target.value)) || 0 })} />
        <Select aria-label={`${label} — الوحدة`} fullWidth={false} className="w-24" options={UNIT_OPTIONS} value={v.unit} onChange={(e) => onChange({ ...v, unit: e.target.value as DurationUnit })} />
      </div>
      {error && <p role="alert" className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{error}</p>}
    </div>
  );
}

export default function ContractPolicyPage() {
  const { user } = useAuth();
  const [saved, setSaved] = useState(loadContractPolicy);
  const [draft, setDraft] = useState(saved);
  const [tab, setTab] = useState<PolicyTab>("types");
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [newType, setNewType] = useState("");
  const [newDay, setNewDay] = useState("");
  const [preview, setPreview] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const issues = useMemo(() => validatePolicy(draft), [draft]);
  const shown = attempted ? issues : [];
  const err = (key: string) => shown.find((i) => i.key === key)?.message;
  const tabHasIssue = (t: PolicyTab) => shown.some((i) => i.tab === t);

  const update = (fn: (p: ContractPolicy) => ContractPolicy) => { setNotice(null); setDraft(fn); };
  const patchType = (id: string, patch: Partial<ContractTypeSetting>) =>
    update((p) => ({ ...p, types: p.types.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const patchClause = (id: string, patch: Partial<ContractClause>) =>
    update((p) => ({ ...p, clauses: p.clauses.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  function save() {
    if (!dirty) return;
    const clean: ContractPolicy = {
      ...draft,
      types: draft.types.map((t) => ({ ...t, name: t.name.replace(/\s+/g, " ").trim() })),
      clauses: draft.clauses.map((c) => ({ ...c, title: c.title.trim(), body: c.body.trim() })),
    };
    const list = validatePolicy(clean);
    if (list.length) {
      setAttempted(true);
      setTab(list[0].tab);
      setNotice({ ok: false, text: `تعذّر الحفظ: ${list[0].message}${list.length > 1 ? ` (و${list.length - 1} ملاحظة أخرى)` : ""}` });
      return;
    }
    const fresh = saveContractPolicy(clean, user?.name ?? null);
    if (!fresh) { setNotice({ ok: false, text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." }); return; }
    setSaved(fresh);
    setDraft(fresh);
    setAttempted(false);
    setNotice({ ok: true, text: "تم حفظ إعدادات سياسة العقود." });
  }
  function discard() { setDraft(saved); setAttempted(false); setNotice(null); }

  // الحفظ من زر «حفظ» في الهيدر (و Ctrl+S) وتنبيه عند إغلاق الشاشة بتغييرات غير محفوظة، كبقية شاشات HR.
  const saveRef = useRef(save);
  saveRef.current = save;
  const onSave = useCallback(() => saveRef.current(), []);
  useWindowDirty(dirty);
  useToolbarActions([{ id: "save", label: "حفظ", icon: Save, onClick: onSave, shortcut: "Ctrl+S", disabled: !dirty }], [onSave, dirty]);
  useHeaderShortcuts({ save: onSave });

  // تنقل التبويبات بالأسهم (RTL: السهم الأيسر = التالي).
  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = POLICY_TABS.findIndex((t) => t.id === tab);
    const last = POLICY_TABS.length - 1;
    const next = e.key === "ArrowLeft" ? Math.min(i + 1, last) : e.key === "ArrowRight" ? Math.max(i - 1, 0) : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(POLICY_TABS[next].id);
    tabRefs.current[POLICY_TABS[next].id]?.focus();
  }

  const year = new Date().getFullYear();
  const numberingNext = useMemo(() => peekNextContractNumber(draft.numbering, year), [draft.numbering, year]);
  const timedTypes = draft.types.filter((t) => t.requiresEndDate);

  /* ------------------------------ المحتوى ------------------------------ */

  const panels: Record<PolicyTab, ReactNode> = {
    types: (
      <div className="space-y-(--ui-space-3)">
        <div>
          <h2 className={titleClass}>أنواع العقود المتاحة</h2>
          <p className={helperClass}>النوع المعطّل لا يظهر عند إنشاء عقد جديد ولا يُقبل تسجيله. يمكن إضافة أنواع جديدة دون تغيير الشاشة.</p>
        </div>
        <ul className="divide-y divide-slate-100 rounded-(--ui-radius-md) border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {draft.types.map((t) => {
            const removable = !t.builtin && !saved.types.some((s) => s.id === t.id);
            return (
              <li key={t.id} className="flex flex-wrap items-start gap-(--ui-space-3) p-(--ui-space-3)">
                <div className="flex h-(--ui-input-height) items-center">
                  <input type="checkbox" className={checkClass} aria-label={`تفعيل ${t.name || "النوع"}`} checked={t.enabled} onChange={(e) => patchType(t.id, { enabled: e.target.checked })} />
                </div>
                <div className="min-w-48 flex-1">
                  <Input aria-label="اسم النوع" value={t.name} error={err(`types.${t.id}.name`)} onChange={(e) => patchType(t.id, { name: e.target.value })} />
                </div>
                <div className="flex h-(--ui-input-height) items-center gap-(--ui-space-2)">
                  <Badge tone={t.enabled ? "emerald" : "slate"}>{t.enabled ? "مفعّل" : "معطّل"}</Badge>
                  <Badge tone={t.builtin ? "sky" : "violet"}>{t.builtin ? "أساسي" : "مضاف"}</Badge>
                  {removable && (
                    <button type="button" className={`${iconBtn} hover:text-rose-600!`} aria-label={`حذف ${t.name || "النوع"}`} title="حذف (قبل الحفظ فقط)"
                      onClick={() => update((p) => ({ ...p, types: p.types.filter((x) => x.id !== t.id) }))}><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {err("types.enabled") && <p role="alert" className="text-(length:--ui-font-size-helper) text-rose-500">{err("types.enabled")}</p>}
        <form className="flex flex-wrap items-end gap-(--ui-space-2)" onSubmit={(e) => {
          e.preventDefault();
          const name = newType.replace(/\s+/g, " ").trim();
          if (!name) return;
          update((p) => ({ ...p, types: [...p.types, { id: newPolicyId("ct"), name, builtin: false, enabled: true, requiresEndDate: true, defaultDuration: fallbackDuration(), renewalDuration: fallbackDuration() }] }));
          setNewType("");
        }}>
          <div className="w-64 max-w-full"><Input label="إضافة نوع جديد" placeholder="اسم نوع العقد" maxLength={40} value={newType} onChange={(e) => setNewType(e.target.value)} /></div>
          <Button type="submit" variant="outline" icon={<Plus className="h-4 w-4" />} disabled={!newType.trim()}>إضافة</Button>
        </form>
      </div>
    ),

    durations: (
      <div className="space-y-(--ui-space-3)">
        <div>
          <h2 className={titleClass}>المدد الافتراضية حسب نوع العقد</h2>
          <p className={helperClass}>لكل نوع مدته الخاصة. العقد غير محدد المدة لا يحتاج تاريخ انتهاء، وتُحسب نهاية العقد الافتراضية من تاريخ البداية.</p>
        </div>
        <ul className="divide-y divide-slate-100 rounded-(--ui-radius-md) border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {draft.types.map((t) => (
            <li key={t.id} className={`flex flex-wrap items-start gap-(--ui-space-4) p-(--ui-space-3) ${t.enabled ? "" : "opacity-60"}`}>
              <div className="flex h-(--ui-input-height) w-48 items-center text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) text-slate-800 dark:text-slate-100">{t.name}</div>
              <div className="flex h-(--ui-input-height) items-center">
                <Check checked={t.requiresEndDate} onChange={(v) => patchType(t.id, v
                  ? { requiresEndDate: true, defaultDuration: t.defaultDuration ?? fallbackDuration(), renewalDuration: t.renewalDuration ?? fallbackDuration() }
                  : { requiresEndDate: false, defaultDuration: null, renewalDuration: null })}>يلزم تاريخ انتهاء</Check>
              </div>
              {t.requiresEndDate
                ? <DurationField label={t.name} value={t.defaultDuration} error={err(`durations.${t.id}`)} onChange={(d) => patchType(t.id, { defaultDuration: d })} />
                : <div className={`flex h-(--ui-input-height) items-center ${helperClass}`}>مفتوح — بلا تاريخ انتهاء إلزامي</div>}
            </li>
          ))}
        </ul>
      </div>
    ),

    probation: (
      <div className="max-w-xl space-y-(--ui-space-4)">
        <div>
          <h2 className={titleClass}>فترة الاختبار الافتراضية</h2>
          <p className={helperClass}>تُطبَّق على العقود الجديدة عند إنشائها.</p>
        </div>
        <Check checked={draft.probation.enabled} onChange={(v) => update((p) => ({ ...p, probation: { ...p.probation, enabled: v } }))}>تفعيل فترة الاختبار</Check>
        <div className="w-48">
          <Input label="المدة الافتراضية (بالأيام)" required dir="ltr" inputMode="numeric" className="tabular-nums" disabled={!draft.probation.enabled}
            hint={`من 1 إلى ${MAX_PROBATION_DAYS} يوماً`} error={err("probation.days")}
            value={draft.probation.days > 0 ? draft.probation.days : ""} onChange={(e) => update((p) => ({ ...p, probation: { ...p.probation, days: Number(toDigits(e.target.value)) || 0 } }))} />
        </div>
        <Check checked={draft.probation.allowOverride} disabled={!draft.probation.enabled} onChange={(v) => update((p) => ({ ...p, probation: { ...p.probation, allowOverride: v } }))}>
          السماح بتغيير المدة في عقد الموظف عند الإنشاء
        </Check>
      </div>
    ),

    alerts: (
      <div className="max-w-2xl space-y-(--ui-space-4)">
        <div>
          <h2 className={titleClass}>تنبيهات انتهاء العقود</h2>
          <p className={helperClass}>تُحسب مواعيد التنبيه من تاريخ الانتهاء الفعلي لكل عقد، وتنطبق على الأنواع التي يلزمها تاريخ انتهاء فقط.</p>
        </div>
        <Check checked={draft.alerts.enabled} onChange={(v) => update((p) => ({ ...p, alerts: { ...p.alerts, enabled: v } }))}>تفعيل تنبيهات انتهاء العقود</Check>
        <div className={draft.alerts.enabled ? "" : "pointer-events-none opacity-50"}>
          <div className="mb-(--ui-space-1) text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">مواعيد التنبيه قبل الانتهاء (بالأيام)</div>
          <div className="flex flex-wrap items-center gap-(--ui-space-2)">
            {draft.alerts.daysBefore.map((n) => (
              <span key={n} className="inline-flex h-(--ui-button-height-sm) items-center gap-(--ui-space-2) rounded-full bg-primary-700 ps-(--ui-space-3) pe-(--ui-space-2) text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-semibold) tabular-nums text-white dark:bg-primary-600">
                {n} يوماً
                <button type="button" aria-label={`حذف تنبيه ${n} يوماً`} className={`rounded-full ${focusRing}`} onClick={() => update((p) => ({ ...p, alerts: { ...p.alerts, daysBefore: p.alerts.daysBefore.filter((x) => x !== n) } }))}><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
            {draft.alerts.daysBefore.length === 0 && <span className={helperClass}>لا توجد مواعيد.</span>}
          </div>
          <form className="mt-(--ui-space-3) flex items-end gap-(--ui-space-2)" onSubmit={(e) => {
            e.preventDefault();
            const n = Number(toDigits(newDay));
            if (!n || n > MAX_ALERT_DAYS) { setNotice({ ok: false, text: `أدخل موعداً من 1 إلى ${MAX_ALERT_DAYS} يوماً.` }); return; }
            if (draft.alerts.daysBefore.includes(n)) { setNotice({ ok: false, text: `موعد ${n} يوماً مضاف من قبل.` }); return; }
            update((p) => ({ ...p, alerts: { ...p.alerts, daysBefore: [...p.alerts.daysBefore, n].sort((a, b) => b - a) } }));
            setNewDay("");
          }}>
            <div className="w-40"><Input label="إضافة موعد (أيام)" dir="ltr" inputMode="numeric" className="tabular-nums" placeholder="مثال: 45" value={newDay} onChange={(e) => setNewDay(toDigits(e.target.value))} /></div>
            <Button type="submit" variant="outline" icon={<Plus className="h-4 w-4" />} disabled={!newDay}>إضافة</Button>
          </form>
          {err("alerts.days") && <p role="alert" className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{err("alerts.days")}</p>}
          <div className="mt-(--ui-space-4)">
            <RoleChips label="الجهات التي تستقبل التنبيهات" value={draft.alerts.recipients} error={err("alerts.recipients")}
              onChange={(v) => update((p) => ({ ...p, alerts: { ...p.alerts, recipients: v } }))} />
          </div>
        </div>
      </div>
    ),

    renewal: (
      <div className="max-w-3xl space-y-(--ui-space-4)">
        <div>
          <h2 className={titleClass}>سياسة تجديد العقود</h2>
          <p className={helperClass}>حفظ هذه الإعدادات لا ينشئ عقداً ولا يمدّد عقداً معتمداً؛ يتم التجديد من شاشة العقود وفق دورة الاعتماد والصلاحيات ويُسجَّل هناك.</p>
        </div>
        <div role="radiogroup" aria-label="طريقة التجديد" className="grid gap-(--ui-space-2) md:grid-cols-3">
          {RENEWAL_MODES.map((m) => {
            const on = draft.renewal.mode === m.id;
            return (
              <label key={m.id} className={`cursor-pointer rounded-(--ui-radius-md) border p-(--ui-space-3) transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary-400 ${on ? "border-primary-600 bg-primary-50 dark:bg-primary-950/30" : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"}`}>
                <span className="flex items-center gap-(--ui-space-2) text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">
                  <input type="radio" name="renewal-mode" className={checkClass} checked={on} onChange={() => update((p) => ({ ...p, renewal: { mode: m.id } }))} />
                  {m.label}
                </span>
                <span className={`mt-(--ui-space-1) block ${helperClass}`}>{m.hint}</span>
              </label>
            );
          })}
        </div>
        <div>
          <h3 className={`${titleClass} mb-(--ui-space-2)`}>مدة التجديد الافتراضية حسب النوع</h3>
          {timedTypes.length === 0 ? <p className={helperClass}>لا توجد أنواع يلزمها تاريخ انتهاء.</p> : (
            <ul className="divide-y divide-slate-100 rounded-(--ui-radius-md) border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {timedTypes.map((t) => (
                <li key={t.id} className={`flex flex-wrap items-start gap-(--ui-space-4) p-(--ui-space-3) ${t.enabled ? "" : "opacity-60"}`}>
                  <div className="flex h-(--ui-input-height) w-48 items-center text-(length:--ui-font-size-control) font-(weight:--ui-font-weight-medium) text-slate-800 dark:text-slate-100">{t.name}</div>
                  <DurationField label={`تجديد ${t.name}`} value={t.renewalDuration} error={err(`renewal.${t.id}`)} onChange={(d) => patchType(t.id, { renewalDuration: d })} />
                </li>
              ))}
            </ul>
          )}
          <p className={`mt-(--ui-space-2) ${helperClass}`}>العقد غير محدد المدة لا يُجدَّد.</p>
        </div>
      </div>
    ),

    clauses: (
      <div className="space-y-(--ui-space-3)">
        <div className="flex flex-wrap items-start justify-between gap-(--ui-space-3)">
          <div>
            <h2 className={titleClass}>البنود والشروط الافتراضية</h2>
            <p className={helperClass}>تظهر البنود المفعّلة بهذا الترتيب في مستند العقد. استخدم المتغيرات لإدراج بيانات الموظف والعقد.</p>
          </div>
          <div className="flex items-center gap-(--ui-space-3)">
            <Check checked={preview} onChange={setPreview}>معاينة بقيم تجريبية</Check>
            <Button variant="outline" icon={<Plus className="h-4 w-4" />}
              onClick={() => update((p) => ({ ...p, clauses: [...p.clauses, { id: newPolicyId("cl"), title: "", body: "", enabled: true }] }))}>إضافة بند</Button>
          </div>
        </div>
        {draft.clauses.length === 0 && <p className={`rounded-(--ui-radius-md) border border-dashed border-slate-300 p-(--ui-space-4) text-center dark:border-slate-700 ${helperClass}`}>لا توجد بنود. أضف بنداً ليظهر في مستندات العقود.</p>}
        <ol className="space-y-(--ui-space-2)">
          {draft.clauses.map((c, i) => (
            <li key={c.id} className={`rounded-(--ui-radius-md) border border-slate-200 p-(--ui-space-3) dark:border-slate-700 ${c.enabled ? "" : "bg-slate-50 dark:bg-slate-800/40"}`}>
              <div className="flex flex-wrap items-start gap-(--ui-space-2)">
                <span className="flex h-(--ui-input-height) w-6 items-center justify-center text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-semibold) tabular-nums text-slate-500">{i + 1}</span>
                <div className="min-w-48 flex-1"><Input aria-label={`عنوان البند ${i + 1}`} placeholder="عنوان البند" maxLength={80} value={c.title} error={err(`clauses.${c.id}.title`)} onChange={(e) => patchClause(c.id, { title: e.target.value })} /></div>
                <div className="flex h-(--ui-input-height) items-center gap-(--ui-space-1)">
                  <Check checked={c.enabled} onChange={(v) => patchClause(c.id, { enabled: v })}>مفعّل</Check>
                  <button type="button" className={iconBtn} aria-label="تحريك لأعلى" title="تحريك لأعلى" disabled={i === 0}
                    onClick={() => update((p) => { const a = [...p.clauses]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return { ...p, clauses: a }; })}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" className={iconBtn} aria-label="تحريك لأسفل" title="تحريك لأسفل" disabled={i === draft.clauses.length - 1}
                    onClick={() => update((p) => { const a = [...p.clauses]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return { ...p, clauses: a }; })}><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" className={`${iconBtn} hover:text-rose-600!`} aria-label={`حذف البند ${i + 1}`} title="حذف"
                    onClick={() => update((p) => ({ ...p, clauses: p.clauses.filter((x) => x.id !== c.id) }))}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="mt-(--ui-space-2)">
                <Textarea id={`cl-body-${c.id}`} aria-label={`نص البند ${i + 1}`} rows={3} maxLength={2000} placeholder="نص البند" value={c.body} error={err(`clauses.${c.id}.body`)} onChange={(e) => patchClause(c.id, { body: e.target.value })} />
              </div>
              <div className="mt-(--ui-space-2) flex flex-wrap items-center gap-(--ui-space-1)">
                <span className={helperClass}>إدراج متغير:</span>
                {CLAUSE_VARIABLES.map((v) => (
                  <button key={v.id} type="button" title={`{{${v.id}}}`}
                    className={`h-6 rounded-full border border-slate-300 bg-white px-(--ui-space-2) text-(length:--ui-font-size-caption) text-slate-600 hover:bg-primary-50 hover:text-primary-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${focusRing}`}
                    onClick={() => {
                      const el = document.getElementById(`cl-body-${c.id}`) as HTMLTextAreaElement | null;
                      const at = el?.selectionStart ?? c.body.length;
                      const end = el?.selectionEnd ?? at;
                      const token = `{{${v.id}}}`;
                      patchClause(c.id, { body: c.body.slice(0, at) + token + c.body.slice(end) });
                      requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + token.length, at + token.length); });
                    }}>{v.label}</button>
                ))}
              </div>
              {preview && c.body.trim() && (
                <p className={`mt-(--ui-space-2) rounded-(--ui-radius-md) bg-slate-50 p-(--ui-space-3) text-(length:--ui-font-size-control) leading-6 text-slate-700 dark:bg-slate-800/60 dark:text-slate-200`}>
                  {renderClauseText(c.body, SAMPLE_VALUES)}
                </p>
              )}
            </li>
          ))}
        </ol>
        <p className={helperClass}>إحلال المتغيرات بقيمها الفعلية يتم عند توليد مستند العقد من شاشة عقود العاملين.</p>
      </div>
    ),

    approval: (
      <div className="max-w-3xl space-y-(--ui-space-4)">
        <div>
          <h2 className={titleClass}>سياسة اعتماد العقود</h2>
          <p className={helperClass}>الجهات هنا هي أدوار النظام الموجودة، ولا يُنشأ نظام صلاحيات موازٍ؛ يُطبَّق الاعتماد الفعلي من شاشة العقود وفق صلاحيات المستخدمين.</p>
        </div>
        <Check checked={draft.approval.required} onChange={(v) => update((p) => ({ ...p, approval: { ...p.approval, required: v } }))}>يحتاج العقد إلى اعتماد قبل تفعيله</Check>
        <div className={`grid gap-(--ui-space-4) ${draft.approval.required ? "" : "opacity-50"}`}>
          <RoleChips label="من يملك صلاحية إنشاء العقود" value={draft.approval.creators} disabled={!draft.approval.required} error={err("approval.creators")} onChange={(v) => update((p) => ({ ...p, approval: { ...p.approval, creators: v } }))} />
          <RoleChips label="من يملك صلاحية المراجعة (اختياري)" value={draft.approval.reviewers} disabled={!draft.approval.required} onChange={(v) => update((p) => ({ ...p, approval: { ...p.approval, reviewers: v } }))} />
          <RoleChips label="من يملك صلاحية الاعتماد" value={draft.approval.approvers} disabled={!draft.approval.required} error={err("approval.approvers")} onChange={(v) => update((p) => ({ ...p, approval: { ...p.approval, approvers: v } }))} />
          <Check checked={draft.approval.preventSelfApproval} disabled={!draft.approval.required} onChange={(v) => update((p) => ({ ...p, approval: { ...p.approval, preventSelfApproval: v } }))}>
            منع المستخدم من اعتماد عقد أنشأه بنفسه
          </Check>
        </div>
      </div>
    ),

    numbering: (
      <div className="max-w-2xl space-y-(--ui-space-4)">
        <div>
          <h2 className={titleClass}>ترقيم العقود</h2>
          <p className={helperClass}>يُولَّد رقم العقد تلقائياً. الرقم لا يتكرر ولا يُعاد استخدامه بعد إلغاء العقد، وتغيير الشكل يسري على العقود الجديدة فقط.</p>
        </div>
        <div role="radiogroup" aria-label="طريقة الترقيم" className="flex flex-wrap gap-(--ui-space-4)">
          {([["year-serial", "السنة + رقم متسلسل"], ["serial", "رقم متسلسل فقط"]] as const).map(([id, label]) => (
            <label key={id} className="inline-flex cursor-pointer items-center gap-(--ui-space-2) text-(length:--ui-font-size-control) text-slate-700 dark:text-slate-200">
              <input type="radio" name="num-mode" className={checkClass} checked={draft.numbering.mode === id} onChange={() => update((p) => ({ ...p, numbering: { ...p.numbering, mode: id } }))} />{label}
            </label>
          ))}
        </div>
        <div className="grid gap-(--ui-space-3) sm:grid-cols-2">
          <Input label="البادئة (اختياري)" dir="ltr" maxLength={MAX_PREFIX} placeholder="مثال: EMP" hint={`حروف وأرقام و - أو _ حتى ${MAX_PREFIX} أحرف`} error={err("numbering.prefix")}
            value={draft.numbering.prefix} onChange={(e) => update((p) => ({ ...p, numbering: { ...p.numbering, prefix: e.target.value.trim() } }))} />
          <Input label="عدد خانات الرقم المتسلسل" dir="ltr" inputMode="numeric" className="tabular-nums" hint={`من ${MIN_SERIAL_DIGITS} إلى ${MAX_SERIAL_DIGITS}`} error={err("numbering.digits")}
            value={draft.numbering.digits || ""} onChange={(e) => update((p) => ({ ...p, numbering: { ...p.numbering, digits: Number(toDigits(e.target.value, 1)) || 0 } }))} />
        </div>
        <dl className="grid gap-(--ui-space-2) rounded-(--ui-radius-md) bg-slate-50 p-(--ui-space-3) sm:grid-cols-2 dark:bg-slate-800/60">
          <div><dt className={helperClass}>مثال على الشكل</dt><dd dir="ltr" className="text-start text-(length:--ui-font-size-section-title) font-(weight:--ui-font-weight-semibold) tabular-nums text-slate-800 dark:text-slate-100">{formatContractNumber(draft.numbering, year, 1)}</dd></div>
          <div><dt className={helperClass}>الرقم التالي المتوقع</dt><dd dir="ltr" className="text-start text-(length:--ui-font-size-section-title) font-(weight:--ui-font-weight-semibold) tabular-nums text-slate-800 dark:text-slate-100">{numberingNext}</dd></div>
        </dl>
      </div>
    ),
  };

  return (
    <div className="mx-auto w-full max-w-[1056px] space-y-(--ui-section-gap)">
      <PageHeader title="سياسة عقود العاملين" subtitle="تحديد القواعد التي تحكم إنشاء وإدارة عقود العاملين" />

      <div role="tablist" aria-label="أقسام سياسة العقود" onKeyDown={onTabKey} className="flex gap-(--ui-space-2) overflow-x-auto pb-(--ui-space-1)">
        {POLICY_TABS.map((t) => {
          const on = tab === t.id;
          return (
            <button key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab" id={`cp-tab-${t.id}`} aria-selected={on} aria-controls={`cp-panel-${t.id}`} tabIndex={on ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`relative inline-flex h-(--ui-button-height) shrink-0 items-center whitespace-nowrap rounded-(--ui-radius-md) border px-(--ui-space-4) text-(length:--ui-font-size-control) transition-colors ${focusRing} ${
                on ? "border-primary-700 bg-primary-700 font-(weight:--ui-font-weight-semibold) text-white dark:border-primary-600 dark:bg-primary-600"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              {t.label}
              {tabHasIssue(t.id) && <span aria-label="يوجد خطأ" className="absolute -top-1 -end-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950" />}
            </button>
          );
        })}
      </div>

      <section role="tabpanel" id={`cp-panel-${tab}`} aria-labelledby={`cp-tab-${tab}`} className={cardClass}>
        {panels[tab]}
      </section>

      <div className={`${cardClass} flex flex-wrap items-center gap-(--ui-space-3) p-(--ui-card-padding-compact)!`}>
        <Button icon={<Save className="h-4 w-4" />} onClick={save} disabled={!dirty}>حفظ الإعدادات</Button>
        <Button variant="outline" icon={<RotateCcw className="h-4 w-4" />} onClick={discard} disabled={!dirty}>تراجع عن التغييرات</Button>
        <p role={notice && !notice.ok ? "alert" : "status"} className={`min-w-0 flex-1 text-(length:--ui-font-size-helper) ${notice ? (notice.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600") : "text-slate-500 dark:text-slate-400"}`}>
          {notice?.text ?? (dirty ? "تغييرات لم تُحفظ." : saved.updatedAt ? `آخر حفظ: ${new Date(saved.updatedAt).toLocaleString("ar-EG")}${saved.updatedBy ? ` — ${saved.updatedBy}` : ""}` : "لم تُحفظ الإعدادات بعد — تُعرض القيم الافتراضية.")}
        </p>
        <p className={`${helperClass} basis-full md:basis-auto`}>تُطبَّق هذه الإعدادات على العقود الجديدة ولا تغيّر العقود المعتمدة.</p>
      </div>
    </div>
  );
}

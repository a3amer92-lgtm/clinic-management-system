import { useMemo, useState } from "react";
import { AlertTriangle, Briefcase, Clock } from "lucide-react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../shared/ui";
import { useAuth } from "../../../auth/AuthContext";
import type { HrEmployee } from "../types";
import TimeInput from "./TimeInput";
import { fieldClass, todayIso } from "./ledgerStyles";
import { shiftNameFor, shiftOptions } from "../services/hrLookups";
import { calcPermission, hoursBetween } from "../services/permissionCalc";
import { employeePermissionContext, savePermissionRecord } from "../services/permissionLedger";
import {
  DEFAULT_STATUS, TYPE_MISSION, TYPE_PERMISSION, dec1, newPermissionRequestId, nowLocalIso, slashDateTime,
  type PermissionRequest,
} from "../services/permissionRequestsStore";

export type PermissionFormKind = "permission" | "mission";

interface Props {
  kind: PermissionFormKind;
  employees: HrEmployee[];
  /** السجلات الحالية (لحساب رصيد الساعات المستهلك). */
  existing: PermissionRequest[];
  /** عند التمرير: تعديل هذا السجل (يحتفظ بمعرّفه وتاريخ إدخاله ومدخله وحالته). */
  editing?: PermissionRequest;
  onClose: () => void;
  onSaved: (saved: PermissionRequest) => void;
}

const Ro = ({ label, value }: { label: string; value: string }) => (
  <Input label={label} value={value} readOnly disabled dir="ltr" className="text-center tabular-nums" />
);

/** نموذج إضافة إذن جديد أو مأمورية جديدة (يفتحه زر «إضافة» في الهيدر الرئيسي). */
export default function PermissionFormDialog({ kind, employees, existing, editing, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const isMission = kind === "mission";
  // معرّف السجل وتاريخ الإدخال يُولَّدان مرة واحدة: الحفظ المتكرر لا يكرر السجل.
  const [meta] = useState(() => editing ? { id: editing.id, enteredAt: editing.enteredAt } : { id: newPermissionRequestId(), enteredAt: nowLocalIso() });
  const [d, setD] = useState(() => editing
    ? { employeeId: editing.employeeId, date: editing.permissionDate, shift: editing.shift, from: editing.timeFrom, to: editing.timeTo, details: editing.details ?? "", notes: editing.notes }
    : { employeeId: "", date: todayIso(), shift: "", from: "", to: "", details: "", notes: "" });
  const [shiftTouched, setShiftTouched] = useState(!!editing);
  const [warnOpen, setWarnOpen] = useState(false);
  // السجلات الأخرى فقط: عند التعديل لا يُحتسب السجل المعدَّل ضمن الرصيد المستهلك.
  const others = useMemo(() => existing.filter((r) => r.id !== meta.id), [existing, meta.id]);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const employeeOptions = useMemo(
    () => [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name })),
    [employees],
  );
  const shifts = useMemo(() => shiftOptions(), []);
  const emp = employees.find((e) => e.id === d.employeeId);

  /** يغيّر الحقول، ويقترح الشيفت المُسند للموظف في تاريخ الاستئذان ما لم يغيّره المستخدم بنفسه. */
  function patch(p: Partial<typeof d>) {
    setSaveError("");
    setD((prev) => {
      const next = { ...prev, ...p };
      if (!shiftTouched && ("employeeId" in p || "date" in p)) {
        next.shift = shiftNameFor(employees.find((e) => e.id === next.employeeId), next.date) || next.shift;
      }
      return next;
    });
  }

  const hours = hoursBetween(d.from, d.to);
  const timesGiven = !!d.from || !!d.to;
  // نظام الاستئذان وقيمة الساعة من كارت الموظف تلقائياً (لا إدخال يدوي).
  const ctx = useMemo(() => (d.employeeId ? employeePermissionContext(d.employeeId) : null), [d.employeeId]);
  const calc = useMemo(() => {
    if (!d.employeeId || !d.date || !ctx) return null;
    return calcPermission({
      type: isMission ? TYPE_MISSION : TYPE_PERMISSION, employeeId: d.employeeId, date: d.date, hours: hours ?? 0, system: ctx.system,
      hourlyRate: ctx.hourlyRate, existing: others, enteredAt: editing ? meta.enteredAt : undefined,
    });
  }, [d.employeeId, d.date, hours, isMission, others, ctx, editing, meta.enteredAt]);

  const errors = {
    employeeId: !d.employeeId ? "اختر الموظف." : "",
    date: !d.date ? (isMission ? "تاريخ المأمورية مطلوب." : "تاريخ الإذن مطلوب.") : "",
    time: isMission && !timesGiven ? ""
      : hours === null ? "حدّد ساعة البداية والنهاية (مختلفتين)." : "",
    details: isMission && !d.details.trim() ? "بيان المأمورية مطلوب." : "",
    calc: calc && !calc.ok ? calc.error : "",
  };
  const show = (k: keyof typeof errors) => (submitted ? errors[k] : "");

  /** يبدأ الحفظ؛ إن كان في الإذن جزء خارج الرصيد المجاني يظهر التنبيه أولاً ويُستكمل بعد التأكيد. */
  function save() {
    setSubmitted(true);
    if (saving || Object.values(errors).some(Boolean) || !calc || !calc.ok) return;
    if (!isMission && calc.excess > 0 && !warnOpen) { setWarnOpen(true); return; }
    persist();
  }

  function persist() {
    if (!calc || !calc.ok) return;
    setWarnOpen(false);
    setSaving(true);
    const rec: PermissionRequest = {
      id: meta.id, enteredAt: meta.enteredAt, enteredBy: editing ? editing.enteredBy : user?.username ?? "",
      permissionType: isMission ? TYPE_MISSION : TYPE_PERMISSION, permissionDate: d.date,
      employeeId: d.employeeId, employeeName: emp?.name, shift: d.shift,
      timeFrom: d.from, timeTo: d.to, hours: hours ?? 0, deduction: calc.deduction,
      balanceBefore: calc.balanceBefore, balanceAfter: calc.balanceAfter, excessHours: isMission ? undefined : calc.excess,
      notes: d.notes.trim(), status: editing ? editing.status : DEFAULT_STATUS, details: isMission ? d.details.trim() : undefined,
    };
    // الحفظ يعيد توزيع رصيد الشهر وخصوماته على كل أذونات الموظف فيه، ويرفض الشهر ذا المسير المعتمد.
    const res = savePermissionRecord(rec, editing ? "edit" : "add", user?.username ?? "");
    if (!res.ok) { setSaving(false); setSaveError(res.error); return; }
    onSaved(rec); // يغلق الأب النموذج
  }

  const title = editing ? (isMission ? "تعديل مأمورية" : "تعديل إذن") : isMission ? "إضافة مأمورية" : "إضافة إذن";
  // أرقام التنبيه: الرصيد قبل هذا الإذن (ما استُهلك مجاناً = رصيد الشهر − المتبقي).
  const warn = calc?.ok && ctx ? {
    total: ctx.allowance, remaining: calc.balanceBefore, used: ctx.allowance === null ? 0 : Math.max(0, Math.round((ctx.allowance - calc.balanceBefore) * 100) / 100),
    free: Math.round(((hours ?? 0) - calc.excess) * 100) / 100, excess: calc.excess, deduction: calc.deduction,
  } : null;
  return (
    <>
    <Modal open onClose={onClose} size="xl" closeOnBackdrop={false} title={title} subtitle="الأذونات والمأموريات"
      icon={isMission ? <Briefcase className="size-5" aria-hidden /> : <Clock className="size-5" aria-hidden />}
      footer={<><Button variant="outline" onClick={onClose}>إغلاق</Button><Button variant="primary" disabled={saving} onClick={save}>{saving ? "جارٍ الحفظ..." : "حفظ"}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-(--ui-component-gap) sm:grid-cols-2">
        <Ro label="تاريخ / وقت الإدخال" value={slashDateTime(meta.enteredAt)} />
        <Ro label="مدخل الطلب" value={user?.username ?? ""} />

        <div className="sm:col-span-2">
          <SearchableSelect label="الموظف" allLabel="... اختر الموظف ..." value={d.employeeId} options={employeeOptions} onChange={(v) => patch({ employeeId: v })} />
          {show("employeeId") && <p role="alert" className="mt-1 text-xs text-rose-600">{show("employeeId")}</p>}
        </div>

        <div>
          <Input label={isMission ? "تاريخ المأمورية" : "تاريخ الاستئذان"} required type="date" dir="ltr" value={d.date} error={show("date")} onChange={(e) => patch({ date: e.target.value })} />
        </div>
        <Select label="الشيفت" fullWidth value={d.shift} placeholder="— غير محدد —" options={shifts.map((s) => ({ value: s, label: s }))}
          onChange={(e) => { setShiftTouched(true); patch({ shift: e.target.value }); }} />

        <div>
          <span className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">الساعة من{!isMission && <span className="text-rose-500 mr-0.5">*</span>}</span>
          <TimeInput value={d.from} onCommit={(v) => patch({ from: v })} aria-label="الساعة من" invalid={!!show("time")} className={`${fieldClass} w-full text-center`} />
        </div>
        <div>
          <span className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">الساعة إلى{!isMission && <span className="text-rose-500 mr-0.5">*</span>}</span>
          <TimeInput value={d.to} onCommit={(v) => patch({ to: v })} aria-label="الساعة إلى" invalid={!!show("time")} className={`${fieldClass} w-full text-center`} />
        </div>
        {show("time") && <p role="alert" className="text-xs text-rose-600 sm:col-span-2">{show("time")}</p>}

        {isMission && (
          <div className="sm:col-span-2">
            <Input label="بيان المأمورية (الجهة / الغرض)" required maxLength={200} value={d.details} error={show("details")} onChange={(e) => patch({ details: e.target.value })} />
          </div>
        )}

        <Ro label="عدد الساعات" value={hours === null ? "—" : dec1(hours)} />
        {isMission
          ? <Ro label="قيمة الخصم" value="لا يوجد خصم" />
          : <Ro label="قيمة خصم الاستئذان" value={calc?.ok ? dec1(calc.deduction) : "—"} />}
        {!isMission && (
          <>
            <Ro label="رصيد ساعات قبل" value={calc?.ok ? dec1(calc.balanceBefore) : "—"} />
            <Ro label="رصيد ساعات بعد" value={calc?.ok ? dec1(calc.balanceAfter) : "—"} />
          </>
        )}
        {calc?.ok && calc.note && !isMission && <p className="text-xs text-amber-700 sm:col-span-2 dark:text-amber-400">{calc.note}</p>}
        {show("calc") && <p role="alert" className="text-sm text-rose-600 sm:col-span-2">{show("calc")}</p>}

        <div className="sm:col-span-2"><Textarea label="ملاحظات" rows={3} value={d.notes} onChange={(e) => patch({ notes: e.target.value })} /></div>
        {saveError && <p role="alert" className="text-sm text-rose-600 sm:col-span-2">{saveError}</p>}
        <button type="submit" className="sr-only" tabIndex={-1}>حفظ</button>
      </form>
    </Modal>

    {warn && (
      <Modal open={warnOpen} onClose={() => setWarnOpen(false)} size="md" closeOnBackdrop={false} title="تنبيه: رصيد الأذونات" subtitle={emp?.name}
        icon={<AlertTriangle className="size-5 text-amber-600" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setWarnOpen(false)}>إلغاء</Button><Button variant="primary" autoFocus onClick={persist}>{editing ? "استكمال حفظ الإذن" : "استكمال إضافة الإذن"}</Button></>}>
        <div role="alertdialog" className="flex flex-col gap-3 text-sm text-slate-800 dark:text-slate-100">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            تنبيه: لقد استنفد الموظف رصيد ساعات الأذونات المجانية المتاح له خلال الشهر الحالي، وأي إذن إضافي سيتم احتسابه كخصم من الراتب وفقًا لقيمة ساعة العمل المسجلة في كارت الموظف.
          </p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            <dt className="text-slate-500">الموظف</dt><dd className="font-semibold">{emp?.name}</dd>
            <dt className="text-slate-500">إجمالي الرصيد الشهري (ساعة)</dt><dd className="tabular-nums" dir="ltr">{warn.total === null ? "غير محدد" : dec1(warn.total)}</dd>
            <dt className="text-slate-500">إجمالي الساعات المستخدمة (ساعة)</dt><dd className="tabular-nums" dir="ltr">{dec1(warn.used)}</dd>
            <dt className="text-slate-500">الرصيد المتبقي (ساعة)</dt><dd className="tabular-nums" dir="ltr">{dec1(warn.remaining)}</dd>
            <dt className="text-slate-500">قيمة ساعة العمل</dt><dd className="tabular-nums" dir="ltr">{ctx?.hourlyRate == null ? "غير مسجلة" : dec1(ctx.hourlyRate)}</dd>
          </dl>
          <p className="text-slate-700 dark:text-slate-300">
            {warn.remaining <= 0
              ? <>مدة الإذن بالكامل (<b className="tabular-nums" dir="ltr">{dec1(warn.excess)}</b> ساعة) ستُحتسب كخصم: <b className="tabular-nums" dir="ltr">{dec1(warn.deduction)}</b>.</>
              : <>سيُخصم من الرصيد المجاني <b className="tabular-nums" dir="ltr">{dec1(warn.free)}</b> ساعة، وتُحتسب <b className="tabular-nums" dir="ltr">{dec1(warn.excess)}</b> ساعة كخصم: <b className="tabular-nums" dir="ltr">{dec1(warn.deduction)}</b>.</>}
          </p>
        </div>
      </Modal>
    )}
    </>
  );
}

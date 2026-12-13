import { useMemo, useState } from "react";
import { Settings2 } from "lucide-react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../shared/ui";
import { useAuth } from "../../../auth/AuthContext";
import type { HrEmployee } from "../types";
import {
  MOVEMENT_STATUSES, movementTotal, newMovementId, nowLocalIso, upsertMovement, type HrMovement, type MovementStatus,
} from "../services/movementsStore";
import { KIND_LABEL, listMovementTypes, type MovementKind } from "../services/movementTypesStore";
import { shiftNameFor, shiftOptions } from "../services/hrLookups";
import { todayIso } from "./ledgerStyles";
import MovementTypesDialog from "./MovementTypesDialog";

interface Props {
  /** null = حركة جديدة، وإلا تعديل حركة موجودة. */
  initial: HrMovement | null;
  employees: HrEmployee[];
  onClose: () => void;
  onSaved: (saved: HrMovement) => void;
}

const num = (s: string) => parseFloat(s.replace(/,/g, ""));
const decimal = (v: string) => v.replace(/[^\d.]/g, "");
const fmtStamp = (iso: string) => iso.replace("T", "  ").replace(/-/g, "/").replace(/^(\d{4})\/(\d{2})\/(\d{2})/, "$1/$2/$3");

/** نموذج إضافة/تعديل حركة خصم أو إضافة. */
export default function MovementFormDialog({ initial, employees, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const username = user?.username ?? "";
  const editing = initial !== null;

  // معرّف النموذج يُولَّد مرة واحدة: الحفظ المتكرر يعدّل نفس السجل ولا يكرره.
  const [draft, setDraft] = useState(() => ({
    id: initial?.id ?? newMovementId(),
    enteredAt: initial?.enteredAt ?? nowLocalIso(),
    enteredBy: initial?.enteredBy ?? username,
    kind: (initial?.kind ?? "deduction") as MovementKind,
    type: initial?.type ?? "",
    eventDate: initial?.eventDate ?? todayIso(),
    employeeId: initial?.employeeId ?? "",
    shift: initial?.shift ?? "",
    unit: initial ? String(initial.unit) : "0",
    quantity: initial ? String(initial.quantity) : "1",
    status: (initial?.status ?? "طلب") as MovementStatus,
    notes: initial?.notes ?? "",
  }));
  const [shiftTouched, setShiftTouched] = useState(editing);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [types, setTypes] = useState(listMovementTypes);

  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const typeOptions = useMemo(() => {
    const opts = types.filter((t) => t.kind === draft.kind).map((t) => ({ value: t.name, label: t.name }));
    // نوع السجل الحالي إن لم يعد في القائمة (حُذف أو غُيّر تصنيفه): يبقى متاحاً حتى لا يضيع عند التعديل.
    if (draft.type && !opts.some((o) => o.value === draft.type)) opts.push({ value: draft.type, label: `${draft.type} (غير مدرج)` });
    return opts;
  }, [types, draft.kind, draft.type]);

  const shifts = useMemo(() => shiftOptions(initial?.shift), [initial?.shift]);
  const employeeOptions = useMemo(() => {
    const o = [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name }));
    // موظف السجل الحالي إن حُذف من الدليل.
    if (initial && initial.employeeId && !o.some((x) => x.value === initial.employeeId)) o.push({ value: initial.employeeId, label: initial.employeeName ?? "—" });
    return o;
  }, [employees, initial]);

  const unit = num(draft.unit), quantity = num(draft.quantity);
  const total = Number.isFinite(unit) && Number.isFinite(quantity) ? movementTotal(unit, quantity) : 0;

  /** الشيفت المبدئي من إسناد الموظف في تاريخ الحدث، ما لم يغيّره المستخدم بنفسه. */
  function autoShift(employeeId: string, eventDate: string, current: string) {
    if (shiftTouched) return current;
    return shiftNameFor(employees.find((e) => e.id === employeeId), eventDate) || current;
  }

  const errors = {
    type: !draft.type ? "اختر نوع الحركة." : "",
    eventDate: !draft.eventDate ? "تاريخ الحدث مطلوب." : "",
    employeeId: !draft.employeeId ? "اختر الموظف." : "",
    unit: !Number.isFinite(unit) || unit < 0 ? "أدخل قيمة صحيحة." : "",
    quantity: !Number.isFinite(quantity) || quantity <= 0 ? "الكمية يجب أن تكون أكبر من صفر." : "",
  };
  const show = (k: keyof typeof errors) => (submitted ? errors[k] : "");

  function save(statusOverride?: MovementStatus) {
    setSubmitted(true);
    if (saving || Object.values(errors).some(Boolean)) return;
    setSaving(true);
    const emp = employees.find((e) => e.id === draft.employeeId);
    const rec: HrMovement = {
      id: draft.id, enteredAt: draft.enteredAt, enteredBy: draft.enteredBy, type: draft.type, kind: draft.kind,
      eventDate: draft.eventDate, employeeId: draft.employeeId, employeeName: emp?.name ?? initial?.employeeName,
      shift: draft.shift, unit, quantity, total, status: statusOverride ?? draft.status, notes: draft.notes.trim(),
      source: initial?.source,
    };
    if (!upsertMovement(rec)) { setSaving(false); setSaveError("تعذّر الحفظ (مساحة التخزين غير متاحة)."); return; }
    onSaved(rec); // يغلق الأب النموذج
  }

  return (
    <>
      <Modal open onClose={onClose} size="xl" closeOnBackdrop={false} closeOnEscape={!typesOpen}
        title={editing ? "تعديل حركة" : "إضافة حركة"} subtitle="خصومات وإضافات"
        footer={
          <>
            {editing && draft.status !== "إلغاء" && (
              <Button variant="danger" className="me-auto" disabled={saving} onClick={() => save("إلغاء")}>إلغاء الحركة</Button>
            )}
            <Button variant="outline" onClick={onClose}>إغلاق</Button>
            <Button variant="primary" disabled={saving} onClick={() => save()}>{saving ? "جارٍ الحفظ..." : "حفظ"}</Button>
          </>
        }>
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
          {saveError && <div role="alert" className="sm:col-span-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{saveError}</div>}

          <Input label="تاريخ الإدخال" value={fmtStamp(draft.enteredAt)} disabled dir="ltr" className="text-center tabular-nums" readOnly />
          <Input label="مدخل الإدخال" value={draft.enteredBy} disabled readOnly />

          {/* الحركة: التصنيف (خصم / إضافة) ثم النوع من القائمة القابلة للإدارة */}
          <div className="sm:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">الحركة <span className="text-rose-500">*</span></legend>
              <div className="flex gap-2" role="radiogroup" aria-label="تصنيف الحركة">
                {(["deduction", "addition"] as MovementKind[]).map((k) => (
                  <label key={k} className={`flex-1 h-10 inline-flex items-center justify-center rounded-xl border text-sm font-semibold cursor-pointer transition-colors ${draft.kind === k
                    ? (k === "deduction" ? "border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700" : "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700")
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300"}`}>
                    <input type="radio" name="movement-kind" className="sr-only" checked={draft.kind === k}
                      onChange={() => setDraft((d) => ({ ...d, kind: k, type: types.some((t) => t.kind === k && t.name === d.type) ? d.type : "" }))} />
                    {KIND_LABEL[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-end gap-2">
              <Select label="نوع الحركة" required fullWidth value={draft.type} placeholder="— اختر النوع —" options={typeOptions}
                error={show("type")} onChange={(e) => set("type", e.target.value)} />
              <Button variant="outline" icon={<Settings2 aria-hidden="true" className="w-4 h-4" />} onClick={() => setTypesOpen(true)}
                title="إدارة أنواع الحركات" type="button">
                <span className="sr-only">إدارة أنواع الحركات</span>
              </Button>
            </div>
          </div>

          <Input label="تاريخ الحدث" required type="date" dir="ltr" value={draft.eventDate} error={show("eventDate")}
            onChange={(e) => setDraft((d) => ({ ...d, eventDate: e.target.value, shift: autoShift(d.employeeId, e.target.value, d.shift) }))} />
          <div>
            <SearchableSelect label="الموظف *" value={draft.employeeId} options={employeeOptions} allLabel="— اختر الموظف —"
              onChange={(v) => setDraft((d) => ({ ...d, employeeId: v, shift: autoShift(v, d.eventDate, d.shift) }))} />
            {show("employeeId") && <p className="mt-1 text-xs text-rose-500">{show("employeeId")}</p>}
          </div>

          <Select label="الشيفت" fullWidth value={draft.shift} placeholder="— غير محدد —" options={shifts.map((s) => ({ value: s, label: s }))}
            onChange={(e) => { setShiftTouched(true); set("shift", e.target.value); }} />

          <Input label="الوحدة" inputMode="decimal" dir="ltr" className="text-center tabular-nums" value={draft.unit} error={show("unit")}
            onChange={(e) => set("unit", decimal(e.target.value))} />
          <Input label="الكمية" inputMode="decimal" dir="ltr" className="text-center tabular-nums" value={draft.quantity} error={show("quantity")}
            onChange={(e) => set("quantity", decimal(e.target.value))} />
          <Input label="الإجمالي" value={total.toFixed(2)} disabled readOnly dir="ltr" className="text-center font-bold tabular-nums"
            hint="الوحدة × الكمية" />
          <Select label="الحالة" fullWidth value={draft.status} options={MOVEMENT_STATUSES.map((s) => ({ value: s, label: s }))}
            onChange={(e) => set("status", e.target.value as MovementStatus)} />

          <div className="sm:col-span-2">
            <Textarea label="ملاحظات / تفاصيل" rows={3} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </form>
      </Modal>

      {typesOpen && <MovementTypesDialog onClose={() => { setTypesOpen(false); setTypes(listMovementTypes()); }} />}
    </>
  );
}

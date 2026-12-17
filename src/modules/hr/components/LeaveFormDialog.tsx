import { useMemo, useState } from "react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../shared/ui";
import { useAuth } from "../../../auth/AuthContext";
import type { HrEmployee } from "../types";
import {
  LEAVE_STATUSES, availableLeaveTypes, indexOfLeave, inclusiveDays, leaveConsumesBalance, newLeaveId, previousBalanceAfter,
  saveLeave, type HrLeave, type LeaveStatus,
} from "../services/leavesStore";
import { openingBalanceFor } from "../services/leaveOpeningBalance";
import { shiftNameFor, shiftOptions } from "../services/hrLookups";
import { todayIso } from "./ledgerStyles";

interface Props {
  /** null = طلب جديد، وإلا تعديل طلب موجود. */
  initial: HrLeave | null;
  employees: HrEmployee[];
  onClose: () => void;
  onSaved: (saved: HrLeave) => void;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const decimal = (v: string) => v.replace(/[^\d.]/g, "");

/** نموذج إضافة/تعديل طلب إجازة. الأيام والرصيد بعد تُحسب تلقائياً؛ ورصيد قبل يُشتق من الطلب السابق للموظف. */
export default function LeaveFormDialog({ initial, employees, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const username = user?.username ?? "";
  const editing = initial !== null;

  // معرّف النموذج يُولَّد مرة واحدة: الحفظ المتكرر يعدّل نفس الطلب ولا يكرره.
  const [draft, setDraft] = useState(() => ({
    id: initial?.id ?? newLeaveId(),
    requestDate: initial?.requestDate ?? todayIso(),
    enteredBy: initial?.enteredBy ?? username,
    employeeId: initial?.employeeId ?? "",
    leaveType: initial?.leaveType ?? availableLeaveTypes()[0] ?? "",
    from: initial?.from ?? "",
    to: initial?.to ?? "",
    officialHoliday: initial?.officialHoliday ?? "",
    shift: initial?.shift ?? "",
    reason: initial?.reason ?? "",
    status: (initial?.status ?? "طلب") as LeaveStatus,
    decidedBy: initial?.decidedBy ?? username,
    comment: initial?.comment ?? "",
  }));
  const [beforeInput, setBeforeInput] = useState("");
  const [beforeTouched, setBeforeTouched] = useState(false);
  const [shiftTouched, setShiftTouched] = useState(editing);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const idx = useMemo(() => (initial ? indexOfLeave(initial.id) : -1), [initial]);
  // آخر رصيد بعد للموظف قبل هذا الطلب، والرصيد الافتتاحي من نظام الإجازات المسجَّل في كارته.
  const previous = useMemo(() => (draft.employeeId ? previousBalanceAfter(draft.employeeId, idx >= 0 ? idx : undefined) : null), [draft.employeeId, idx]);
  const opening = useMemo(() => (draft.employeeId ? openingBalanceFor(draft.employeeId) : null), [draft.employeeId]);
  const isFirst = !!draft.employeeId && previous === null;

  const defaultBefore = initial && initial.employeeId === draft.employeeId ? String(initial.balanceBefore) : opening !== null ? String(opening) : "";
  const beforeShown = previous !== null ? String(previous) : beforeTouched ? beforeInput : defaultBefore;
  const before = beforeShown.trim() === "" ? NaN : parseFloat(beforeShown);

  const days = inclusiveDays(draft.from, draft.to);
  const consumes = leaveConsumesBalance(draft.leaveType, draft.status);
  const after = Number.isFinite(before) ? (consumes ? round2(before - days) : before) : NaN;

  const typeOptions = useMemo(() => {
    const o = availableLeaveTypes().map((name) => ({ value: name, label: name }));
    if (draft.leaveType && !o.some((x) => x.value === draft.leaveType)) o.push({ value: draft.leaveType, label: `${draft.leaveType} (غير مدرج)` });
    return o;
  }, [draft.leaveType]);
  const shifts = useMemo(() => shiftOptions(initial?.shift), [initial?.shift]);
  const employeeOptions = useMemo(() => {
    const o = [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name }));
    if (initial && initial.employeeId && !o.some((x) => x.value === initial.employeeId)) o.push({ value: initial.employeeId, label: initial.employeeName ?? "—" });
    return o;
  }, [employees, initial]);

  function autoShift(employeeId: string, date: string, current: string) {
    if (shiftTouched) return current;
    return shiftNameFor(employees.find((e) => e.id === employeeId), date) || current;
  }

  const errors = {
    requestDate: !draft.requestDate ? "تاريخ الطلب مطلوب." : "",
    employeeId: !draft.employeeId ? "اختر طالب الإجازة." : "",
    leaveType: !draft.leaveType ? "اختر نوع الإجازة." : "",
    from: !draft.from ? "تاريخ البداية مطلوب." : "",
    to: !draft.to ? "تاريخ النهاية مطلوب." : draft.from && draft.to < draft.from ? "النهاية قبل البداية." : "",
    before: isFirst && !Number.isFinite(before) ? "أدخل رصيد الإجازة الحالي للموظف." : "",
  };
  const show = (k: keyof typeof errors) => (submitted ? errors[k] : "");

  function save(statusOverride?: LeaveStatus) {
    setSubmitted(true);
    if (saving || Object.values(errors).some(Boolean) || days <= 0) return;
    setSaving(true);
    const status = statusOverride ?? draft.status;
    const emp = employees.find((e) => e.id === draft.employeeId);
    const res = saveLeave({
      id: draft.id, requestDate: draft.requestDate, enteredBy: draft.enteredBy, employeeId: draft.employeeId,
      employeeName: emp?.name ?? initial?.employeeName, leaveType: draft.leaveType, from: draft.from, to: draft.to, days,
      balanceBefore: Number.isFinite(before) ? before : 0, balanceAfter: Number.isFinite(after) ? after : 0,
      officialHoliday: draft.officialHoliday.trim(), shift: draft.shift, reason: draft.reason.trim(), status,
      decidedBy: draft.decidedBy.trim(), comment: draft.comment.trim(),
    });
    if (!res.ok) { setSaving(false); setSaveError(res.error); return; }
    onSaved(res.saved); // يغلق الأب النموذج
  }

  const readonly = "text-center tabular-nums";

  return (
    <Modal open onClose={onClose} size="full" closeOnBackdrop={false} title={editing ? "تعديل طلب إجازة" : "إضافة طلب إجازة"} subtitle="طلبات الإجازات"
      footer={
        <>
          {editing && draft.status !== "إلغاء" && (
            <Button variant="danger" className="me-auto" disabled={saving} onClick={() => save("إلغاء")}>إلغاء الطلب</Button>
          )}
          <Button variant="outline" onClick={onClose}>إغلاق</Button>
          <Button variant="primary" disabled={saving} onClick={() => save()}>{saving ? "جارٍ الحفظ..." : "حفظ"}</Button>
        </>
      }>
      <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        {saveError && <div role="alert" className="sm:col-span-2 lg:col-span-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{saveError}</div>}

        <Input label="تاريخ الطلب" required type="date" dir="ltr" value={draft.requestDate} error={show("requestDate")} onChange={(e) => set("requestDate", e.target.value)} />
        <Input label="مدخل الطلب" value={draft.enteredBy} disabled readOnly />
        <div>
          <SearchableSelect label="طالب الإجازة *" value={draft.employeeId} options={employeeOptions} allLabel="— اختر الموظف —"
            onChange={(v) => setDraft((d) => ({ ...d, employeeId: v, shift: autoShift(v, d.from || d.requestDate, d.shift) }))} />
          {show("employeeId") && <p className="mt-1 text-xs text-rose-500">{show("employeeId")}</p>}
        </div>

        <Select label="نوع الإجازة" required fullWidth value={draft.leaveType} options={typeOptions} error={show("leaveType")}
          onChange={(e) => set("leaveType", e.target.value)} />
        <Input label="تاريخ بداية الإجازة" required type="date" dir="ltr" value={draft.from} error={show("from")}
          onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value, shift: autoShift(d.employeeId, e.target.value, d.shift) }))} />
        <Input label="تاريخ نهاية الإجازة" required type="date" dir="ltr" value={draft.to} min={draft.from || undefined} error={show("to")}
          onChange={(e) => set("to", e.target.value)} />

        <Input label="عدد الأيام" value={days > 0 ? String(days) : ""} disabled readOnly dir="ltr" className={`${readonly} font-bold`} hint="يُحسب من تاريخ البداية إلى النهاية شاملاً اليومين" />
        <Input label="رصيد الإجازة قبل" dir="ltr" inputMode="decimal" className={readonly} value={beforeShown} error={show("before")}
          disabled={!isFirst} readOnly={!isFirst}
          hint={!draft.employeeId ? "اختر الموظف أولاً" : previous !== null ? "من آخر طلب سابق للموظف" : opening !== null ? "الرصيد الافتتاحي من نظام الإجازات المسجّل في كارت الموظف" : "أول طلب للموظف: أدخل رصيده الحالي"}
          onChange={(e) => { setBeforeTouched(true); setBeforeInput(decimal(e.target.value)); }} />
        <Input label="رصيد الإجازة بعد" value={Number.isFinite(after) ? String(after) : ""} disabled readOnly dir="ltr" className={`${readonly} font-bold`}
          hint={Number.isFinite(after) && consumes && after < 0 ? "تنبيه: الرصيد لا يكفي وسيصبح بالسالب" : consumes ? "بعد خصم الأيام" : "لا يستهلك رصيداً بهذه الحالة/النوع"} />

        <Input label="الإجازة الرسمية" value={draft.officialHoliday} onChange={(e) => set("officialHoliday", e.target.value)} />
        <Select label="الشيفت" fullWidth value={draft.shift} placeholder="— غير محدد —" options={shifts.map((s) => ({ value: s, label: s }))}
          onChange={(e) => { setShiftTouched(true); set("shift", e.target.value); }} />
        <Input label="سبب الإجازة" value={draft.reason} onChange={(e) => set("reason", e.target.value)} />

        <Select label="حالة الإجازة" fullWidth value={draft.status} options={LEAVE_STATUSES.map((s) => ({ value: s, label: s }))}
          onChange={(e) => set("status", e.target.value as LeaveStatus)} />
        <Input label="بواسطة" value={draft.decidedBy} onChange={(e) => set("decidedBy", e.target.value)} />
        <div className="hidden lg:block" />

        <div className="sm:col-span-2 lg:col-span-3">
          <Textarea label="تعليق على الإجازة" rows={2} value={draft.comment} onChange={(e) => set("comment", e.target.value)} />
        </div>
      </form>
    </Modal>
  );
}

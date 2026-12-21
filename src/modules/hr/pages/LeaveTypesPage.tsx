import { useCallback, useRef, useState } from "react";
import { ChevronLeft, Save, X } from "lucide-react";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { listLeaves } from "../services/leavesStore";
import {
  APPROVERS, LEAVE_TYPE_CATALOG, approvedCount, loadLeaveTypes, saveLeaveTypes,
  type ApproverId, type LeaveTypeId, type LeaveTypeSetting,
} from "../services/leaveTypesStore";

/** أزرق النظام الأساسي (نفس لون زر primary) للتحديد. */
const selected = "bg-primary-700 border-primary-700 text-white dark:bg-primary-600 dark:border-primary-600";
const cardClass = "rounded-(--ui-radius-lg) border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-1";
const checkClass = `shrink-0 cursor-pointer accent-primary-700 dark:accent-primary-500 ${focusRing}`;
const titleClass = "text-(length:--ui-font-size-helper) font-semibold leading-5 text-slate-900 dark:text-slate-100";
const smallClass = "text-(length:--ui-font-size-caption) leading-4 text-slate-500 dark:text-slate-400";
const outlineBtn =
  "h-(--ui-inline-field-height) rounded-(--ui-radius-md) border border-slate-300 bg-white text-(length:--ui-font-size-caption) font-semibold " +
  `hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 ${focusRing}`;

const toDigits = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 3);

export default function LeaveTypesPage() {
  const [saved, setSaved] = useState(loadLeaveTypes);
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const leaves = listLeaves();
  const year = new Date().getFullYear();

  const update = (id: LeaveTypeId, patch: Partial<LeaveTypeSetting>) => {
    setNotice(null);
    setDraft((d) => ({ ...d, types: { ...d.types, [id]: { ...d.types[id], ...patch } } }));
  };
  const setSteps = (approvalSteps: ApproverId[]) => {
    setNotice(null);
    setDraft((d) => ({ ...d, approvalSteps }));
  };

  function save() {
    if (!dirty) return;
    if (Object.values(draft.types).some((t) => t.daysPerYear !== null && t.daysPerYear > 366)) {
      setNotice({ ok: false, text: "عدد الأيام في السنة لا يزيد عن 366." });
      return;
    }
    if (!saveLeaveTypes(draft)) {
      setNotice({ ok: false, text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
      return;
    }
    const fresh = loadLeaveTypes();
    setSaved(fresh);
    setDraft(fresh);
    setNotice({ ok: true, text: "تم الحفظ." });
  }
  // الحفظ من زر «حفظ» في الهيدر (و Ctrl+S)، مع تنبيه عند إغلاق الشاشة بتغييرات غير محفوظة.
  const saveRef = useRef(save);
  saveRef.current = save;
  const onSave = useCallback(() => saveRef.current(), []);
  useWindowDirty(dirty);
  useToolbarActions(
    [{ id: "save", label: "حفظ", icon: Save, onClick: onSave, shortcut: "Ctrl+S", disabled: !dirty }],
    [onSave, dirty],
  );
  useHeaderShortcuts({ save: onSave });

  const remaining = APPROVERS.filter((a) => !draft.approvalSteps.includes(a.id));

  return (
    <div className="@container mx-auto w-full max-w-[1056px] space-y-2">
      <section className={`${cardClass} flex flex-wrap items-center justify-between gap-3`} aria-labelledby="approval-title">
        <div>
        <h2 id="approval-title" className={titleClass}>مسار الموافقة</h2>
        <p className={smallClass}>تمر طلبات الإجازة على هذه الخطوات بالترتيب.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft.approvalSteps.map((step, i) => {
            const label = APPROVERS.find((a) => a.id === step)!.label;
            return (
              <span key={step} className="flex items-center gap-2">
                {i > 0 && <ChevronLeft size={14} className="text-slate-400" aria-hidden />}
                <span className={`flex h-7 items-center gap-2 rounded-full border px-3 text-(length:--ui-font-size-caption) font-semibold ${selected}`}>
                  {i + 1}. {label}
                  {draft.approvalSteps.length > 1 && (
                    <button type="button" aria-label={`حذف خطوة ${label}`} className={`rounded-full ${focusRing}`}
                      onClick={() => setSteps(draft.approvalSteps.filter((s) => s !== step))}>
                      <X size={13} />
                    </button>
                  )}
                </span>
              </span>
            );
          })}
          {remaining.length > 0 && (
            <select aria-label="إضافة خطوة موافقة" value=""
              onChange={(e) => setSteps([...draft.approvalSteps, e.target.value as ApproverId])}
              className={`${outlineBtn} px-2`}>
              <option value="" disabled>+ إضافة خطوة</option>
              {remaining.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-2 @[34rem]:grid-cols-2 @[52rem]:grid-cols-3 @[62rem]:grid-cols-4">
        {LEAVE_TYPE_CATALOG.map((type) => {
          const s = draft.types[type.id];
          const annual = type.id === "annual";
          const count = s.available && !annual ? approvedCount(leaves, type.name, year) : 0;
          return (
            <section key={type.id} aria-label={type.name}
              className={`${cardClass} ${s.available ? "" : "bg-slate-50! text-slate-500 dark:bg-slate-900/60!"}`}>
              <header className="flex min-h-13 items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={titleClass}>{type.name}</h3>
                  <p className={smallClass}>{type.description}</p>
                </div>
                {annual ? (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-(length:--ui-font-size-caption) font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    متاحة دائمًا
                  </span>
                ) : (
                  <label className="flex h-6 shrink-0 cursor-pointer items-center gap-1.5 text-(length:--ui-font-size-caption) font-medium">
                    <input type="checkbox" className={`h-3.5 w-3.5 ${checkClass}`} checked={s.available}
                      onChange={(e) => update(type.id, { available: e.target.checked })} />
                    {s.available ? "متاحة" : "غير متاحة"}
                  </label>
                )}
              </header>

              {annual && (
                <p className={`mt-3 rounded-(--ui-radius-md) bg-slate-50 p-3 dark:bg-slate-800/60 ${smallClass}`}>
                  مدفوعة، ورصيدها السنوي من <strong className="text-slate-700 dark:text-slate-200">نظام الإجازات للموظفين</strong>.
                </p>
              )}

              {!annual && s.available && (
                <>
                  <div role="radiogroup" aria-label={`أجر ${type.name}`} className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                    {[{ paid: true, text: "مدفوعة" }, { paid: false, text: "تُخصم من الراتب" }].map((o) => (
                      <label key={o.text}
                        className={`flex h-6.5 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border px-2 text-(length:--ui-font-size-caption) font-medium transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary-400 ${
                          s.paid === o.paid ? selected : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
                        <input type="radio" name={`pay-${type.id}`} className="sr-only" checked={s.paid === o.paid}
                          onChange={() => update(type.id, o.paid ? { paid: true } : { paid: false, deductsAnnual: false })} />
                        {o.text}
                      </label>
                    ))}
                  </div>

                  <label className="mt-2 block text-(length:--ui-font-size-caption) font-medium text-slate-700 dark:text-slate-300">
                    <span className="block">الأيام في السنة</span>
                    <input inputMode="numeric" placeholder="بلا حد" value={s.daysPerYear ?? ""}
                      onChange={(e) => update(type.id, { daysPerYear: Number(toDigits(e.target.value)) || null })}
                      className={`mt-1 h-(--ui-inline-field-height) w-full rounded-(--ui-radius-md) border border-slate-300 bg-white px-2.5 text-(length:--ui-font-size-caption) font-normal tabular-nums focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-800 ${
                        (s.daysPerYear ?? 0) > 366 ? "border-rose-500!" : ""}`} />
                  </label>

                  {s.paid && (
                    <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-(length:--ui-font-size-caption) text-slate-700 dark:text-slate-300">
                      <input type="checkbox" className={`h-3.5 w-3.5 ${checkClass}`} checked={s.deductsAnnual}
                        onChange={(e) => update(type.id, { deductsAnnual: e.target.checked })} />
                      تُحتسب من رصيد الإجازة السنوية
                    </label>
                  )}

                  {count > 0 && <p className={`mt-3 ${smallClass}`}>اعتُمدت منها {count} إجازة هذا العام.</p>}
                </>
              )}
            </section>
          );
        })}
      </div>

      {/* الحفظ من الهيدر؛ هنا رسالة الحالة فقط. */}
      <p role="status" className={notice && !notice.ok ? "text-(length:--ui-font-size-caption) text-rose-600" : smallClass}>
        {notice?.text ?? (dirty ? "تغييرات لم تُحفظ." : "")}
      </p>
    </div>
  );
}

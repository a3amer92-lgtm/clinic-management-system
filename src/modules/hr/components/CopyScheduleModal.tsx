import { useMemo, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Button, Modal } from "../../../shared/ui";
import type { HrEmployee, HrShiftSystem } from "../types";
import { assignmentsLabel } from "../services/employeeSchedule";
import { setEmployeesShiftAssignments } from "../services/employeeDirectory";
import { assignmentsOf, normalizeArabic, planCopy } from "../services/shiftDistribution";
import type { ApplyResult } from "./BulkShiftModal";

interface Props {
  source: HrEmployee;
  /** كل الموظفين (يُستثنى المصدر تلقائياً). */
  employees: HrEmployee[];
  shifts: HrShiftSystem[];
  onClose: () => void;
  onApplied: (r: ApplyResult) => void;
}

/** نسخ إعدادات الشيفتات والأيام من موظف إلى موظف آخر أو مجموعة موظفين (بدون أي بيانات شخصية). */
export default function CopyScheduleModal({ source, employees, shifts, onClose, onApplied }: Props) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  const others = useMemo(() => employees.filter((e) => e.id !== source.id), [employees, source.id]);
  const shown = useMemo(() => {
    const n = normalizeArabic(q);
    const c = q.trim().toLowerCase();
    return others.filter((e) => !n || normalizeArabic(e.name).includes(n) || e.zkCode.toLowerCase().includes(c));
  }, [others, q]);

  const targets = others.filter((e) => picked.has(e.id));
  const plan = useMemo(() => planCopy(source, targets, shifts), [source, targets, shifts]);
  const writable = plan.items.filter((p) => p.ok && !p.unchanged);
  const replacing = writable.filter((p) => assignmentsOf(p.employee, shifts).length > 0).length;

  const allShownPicked = shown.length > 0 && shown.every((e) => picked.has(e.id));
  function toggleShown() {
    setPicked((cur) => {
      const next = new Set(cur);
      for (const e of shown) allShownPicked ? next.delete(e.id) : next.add(e.id);
      return next;
    });
  }
  function toggle(id: string) {
    setPicked((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  function confirm() {
    if (writable.length === 0) return;
    const r = setEmployeesShiftAssignments(writable.map((p) => ({ id: p.employee.id, shiftAssignments: p.next! })));
    if (!r.ok) { setError(r.error); return; }
    onApplied({ applied: writable.length, unchanged: plan.items.filter((p) => p.ok && p.unchanged).length, skipped: plan.items.filter((p) => !p.ok).length });
  }

  return (
    <Modal open onClose={onClose} title="نسخ جدول الشيفتات" subtitle={`من: ${source.name}`} size="xl"
      footer={
        <div className="flex gap-2">
          <Button onClick={confirm} disabled={!!plan.sourceError || writable.length === 0}>
            {writable.length > 0 ? `نسخ إلى ${writable.length} موظف` : "نسخ"}
          </Button>
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
        </div>
      }>
      <div className="flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <span className="font-medium">الجدول المنسوخ: </span>{assignmentsLabel(assignmentsOf(source, shifts), shifts)}
        </div>
        <p className="text-xs text-slate-500">يُنسخ الشيفتات وأيام العمل فقط، ويحل محل جدول الموظفين المحددين الحالي. بياناتهم الأخرى لا تتغير.</p>

        {plan.sourceError ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-rose-700"><AlertTriangle className="w-4 h-4 shrink-0 mt-px" />{plan.sourceError}</p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5 pointer-events-none" />
                <input className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pr-8 pl-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-100"
                  placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <label className="inline-flex items-center gap-1.5 text-sm text-slate-700 cursor-pointer whitespace-nowrap">
                <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={allShownPicked} onChange={toggleShown} />
                تحديد الكل
              </label>
            </div>
            <div className="border border-slate-200 rounded-xl overflow-auto max-h-64">
              {shown.length === 0 && <p className="text-center text-sm text-slate-400 py-6">لا يوجد موظفون.</p>}
              {shown.map((e) => {
                const mine = assignmentsLabel(assignmentsOf(e, shifts), shifts);
                const item = plan.items.find((p) => p.employee.id === e.id);
                return (
                  <label key={e.id} className="flex items-start gap-2 px-3 py-2 border-b border-slate-100 last:border-b-0 cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" className="w-4 h-4 mt-0.5 accent-primary-700" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
                    <span className="flex-1 min-w-0 text-sm">
                      <span className="font-medium text-slate-800">{e.name}</span>
                      <span className="text-xs text-slate-500 tabular-nums ms-2" dir="ltr">{e.zkCode}</span>
                      <span className="block text-xs text-slate-500">الحالي: {mine}</span>
                      {item && !item.ok && <span className="block text-xs text-rose-700">{item.error}</span>}
                      {item?.ok && item.unchanged && <span className="block text-xs text-slate-400">مطابق بالفعل</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-slate-600">
              المحددون: {targets.length}
              {replacing > 0 && ` — سيُستبدل جدول ${replacing} منهم الحالي`}
            </p>
          </>
        )}
        {error && <p role="alert" className="flex items-start gap-2 text-sm text-rose-700"><AlertTriangle className="w-4 h-4 shrink-0 mt-px" />{error}</p>}
      </div>
    </Modal>
  );
}

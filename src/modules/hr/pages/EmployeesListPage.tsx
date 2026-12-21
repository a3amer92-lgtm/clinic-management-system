import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import { Check, Pencil, Plus, Search, AlertTriangle, Copy, RotateCcw, CalendarPlus, CheckCircle2, CalendarX, UserX, X } from "lucide-react";
import { Badge, Button, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import type { HrEmployee, HrShiftAssignment } from "../types";
import EmployeeShiftsField from "../components/EmployeeShiftsField";
import BulkShiftModal, { type ApplyResult } from "../components/BulkShiftModal";
import CopyScheduleModal from "../components/CopyScheduleModal";
import RowContextMenu, { type CloseReason, type ContextMenuItem } from "../components/RowContextMenu";
import { shiftOrderRank, shiftTone } from "../components/shiftColors";
import { DAY_NAMES } from "../services/shiftsStore";
import { assignmentsLabel, validateAssignments } from "../services/employeeSchedule";
import { hasCardData } from "../services/employeeCardStore";
import { addEmployee, deleteEmployee, listClassifications, listEmployees, setEmployeesShiftAssignments, updateEmployee } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import { loadAllProfiles } from "../services/employeeProfileStore";
import { listDepartments } from "../../settings/services/organizationStore";
import {
  EMPTY_FILTERS, NO_DEPARTMENT, assignmentsOf, departmentOf, filterEmployees, scheduleStatus, shiftHoursLabel, sortDaysForDisplay,
  type DistributionFilters, type ScheduleStatus, type StatusFilter,
} from "../services/shiftDistribution";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 h-9 rounded-lg px-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
/** حقول الشريط العلوي المدمج. */
const barField =
  "h-9 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const cell = "border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm";

/** أعمدة التحديد والاسم والكود ثابتة عند ضيق الشاشة فقط (إزاحات منطقية تعمل مع RTL). */
const CB_W = 36;
const NAME_W = 168;
const CODE_W = 72;
const STATUS_W = 92;
const SHIFT_MIN_W = 330;
const stickyCb = { insetInlineStart: 0 } as const;
const stickyName = { insetInlineStart: CB_W } as const;
const stickyCode = { insetInlineStart: CB_W + NAME_W } as const;

const STATUS_BADGE: Record<ScheduleStatus, { tone: "emerald" | "slate" | "amber"; label: string }> = {
  complete: { tone: "emerald", label: "مكتمل" },
  none: { tone: "slate", label: "غير محدد" },
  incomplete: { tone: "amber", label: "غير مكتمل" },
};

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

type NewEmployeeDraft = { name: string; zkCode: string; shiftAssignments: HrShiftAssignment[] };
const EMPTY_NEW_ROW: NewEmployeeDraft = { name: "", zkCode: "", shiftAssignments: [] };

export default function EmployeesListPage() {
  const [employees, setEmployees] = useState<HrEmployee[]>(listEmployees);
  const [profiles, setProfiles] = useState(loadAllProfiles);
  const [filters, setFilters] = useState<DistributionFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [copySource, setCopySource] = useState<HrEmployee | null>(null);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<HrEmployee | null>(null);
  const [form, setForm] = useState({ name: "", zkCode: "", shiftAssignments: [] as HrShiftAssignment[], classification: "", isDoctor: false });
  const [error, setError] = useState("");
  const [rowMsg, setRowMsg] = useState("");
  const [deleting, setDeleting] = useState<HrEmployee | null>(null);
  const [clearing, setClearing] = useState<HrEmployee | null>(null);
  const [menu, setMenu] = useState<{ emp: HrEmployee; x: number; y: number } | null>(null);
  const [newRow, setNewRow] = useState<NewEmployeeDraft | null>(null);
  const newNameRef = useRef<HTMLInputElement>(null);
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const menuRow = useRef<HTMLElement | null>(null);
  /** حالة الضغط المطول (شاشات اللمس): fired يمنع فتح القائمة مرتين، suppressUntil يمنع «ضغطة» اليوم/التحديد بعد الرفع. */
  const press = useRef({ timer: 0, x: 0, y: 0, touch: false, fired: false, suppressUntil: 0 });

  const shifts = listShifts();
  const classifications = listClassifications();

  const openNewRow = useCallback(() => {
    setRowMsg("");
    setNotice("");
    setNewRow((cur) => cur ?? { ...EMPTY_NEW_ROW, shiftAssignments: [] });
    requestAnimationFrame(() => {
      tableWrapRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      newNameRef.current?.focus();
    });
  }, []);
  function cancelNewRow() {
    setNewRow(null);
    setRowMsg("");
  }
  function toggleNewDay(shiftId: string, day: number) {
    if (!newRow) return;
    const cur = newRow.shiftAssignments;
    const existing = cur.find((a) => a.shiftId === shiftId);
    let next: HrShiftAssignment[];
    if (!existing) next = [...cur, { shiftId, days: [day] }];
    else {
      const days = existing.days.includes(day) ? existing.days.filter((d) => d !== day) : [...existing.days, day].sort((p, q) => p - q);
      next = days.length ? cur.map((a) => (a.shiftId === shiftId ? { ...a, days } : a)) : cur.filter((a) => a.shiftId !== shiftId);
    }
    const err = validateAssignments(next, shifts);
    if (err) { setRowMsg(err); return; }
    setRowMsg("");
    setNewRow({ ...newRow, shiftAssignments: next });
  }
  function saveNewRow() {
    if (!newRow) return;
    const r = addEmployee({ name: newRow.name, zkCode: newRow.zkCode, shiftAssignments: newRow.shiftAssignments });
    if (!r.ok) { setRowMsg(r.error); return; }
    setRowMsg("");
    setNewRow(null);
    setNotice(`تم إضافة الموظف «${r.employee.name}».`);
    reload();
  }

  // زر «إضافة» في الهيدر الرئيسي (و Alt+N) يفتح سطر إضافة موظف مباشر داخل الجدول دون نافذة منبثقة.
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: openNewRow, shortcut: "Alt+N" }], [openNewRow]);
  useHeaderShortcuts({ add: openNewRow });

  /** أعمدة الشيفتات: كل نظام حضور معتمد (أو مسند لأي موظف) عمود مستقل، مرتبة صباحي ← نهاري ← مسائي. */
  const columns = shifts
    .filter((x) => x.approved || employees.some((e) => assignmentsOf(e, shifts).some((a) => a.shiftId === x.id)))
    .sort((a, b) => shiftOrderRank(a) - shiftOrderRank(b) || shifts.indexOf(a) - shifts.indexOf(b));

  function reload() {
    setEmployees(listEmployees());
    setProfiles(loadAllProfiles());
  }

  /** إضافة/إزالة يوم لشيفت الموظف مباشرة من عمود الشيفت (يُتحقق من التعارض عند الحفظ). */
  function toggleDay(emp: HrEmployee, shiftId: string, day: number) {
    const cur = assignmentsOf(emp, shifts);
    const existing = cur.find((a) => a.shiftId === shiftId);
    let next: HrShiftAssignment[];
    if (!existing) next = [...cur, { shiftId, days: [day] }];
    else {
      const days = existing.days.includes(day) ? existing.days.filter((d) => d !== day) : [...existing.days, day].sort((p, q) => p - q);
      next = days.length ? cur.map((a) => (a.shiftId === shiftId ? { ...a, days } : a)) : cur.filter((a) => a.shiftId !== shiftId);
    }
    const r = updateEmployee(emp.id, { shiftAssignments: next });
    if (!r.ok) { setRowMsg(r.error); return; }
    setRowMsg("");
    setNotice("");
    reload();
  }

  const visible = filterEmployees(employees, profiles, shifts, filters);
  const statusOf = (e: HrEmployee) => scheduleStatus(e, shifts);

  /** خيارات القسم: أقسام النظام + أي قسم مكتوب في كارت موظف. */
  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of listDepartments()) if (d.name.trim()) set.add(d.name.trim());
    for (const e of employees) { const d = departmentOf(e, profiles); if (d) set.add(d); }
    return [...set].sort((a, b) => a.localeCompare(b, "ar"));
  }, [employees, profiles]);

  const filtersActive = filters.name !== "" || filters.code !== "" || filters.department !== "" || filters.status !== "all";
  const setFilter = <K extends keyof DistributionFilters>(k: K, v: DistributionFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  // ── التحديد ──
  const selectedEmployees = employees.filter((e) => selected.has(e.id));
  const hiddenSelected = selectedEmployees.filter((e) => !visible.some((v) => v.id === e.id)).length;
  const allVisible = visible.length > 0 && visible.every((e) => selected.has(e.id));
  const someVisible = visible.some((e) => selected.has(e.id));
  function toggleOne(id: string) {
    setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleAllVisible() {
    setSelected((cur) => {
      const n = new Set(cur);
      for (const e of visible) { if (allVisible) n.delete(e.id); else n.add(e.id); }
      return n;
    });
  }
  function selectDepartment(dep: string) {
    if (!dep) return;
    setSelected((cur) => {
      const n = new Set(cur);
      for (const e of employees) {
        const d = departmentOf(e, profiles);
        if (dep === NO_DEPARTMENT ? d === "" : d === dep) n.add(e.id);
      }
      return n;
    });
  }

  function onApplied(r: ApplyResult) {
    setBulkOpen(false);
    setCopySource(null);
    setRowMsg("");
    setNotice(
      `تم تطبيق الجدول على ${r.applied} موظف` +
      (r.unchanged ? ` — ${r.unchanged} بدون تغيير` : "") +
      (r.skipped ? ` — تم تخطي ${r.skipped} بسبب تعارض` : "") + ".",
    );
    reload();
  }

  function openEdit(e: HrEmployee) {
    setEditing(e);
    setForm({ name: e.name, zkCode: e.zkCode, shiftAssignments: (e.shiftAssignments ?? []).map((a) => ({ ...a, days: [...a.days] })), classification: e.classification ?? "", isDoctor: !!e.isDoctor });
    setError("");
  }
  function saveEdit() {
    if (!editing) return;
    const r = updateEmployee(editing.id, form);
    if (!r.ok) { setError(r.error); return; }
    reload();
    setEditing(null);
  }
  function confirmDelete() {
    if (!deleting) return;
    const r = deleteEmployee(deleting.id);
    if (!r.ok) { setRowMsg(r.error); setDeleting(null); return; }
    setRowMsg("");
    setSelected((cur) => { const n = new Set(cur); n.delete(deleting.id); return n; });
    reload();
    setDeleting(null);
  }
  /** حذف توزيع الشيفتات فقط (الموظف وبياناته تبقى). */
  function confirmClear() {
    if (!clearing) return;
    const r = setEmployeesShiftAssignments([{ id: clearing.id, shiftAssignments: [] }]);
    if (!r.ok) setRowMsg(r.error);
    else { setRowMsg(""); setNotice(`تم حذف توزيع الشيفتات للموظف «${clearing.name}».`); reload(); }
    setClearing(null);
  }

  // ── القائمة السياقية: زر الماوس الأيمن / الضغط المطول / مفتاح القائمة (Shift+F10) ──
  function openMenu(emp: HrEmployee, x: number, y: number, row: HTMLElement) {
    menuRow.current = row;
    setMenu({ emp, x, y });
  }
  function closeMenu(reason: CloseReason) {
    setMenu(null);
    if (reason === "escape") menuRow.current?.focus({ preventScroll: true });
  }
  const cancelPress = () => { if (press.current.timer) { window.clearTimeout(press.current.timer); press.current.timer = 0; } };

  function rowHandlers(emp: HrEmployee) {
    return {
      onContextMenu: (ev: MouseEvent<HTMLTableRowElement>) => {
        ev.preventDefault();
        if (press.current.touch) {
          press.current.suppressUntil = performance.now() + 700;
          if (press.current.fired) return; // فتحها الضغط المطول بالفعل في نفس اللمسة
        }
        press.current.fired = true;
        cancelPress();
        openMenu(emp, ev.clientX, ev.clientY, ev.currentTarget);
      },
      onPointerDown: (ev: PointerEvent<HTMLTableRowElement>) => {
        press.current.fired = false;
        press.current.touch = ev.pointerType !== "mouse";
        if (ev.pointerType === "mouse") return;
        cancelPress();
        const row = ev.currentTarget;
        press.current.x = ev.clientX;
        press.current.y = ev.clientY;
        press.current.timer = window.setTimeout(() => {
          press.current.timer = 0;
          if (press.current.fired) return;
          press.current.fired = true;
          press.current.suppressUntil = performance.now() + 700;
          openMenu(emp, press.current.x, press.current.y, row);
        }, LONG_PRESS_MS);
      },
      onPointerMove: (ev: PointerEvent<HTMLTableRowElement>) => {
        if (press.current.timer && Math.hypot(ev.clientX - press.current.x, ev.clientY - press.current.y) > MOVE_TOLERANCE) cancelPress();
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
      /** بعد الضغط المطول لا نريد أن «ينقر» الإصبع يوماً أو مربع تحديد تحته. */
      onClickCapture: (ev: MouseEvent<HTMLTableRowElement>) => {
        if (performance.now() < press.current.suppressUntil) { ev.preventDefault(); ev.stopPropagation(); press.current.suppressUntil = 0; }
      },
      onKeyDown: (ev: KeyboardEvent<HTMLTableRowElement>) => {
        if (ev.key === "ContextMenu" || (ev.shiftKey && ev.key === "F10")) {
          ev.preventDefault();
          const r = ev.currentTarget.getBoundingClientRect();
          const dir = getComputedStyle(ev.currentTarget).direction;
          openMenu(emp, dir === "rtl" ? r.right - 24 : r.left + 24, r.top + r.height / 2, ev.currentTarget);
        }
      },
    };
  }

  function menuItems(emp: HrEmployee): ContextMenuItem[] {
    const st = statusOf(emp).status;
    return [
      { key: "edit", label: "تعديل", icon: <Pencil />, onSelect: () => openEdit(emp) },
      {
        key: "copy", label: "نسخ توزيع الشيفتات", icon: <Copy />, onSelect: () => setCopySource(emp),
        disabled: st !== "complete", hint: st === "none" ? "لا يوجد توزيع لنسخه" : "التوزيع غير مكتمل",
      },
      {
        key: "clear", label: "حذف توزيع الشيفتات", icon: <CalendarX />, danger: true, onSelect: () => setClearing(emp),
        disabled: st === "none", hint: "لا يوجد توزيع لحذفه",
      },
      { key: "delete", label: "حذف الموظف", icon: <UserX />, danger: true, separatorBefore: true, onSelect: () => setDeleting(emp),
        disabled: hasCardData(emp.id), hint: "لا يمكن حذف موظف له كارت — ألغِ «فعال» من كارته" },
    ];
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* شريط واحد مدمج: الفلاتر (كلها تعمل معاً) | أدوات التحديد الجماعي */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-2">
        <div className="relative w-44">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2 pointer-events-none" />
          <input className={`${barField} w-full pr-7`} placeholder="اسم الموظف" aria-label="اسم الموظف" value={filters.name}
            onChange={(e) => setFilter("name", e.target.value)} />
        </div>
        <input className={`${barField} w-28`} dir="ltr" placeholder="كود البصمة" aria-label="كود البصمة" value={filters.code}
          onChange={(e) => setFilter("code", e.target.value)} />
        <select className={`${barField} w-36`} aria-label="القسم" value={filters.department} onChange={(e) => setFilter("department", e.target.value)}>
          <option value="">كل الأقسام</option>
          {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          <option value={NO_DEPARTMENT}>بدون قسم</option>
        </select>
        <select className={`${barField} w-44`} aria-label="حالة جدول الشيفتات" value={filters.status} onChange={(e) => setFilter("status", e.target.value as StatusFilter)}>
          <option value="all">كل حالات الجدول</option>
          <option value="has">لديه جدول شيفتات</option>
          <option value="none">ليس لديه جدول شيفتات</option>
          <option value="incomplete">جدوله غير مكتمل</option>
        </select>
        <Button variant="outline" size="sm" className="!px-2" icon={<RotateCcw className="w-3.5 h-3.5" />} disabled={!filtersActive}
          aria-label="إعادة ضبط الفلاتر" title="إعادة ضبط الفلاتر" onClick={() => setFilters(EMPTY_FILTERS)}>
          إعادة ضبط
        </Button>

        <span className="hidden lg:block h-6 w-px bg-slate-200 mx-1" aria-hidden="true" />

        <span className="text-xs font-medium text-slate-700 whitespace-nowrap" aria-live="polite">
          المحددون: <span className="tabular-nums">{selected.size}</span>
          {hiddenSelected > 0 && <span className="font-normal text-slate-500"> ({hiddenSelected} خارج النتائج)</span>}
        </span>
        <select aria-label="تحديد موظفي قسم" className={`${barField} w-36`} value="" onChange={(e) => selectDepartment(e.target.value)}>
          <option value="">تحديد موظفي قسم…</option>
          {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          <option value={NO_DEPARTMENT}>بدون قسم</option>
        </select>
        <Button variant="ghost" size="sm" className="!px-2" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>إلغاء التحديد</Button>
        <div className="ms-auto">
          <Button size="sm" icon={<CalendarPlus className="w-4 h-4" />} disabled={selected.size === 0} onClick={() => setBulkOpen(true)}
            title={selected.size === 0 ? "حدد موظفاً واحداً على الأقل" : undefined}>
            تطبيق شيفت على الموظفين المحددين
          </Button>
        </div>
      </div>

      {notice && (
        <p role="status" className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="w-4 h-4 shrink-0" />{notice}</p>
      )}
      {rowMsg && (
        <p role="alert" className="flex items-center gap-2 text-xs text-rose-700"><AlertTriangle className="w-4 h-4 shrink-0" />{rowMsg}</p>
      )}

      <div ref={tableWrapRef} className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-250px)] min-h-[240px]">
        <table className="w-full border-collapse table-fixed" style={{ minWidth: CB_W + NAME_W + CODE_W + STATUS_W + Math.max(columns.length, 1) * SHIFT_MIN_W }}>
          <colgroup>
            <col style={{ width: CB_W }} />
            <col style={{ width: NAME_W }} />
            <col style={{ width: CODE_W }} />
            {columns.map((sys) => <col key={sys.id} />)}
            <col style={{ width: STATUS_W }} />
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr className="bg-primary-50 dark:bg-slate-800 text-slate-700 text-sm font-bold">
              <th className={`${cell} sticky z-30 bg-primary-50 !px-1`} style={stickyCb}>
                <input type="checkbox" className="w-4 h-4 accent-primary-700 align-middle" aria-label="تحديد كل الموظفين الظاهرين"
                  checked={allVisible} disabled={visible.length === 0}
                  ref={(el) => { if (el) el.indeterminate = someVisible && !allVisible; }} onChange={toggleAllVisible} />
              </th>
              <th className={`${cell} sticky z-30 bg-primary-50`} style={stickyName}>الاسم</th>
              <th className={`${cell} sticky z-30 bg-primary-50 !px-1 whitespace-nowrap`} style={stickyCode}>كود البصمة</th>
              {columns.map((sys) => {
                const c = shiftTone(sys, shifts.findIndex((x) => x.id === sys.id));
                const hours = shiftHoursLabel(sys);
                return (
                  <th key={sys.id} className={`${cell} ${c.card} ${c.text}`}>
                    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className={`w-2 h-2 rounded-full ${c.dot}`} aria-hidden="true" />{sys.name.trim()}
                      </span>
                      {hours && <span className="text-[11px] font-normal tabular-nums whitespace-nowrap" dir="ltr">{hours}</span>}
                    </div>
                  </th>
                );
              })}
              <th className={`${cell} !px-1 whitespace-nowrap`}>حالة الجدول</th>
            </tr>
          </thead>
          <tbody>
            {newRow && (
              <tr
                aria-label="سطر إضافة موظف جديد"
                className="bg-sky-50 outline-2 -outline-offset-2 outline-primary-500 dark:bg-sky-950/40"
                onKeyDown={(ev) => {
                  if (ev.key === "Escape") { ev.preventDefault(); cancelNewRow(); }
                  else if (ev.key === "Enter" && !(ev.target instanceof HTMLButtonElement)) { ev.preventDefault(); saveNewRow(); }
                }}
              >
                <td className={`${cell} sticky z-10 bg-sky-50 dark:bg-sky-950 px-1! text-center text-primary-700 font-bold`} style={stickyCb} title="سطر جديد">
                  +
                </td>
                <td className={`${cell} sticky z-10 bg-sky-50 dark:bg-sky-950 px-1!`} style={stickyName}>
                  <input
                    ref={newNameRef}
                    type="text"
                    autoFocus
                    aria-label="اسم الموظف الجديد"
                    placeholder="اسم الموظف"
                    className="h-7 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                    value={newRow.name}
                    onChange={(ev) => setNewRow({ ...newRow, name: ev.target.value })}
                  />
                </td>
                <td className={`${cell} sticky z-10 bg-sky-50 dark:bg-sky-950 px-1!`} style={stickyCode}>
                  <input
                    type="text"
                    dir="ltr"
                    aria-label="كود البصمة للموظف الجديد"
                    placeholder="كود ZK"
                    className="h-7 w-full rounded-md border border-slate-300 bg-white px-1.5 text-center text-xs text-slate-800 tabular-nums focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                    value={newRow.zkCode}
                    onChange={(ev) => setNewRow({ ...newRow, zkCode: ev.target.value })}
                  />
                </td>
                {columns.map((sys) => {
                  const c = shiftTone(sys, shifts.findIndex((x) => x.id === sys.id));
                  const mine = newRow.shiftAssignments.find((a) => a.shiftId === sys.id)?.days ?? [];
                  return (
                    <td key={sys.id} className={`${cell} !px-1.5`}>
                      <div className="grid grid-cols-7 gap-0.5">
                        {sortDaysForDisplay(sys.days).map((d) => {
                          const on = mine.includes(d.day);
                          return (
                            <button
                              key={d.day}
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggleNewDay(sys.id, d.day)}
                              title={`${DAY_NAMES[d.day]} ${d.checkIn} → ${d.checkOut}${on ? " — اضغط للإزالة" : " — اضغط للإضافة"}`}
                              className={`h-6 min-w-0 w-full whitespace-nowrap rounded border px-0.5 text-center text-[11px] font-medium leading-none transition-colors ${on
                                ? c.on : "bg-white border-slate-200 text-slate-500 hover:border-slate-400 hover:text-slate-700"}`}
                            >
                              {DAY_NAMES[d.day]}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
                <td className={`${cell} !px-1 text-center`}>
                  <div className="inline-flex items-center justify-center gap-1">
                    <Button size="sm" className="h-7! w-7! px-0!" onClick={saveNewRow} aria-label="حفظ الموظف" title="حفظ (Enter)">
                      <Check className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="outline" className="h-7! w-7! px-0!" onClick={cancelNewRow} aria-label="إلغاء الإضافة" title="إلغاء (Esc)">
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            )}
            {visible.length === 0 && !newRow && (
              <tr><td colSpan={4 + columns.length} className="text-center text-sm text-slate-400 py-12 border border-slate-200 dark:border-slate-700">
                {employees.length === 0 ? "لا يوجد موظفون مسجلون بعد." : "لا توجد نتائج مطابقة."}
              </td></tr>
            )}
            {visible.map((e) => {
              const isSel = selected.has(e.id);
              const isMenu = menu?.emp.id === e.id;
              const bg = isMenu ? "bg-slate-100" : isSel ? "bg-primary-50" : "bg-white";
              const st = statusOf(e);
              const badge = STATUS_BADGE[st.status];
              const sub = [departmentOf(e, profiles), e.classification, e.isDoctor ? "طبيب" : ""].filter(Boolean).join(" · ");
              return (
                <tr key={e.id} className={`${bg} pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300`}
                  tabIndex={0} aria-haspopup="menu" data-employee-id={e.id} {...rowHandlers(e)}>
                  <td className={`${cell} sticky z-10 ${bg} !px-1 text-center`} style={stickyCb}>
                    <input type="checkbox" className="w-4 h-4 accent-primary-700 align-middle" aria-label={`تحديد ${e.name}`}
                      checked={isSel} onChange={() => toggleOne(e.id)} />
                  </td>
                  <td className={`${cell} sticky z-10 ${bg}`} style={stickyName}>
                    <div className="font-medium text-slate-800 truncate" title={e.name}><EmployeeNameLink employeeId={e.id}>{e.name}</EmployeeNameLink></div>
                    {sub && <div className="text-[11px] text-slate-500 leading-tight truncate" title={sub}>{sub}</div>}
                  </td>
                  <td className={`${cell} sticky z-10 ${bg} !px-1 tabular-nums text-center`} dir="ltr" style={stickyCode}>{e.zkCode}</td>
                  {columns.map((sys) => {
                    const c = shiftTone(sys, shifts.findIndex((x) => x.id === sys.id));
                    const mine = assignmentsOf(e, shifts).find((a) => a.shiftId === sys.id)?.days ?? [];
                    return (
                      <td key={sys.id} className={`${cell} !px-1.5`}>
                        <div className="grid grid-cols-7 gap-0.5">
                          {sortDaysForDisplay(sys.days).map((d) => {
                            const on = mine.includes(d.day);
                            return (
                              <button key={d.day} type="button" aria-pressed={on} onClick={() => toggleDay(e, sys.id, d.day)}
                                title={`${DAY_NAMES[d.day]} ${d.checkIn} → ${d.checkOut}${on ? " — اضغط للإزالة" : " — اضغط للإضافة"}`}
                                className={`h-6 min-w-0 w-full whitespace-nowrap rounded border px-0.5 text-center text-[11px] font-medium leading-none transition-colors ${on
                                  ? c.on : "bg-white border-slate-200 text-slate-500 hover:border-slate-400 hover:text-slate-700"}`}>
                                {DAY_NAMES[d.day]}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                  <td className={`${cell} !px-1 text-center`}>
                    <span title={st.reason}><Badge tone={badge.tone} size="sm" dot>{badge.label}</Badge></span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        الظاهر: {visible.length} من {employees.length} — انقر بزر الماوس الأيمن على صف الموظف (أو اضغط مطولاً في الشاشات اللمسية) للتعديل أو النسخ أو الحذف.
      </p>

      {menu && (
        <RowContextMenu x={menu.x} y={menu.y} items={menuItems(menu.emp)} label={`إجراءات الموظف ${menu.emp.name}`} onClose={closeMenu} />
      )}
      {bulkOpen && selectedEmployees.length > 0 && (
        <BulkShiftModal employees={selectedEmployees} shifts={shifts} onClose={() => setBulkOpen(false)} onApplied={onApplied} />
      )}
      {copySource && (
        <CopyScheduleModal source={copySource} employees={employees} shifts={shifts} onClose={() => setCopySource(null)} onApplied={onApplied} />
      )}

      <Modal open={!!clearing} onClose={() => setClearing(null)} title="حذف توزيع الشيفتات" size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="danger" onClick={confirmClear}>حذف التوزيع</Button>
            <Button variant="outline" onClick={() => setClearing(null)}>إلغاء</Button>
          </div>
        }>
        <p className="text-sm text-slate-600 leading-relaxed">
          سيتم حذف توزيع الشيفتات للموظف «{clearing?.name}»
          {clearing ? ` (${assignmentsLabel(assignmentsOf(clearing, shifts), shifts)})` : ""}.
          يبقى الموظف وكوده وبياناته كما هي.
        </p>
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="تعديل موظف" size="md"
        footer={
          <div className="flex gap-2">
            <Button onClick={saveEdit}>حفظ</Button>
            <Button variant="outline" onClick={() => setEditing(null)}>إلغاء</Button>
          </div>
        }>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className={labelClass}>اسم الموظف</label>
            <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>كود الموظف في جهاز البصمة (ZK)</label>
            <input className={inputClass} dir="ltr" value={form.zkCode} onChange={(e) => setForm({ ...form, zkCode: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>نظام الحضور (الشيفت)</label>
            <EmployeeShiftsField value={form.shiftAssignments} shifts={shifts}
              onChange={(next) => setForm({ ...form, shiftAssignments: next })} />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>التصنيف</label>
            <input className={inputClass} list="employee-classifications-edit" value={form.classification}
              onChange={(e) => setForm({ ...form, classification: e.target.value })} placeholder="مثال: موظف اتصالات" />
            <datalist id="employee-classifications-edit">
              {classifications.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>
          <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={form.isDoctor}
              onChange={(e) => setForm({ ...form, isDoctor: e.target.checked })} />
            طبيب
          </label>
          {error && <p role="alert" className="col-span-2 text-sm text-rose-700 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{error}</p>}
        </div>
      </Modal>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="حذف موظف" size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="danger" onClick={confirmDelete}>حذف</Button>
            <Button variant="outline" onClick={() => setDeleting(null)}>إلغاء</Button>
          </div>
        }>
        <p className="text-sm text-slate-600 leading-relaxed">
          سيتم حذف «{deleting?.name}». بصماته المسحوبة ستظهر بعدها «الموظف غير مسجل» حتى يُسجَّل من جديد.
        </p>
      </Modal>
    </div>
  );
}

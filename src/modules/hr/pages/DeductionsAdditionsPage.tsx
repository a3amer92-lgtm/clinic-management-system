import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, CalendarDays, Plus, Printer, RefreshCw, CheckCheck, X, Scale, Save } from "lucide-react";
import { Button, Modal, SearchableSelect } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { listEmployees } from "../services/employeeDirectory";
import CellSelect from "../components/CellSelect";
import { loadCardData } from "../services/employeeCardStore";
import { listShifts } from "../services/shiftsStore";
import { shiftNameFor, shiftOptions } from "../services/hrLookups";
import { parseAmount } from "../services/salaryCalc";
import { UNIT_LABEL, defaultUnitType, unitPrice, type UnitType } from "../services/movementEntry";
import { legacyKindOfName, type MovementKind } from "../services/movementTypesStore";
import { listPayrollItems } from "../services/payrollItemsStore";
import { checkItemForMovement, itemsForNewMovement, movementFieldsFromItem } from "../services/movementItems";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { useAuth } from "../../../auth/AuthContext";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, addDays, esc, fieldClass, printHtml, stepBtn, tdClass as baseTd, thClass as baseTh, todayIso,
} from "../components/ledgerStyles";
import {
  MOVEMENT_STATUSES, convertApprovedToDone, deleteMovement, filterMovements, listMovements, movementTotal, newMovementId, nowLocalIso, upsertMovement,
  type DateBasis, type HrMovement, type MovementStatus,
} from "../services/movementsStore";

/** بداية نطاق التاريخ الافتراضي كما في الشاشة الأصلية (2019/04/01). */
const DEFAULT_FROM = "2019-04-01";

/** خلايا أصغر بنفس مقاس شاشة الإجازات. */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs!`;
/** yy-mm-dd كما في الشاشة الأصلية. */
const shortDate = (iso: string) => (iso.length >= 10 ? iso.slice(2, 10) : iso);
const timeOf = (iso: string) => (iso.length >= 16 ? iso.slice(11, 16) : "");
const money = (n: number) => n.toFixed(2);

/** ألوان الحالات: خلفية الصف الخفيفة + الشارة + مربع دليل الألوان. */
const STATUS_STYLE: Record<MovementStatus, { row: string; badge: string; swatch: string }> = {
  "رفض": TONE_REJECT,
  "إلغاء": TONE_CANCEL,
  "طلب": TONE_REQUEST,
  "موافقة": {
    row: "bg-emerald-50 hover:bg-emerald-100/70 dark:bg-emerald-950/25 dark:hover:bg-emerald-950/45",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    swatch: "bg-emerald-200 border-emerald-400 dark:bg-emerald-900 dark:border-emerald-700",
  },
  "تم بالفعل": {
    row: "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60",
    badge: "bg-white text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600",
    swatch: "bg-white border-slate-400 dark:bg-slate-900 dark:border-slate-500",
  },
};

/**
 * لون السطر كاملاً حسب تصنيف الحركة المسجَّل (إضافة/خصم) لا حسب الحالة أو المبلغ أو الموظف.
 * الحالة تبقى ظاهرة بشارتها الملونة ودليل الألوان. حركة قديمة تعذّر تحديد تصنيفها تحتفظ بلون حالتها.
 */
const KIND_ROW: Record<MovementKind, string> = {
  addition: "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40",
  deduction: "bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/40",
};
const rowTone = (m: HrMovement) => {
  const k = m.kind ?? legacyKindOfName(m.type);
  return k ? KIND_ROW[k] : STATUS_STYLE[m.status].row;
};

/** ترتيب عناصر دليل الألوان كما في الشاشة الأصلية (من اليمين لليسار). */
const LEGEND_ORDER: MovementStatus[] = ["طلب", "إلغاء", "رفض", "موافقة", "تم بالفعل"];

/** سطر الإدخال المباشر (جديد أو تعديل). unit=null يعني أن قيمة الوحدة غير متاحة من الكارت. */
interface Draft {
  id: string; isNew: boolean; dirty: boolean; priced: boolean; shiftTouched: boolean; unitTouched: boolean;
  /** itemTouched: اختار المستخدم بنداً في هذه الجلسة (وإلا يبقى بند/اسم الحركة المحفوظ كما هو). */
  itemId?: string; itemCode?: number; itemTouched: boolean;
  enteredAt: string; enteredBy: string; type: string; kind: MovementKind; eventDate: string;
  employeeId: string; employeeName?: string; shift: string; unitType?: UnitType; unit: number | null;
  quantity: string; status: MovementStatus; notes: string; source?: string;
}

export default function DeductionsAdditionsPage() {
  const [movements, setMovements] = useState<HrMovement[]>(listMovements);
  const [employees, setEmployees] = useState(listEmployees);

  const [basis, setBasis] = useState<DateBasis>("event");
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(todayIso);
  const [type, setType] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [source, setSource] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** تعريفات البنود من شاشة «بنود إضافية للرواتب» (المصدر الوحيد)؛ لا تُحفظ ولا تُعدَّل من هنا. */
  const [items, setItems] = useState(listPayrollItems);
  const { user } = useAuth();
  const me = user?.username ?? "";
  const canDecide = user?.role === "مدير عام";
  const { menu, rowProps, closeMenu } = useRowContextMenu<HrMovement>();

  /** لا يُستبدل سطر فيه تعديلات غير محفوظة. */
  const busy = useCallback(() => {
    if (!draft?.dirty) return false;
    setNotice({ tone: "err", text: "احفظ السطر المفتوح (Enter) أو ألغِه (Esc) أولاً." });
    return true;
  }, [draft]);

  const openAdd = useCallback(() => {
    if (busy()) return;
    setNotice(null);
    setDraft({
      id: newMovementId(), isNew: true, dirty: false, priced: false, shiftTouched: false, unitTouched: false,
      itemTouched: false, enteredAt: nowLocalIso(), enteredBy: me, type: "", kind: "deduction", eventDate: todayIso(),
      employeeId: "", shift: "", unit: null, quantity: "1", status: "طلب", notes: "",
    });
  }, [busy, me]);

  const canEdit = (m: HrMovement) => canDecide || m.status === "طلب";

  function startEdit(m: HrMovement) {
    if (!canEdit(m)) return setNotice({ tone: "err", text: "تعديل هذه الحركة من صلاحية المدير العام." });
    if (busy()) return;
    setNotice(null);
    setDraft({
      ...m, isNew: false, dirty: false, priced: false, shiftTouched: true, unitTouched: !!m.unitType,
      itemTouched: false, kind: m.kind ?? legacyKindOfName(m.type) ?? "deduction", quantity: String(m.quantity),
    });
  }

  // فتح كارت الموظف بالضغط المزدوج على اسمه فقط (الربط بـ Employee ID، والكارت يتحقق من حالته عند فتحه).
  const navigate = useNavigate();
  const editTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(editTimer.current), []);
  const employeeIds = useMemo(() => new Set(employees.map((e) => e.id)), [employees]);
  /**
   * نقرة واحدة على الاسم تبقى «تعديل السطر» كما كانت (بعد مهلة قصيرة ننتظر فيها نقرة ثانية)،
   * ونقرتان متتاليتان تفتحان كارت الموظف وتلغيان التعديل. النقر على أي خلية أخرى لا يتأثر.
   */
  function onNameClick(e: MouseEvent, m: HrMovement) {
    e.stopPropagation();
    window.clearTimeout(editTimer.current);
    if (e.detail >= 2) { navigate(`/settings/hr/employee-card?employee=${encodeURIComponent(m.employeeId)}`); return; }
    editTimer.current = window.setTimeout(() => startEdit(m), 250);
  }

  const nameOf = useMemo(() => {
    const byId = new Map(employees.map((e) => [e.id, e.name]));
    return (m: HrMovement) => byId.get(m.employeeId) ?? m.employeeName ?? "—";
  }, [employees]);

  const typeOptions = useMemo(
    () => [...new Set(movements.map((m) => m.type).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")).map((v) => ({ value: v, label: v })),
    [movements],
  );
  const sourceOptions = useMemo(
    () => [...new Set(movements.map((m) => m.source).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "ar")).map((v) => ({ value: v, label: v })),
    [movements],
  );
  const employeeOptions = useMemo(
    () => [...employees].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((e) => ({ value: e.id, label: e.name })),
    [employees],
  );

  // الترتيب كما هو محفوظ (نفس ترتيب الشاشة الأصلية) دون إعادة ترتيب.
  const rows = useMemo(
    () => filterMovements(movements, { type, employeeId, source, basis, from, to }),
    [movements, type, employeeId, source, basis, from, to],
  );

  const approvedIds = useMemo(() => new Set(rows.filter((r) => r.status === "موافقة").map((r) => r.id)), [rows]);

  /** يعيد حساب قيمة الوحدة من كارت الموظف (يُقرأ الكارت لحظة الحساب). */
  function price(d: Draft): Draft & { priceError?: string } {
    const unitType = d.unitType ?? defaultUnitType(d.kind);
    if (!d.employeeId) return { ...d, unitType, unit: null, priced: true };
    const res = unitPrice(unitType, loadCardData(d.employeeId), employees.find((e) => e.id === d.employeeId), listShifts(), d.shift, d.eventDate);
    return { ...d, unitType, priced: true, unit: res.ok ? res.value : null, priceError: res.ok ? undefined : res.error };
  }

  /** أي تغيير في السطر؛ reprice للحقول التي تغيّر قيمة الوحدة. */
  function change(patch: Partial<Draft>, reprice = false) {
    if (!draft) return;
    let next: Draft = { ...draft, ...patch, dirty: true };
    if (("employeeId" in patch || "eventDate" in patch) && !next.shiftTouched) {
      next.shift = shiftNameFor(employees.find((e) => e.id === next.employeeId), next.eventDate);
    }
    if ("type" in patch && !next.unitTouched) next.unitType = defaultUnitType(next.kind);
    if (reprice) next = price(next);
    setNotice(null);
    setDraft(next);
  }

  const toggleUnit = () => change({ unitType: (draft?.unitType ?? "shift") === "hour" ? "shift" : "hour", unitTouched: true }, true);

  const quantityOf = (d: Draft) => parseAmount(d.quantity);
  const totalOf = (d: Draft) => (d.unit !== null && quantityOf(d) > 0 ? movementTotal(d.unit, quantityOf(d)) : null);

  function saveDraft() {
    if (!draft) return;
    const d: Draft & { priceError?: string } = draft.priced ? price(draft) : draft;
    const fail = (text: string) => { setDraft(d); setNotice({ tone: "err", text }); };
    if (!d.type) return fail("اختر الحركة.");
    if (!d.employeeId) return fail("اختر الموظف.");
    // حركة جديدة (أو تغيير بندها): لا بد من بند معرَّف وفعّال ومخصص لنظام مرتب الموظف. الحركة القديمة غير المعدَّلة بندها تبقى كما سُجّلت.
    const itemCheck = d.isNew || d.itemTouched ? checkItemForMovement(items, d.itemId) : null;
    if (itemCheck && !itemCheck.ok) return fail(itemCheck.error);
    if (!d.eventDate) return fail("أدخل تاريخ الحدث.");
    const quantity = quantityOf(d);
    if (!(quantity > 0)) return fail("أدخل كمية أكبر من صفر.");
    if (d.unit === null) return fail(`بيانات المرتب غير مكتملة: ${d.priceError ?? "لا توجد قيمة للوحدة."} أكملها من كارت الموظف ثم احفظ.`);
    const rec: HrMovement = {
      id: d.id, enteredAt: d.enteredAt, enteredBy: d.enteredBy, type: d.type, kind: d.kind, itemId: d.itemId, itemCode: d.itemCode, eventDate: d.eventDate,
      employeeId: d.employeeId, employeeName: employees.find((e) => e.id === d.employeeId)?.name ?? d.employeeName,
      shift: d.shift, unitType: d.unitType, unit: d.unit, quantity, total: movementTotal(d.unit, quantity),
      status: d.status, notes: d.notes.trim(), source: d.source,
      ...(itemCheck?.ok ? movementFieldsFromItem(itemCheck.item) : {}),
    };
    // الحفظ بالمعرّف نفسه، فتكرار الضغط يعدّل السطر ولا يكرره.
    if (!upsertMovement(rec)) return fail("تعذّر الحفظ (مساحة التخزين غير متاحة).");
    setMovements(listMovements());
    const visible = filterMovements([rec], { type, employeeId, source, basis, from, to }).length > 0;
    if (!visible) {
      setType(""); setEmployeeId(""); setSource("");
      const day = (basis === "entry" ? rec.enteredAt : rec.eventDate).slice(0, 10);
      if (from && day < from) setFrom(day);
      if (to && day > to) setTo(day);
    }
    setSavedId(rec.id);
    setDraft(null);
    setNotice({ tone: "ok", text: `${d.isNew ? "تمت إضافة" : "تم تعديل"} الحركة${visible ? "." : " (تم توسيع الفلاتر لإظهارها)."}` });
  }

  function remove(m: HrMovement) {
    if (!window.confirm(`حذف حركة «${m.type}» للموظف «${nameOf(m)}»؟`)) return;
    if (deleteMovement(m.id, me)) setMovements(listMovements());
    else setNotice({ tone: "err", text: "تعذّر حذف الحركة." });
  }

  // أزرار الهيدر «إضافة» و«حفظ» (واختصاراها Alt+N و Ctrl+S).
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: openAdd, shortcut: "Alt+N" },
    ...(draft ? [{ id: "save", label: "حفظ", icon: Save, onClick: saveDraft, shortcut: "Ctrl+S" }] : []),
  ], [openAdd, draft]);
  useHeaderShortcuts({ add: openAdd, save: draft ? saveDraft : undefined });

  // يُظهر السطر الجديد إن كان أسفل الجدول.
  useEffect(() => {
    if (draft?.isNew) document.getElementById(`mv-row-${draft.id}`)?.scrollIntoView({ block: "nearest" });
  }, [draft?.id, draft?.isNew]);

  // يمرّر الجدول إلى الصف الذي حُفظ للتو.
  useEffect(() => {
    if (savedId) document.getElementById(`mv-row-${savedId}`)?.scrollIntoView({ block: "nearest" });
  }, [savedId, movements]);

  /** اعتماد / رفض / إلغاء من قائمة الزر الأيمن، وعند الرفض يُطلب السبب ويُضاف للملاحظات. */
  function decide(m: HrMovement, status: MovementStatus) {
    let notes = m.notes;
    if (status === "رفض") {
      const why = window.prompt("سبب الرفض:");
      if (why === null) return;
      notes = [notes, why.trim()].filter(Boolean).join(" — ");
    }
    const next = { ...m, status, notes };
    if (!upsertMovement(next)) return setNotice({ tone: "err", text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
    setMovements(listMovements());
    setSavedId(m.id);
    setNotice({ tone: "ok", text: `تم تغيير حالة حركة «${nameOf(m)}» إلى «${status}».` });
  }

  function refresh() {
    setItems(listPayrollItems());
    setMovements(listMovements());
    setEmployees(listEmployees());
    setNotice(null);
    setSavedId(null);
  }

  function convertAll() {
    setConfirmOpen(false);
    const n = convertApprovedToDone(approvedIds);
    if (n === null) setNotice({ tone: "err", text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
    else setNotice({ tone: "ok", text: n > 0 ? `تم تحويل ${n} حركة من «موافقة» إلى «تم بالفعل».` : "لا توجد حركات بحالة «موافقة» لتحويلها." });
    setMovements(listMovements());
  }

  function printReport() {
    const body = rows.map((m) =>
      `<tr class="s${MOVEMENT_STATUSES.indexOf(m.status)}"><td>${esc(timeOf(m.enteredAt))} ${esc(shortDate(m.enteredAt))}</td><td>${esc(m.enteredBy)}</td><td>${esc(m.type)}</td>` +
      `<td>${esc(shortDate(m.eventDate))}</td><td>${esc(nameOf(m))}</td><td>${esc(m.shift)}</td><td>${money(m.unit)} ${m.unitType ? UNIT_LABEL[m.unitType] : ""}</td><td>${money(m.quantity)}</td>` +
      `<td>${money(m.total)}</td><td>${esc(m.status)}</td><td class="l">${esc(m.notes)}</td></tr>`).join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الخصومات والإضافات</title>
<style>body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:14px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0 8px;font-size:12px;color:#475569}
table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e3a8a;color:#fff;padding:5px;border:1px solid #1e3a8a}td{padding:4px 5px;border:1px solid #cbd5e1;text-align:center}td.l{text-align:right}
tr{page-break-inside:avoid}.s0{background:#fef3c7}.s1{background:#e2e8f0}.s2{background:#ffe4e6}.s3{background:#d1fae5}</style></head><body>
<h1>الخصومات والإضافات</h1><p>عدد السجلات: ${rows.length} / ${movements.length}</p>
<table><thead><tr><th>تاريخ الإدخال</th><th>مدخل الطلب</th><th>الحركة</th><th>تاريخ الحدث</th><th>الموظف</th><th>الشيفت</th><th>الوحدة</th><th>الكمية</th><th>الإجمالي</th><th>الحالة</th><th>ملاحظات / تفاصيل</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
    printHtml(html);
  }

  /** حقل تاريخ مع زرّي اليوم السابق/التالي، وعنوانه بجانبه. */
  const dateField = (label: string, short: string, value: string, set: (v: string) => void) => (
    <div className="flex shrink-0 items-center">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 me-1">{short}</span>
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, -1))} disabled={!value}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-3 h-3" /></button>
      <input type="date" dir="ltr" className={`${fieldClass} h-7! px-1! text-[11.5px]! w-28`} value={value} aria-label={label} title={label} onChange={(e) => set(e.target.value)} />
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, 1))} disabled={!value}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-3 h-3" /></button>
    </div>
  );

  const radio = (value: DateBasis, label: string) => (
    <label className="inline-flex items-center gap-1 h-7 cursor-pointer whitespace-nowrap text-[11.5px] text-slate-700 dark:text-slate-200">
      <input type="radio" name="movement-date-basis" className="h-3.5 w-3.5 accent-primary-700" checked={basis === value} onChange={() => setBasis(value)} />
      {label}
    </label>
  );

  /** قائمة بلا عنوان ظاهر: نص «الكل» يوضّح الحقل، والعنوان يبقى لقارئ الشاشة. */
  const filterField = (label: string, all: string, value: string, options: { value: string; label: string }[], set: (v: string) => void) => (
    <SearchableSelect className="flex-1 min-w-24 [&>label]:sr-only" label={label} value={value} options={options} allLabel={all} onChange={set} />
  );
  /** سطر الإدخال داخل الجدول بنفس ترتيب الأعمدة. */
  function editRow(d: Draft) {
    const td = `${tdClass} px-1! text-center`;
    const field = `${fieldClass} h-7! w-full min-w-0 px-1! text-xs!`;
    const total = totalOf(d);
    const error = d.priced && d.employeeId && d.unit === null ? price(d).priceError : undefined;
    const tone = (k: MovementKind) => (k === "addition" ? "bg-green-100 text-green-950 dark:bg-green-950 dark:text-green-100" : undefined);
    // البنود من شاشة «بنود إضافية للرواتب»: الفعّالة والمحددة «خصم وإضافة» فقط؛ الإضافات (استحقاق) أولاً بخلفية خضراء ثم الخصومات (استقطاع).
    const typeItems = itemsForNewMovement(items)
      .sort((x, y) => Number(x.kind === "deduction") - Number(y.kind === "deduction"))
      .map(({ item, kind }) => ({ value: item.id, label: `${item.name} · ${item.code}`, className: tone(kind) }));
    const current = d.itemId ? typeItems.find((t) => t.value === d.itemId) : undefined;
    // اسم الحركة المحفوظ (قديمة بلا بند، أو بند عُطّل/تغير نطاقه بعد التسجيل) يبقى ظاهراً ولا يضيع عند التعديل.
    if (d.type && !current) typeItems.push({ value: "__current", label: d.itemId ? `${d.type} (غير متاح حالياً)` : `${d.type} (حركة قديمة)`, className: tone(d.kind) });
    const people = employeeOptions.some((o) => o.value === d.employeeId) || !d.employeeId
      ? employeeOptions : [...employeeOptions, { value: d.employeeId, label: d.employeeName ?? "—" }];
    return (
      <tr key={d.id} id={`mv-row-${d.id}`} aria-label={d.isNew ? "سطر جديد" : "تعديل سطر"}
        className="border-y bg-sky-50 outline-2 -outline-offset-2 outline-primary-500 dark:bg-sky-950/40"
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
          if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); saveDraft(); }
        }}>
        <td className={`${td} tabular-nums`}><bdi dir="ltr" className="whitespace-nowrap">{timeOf(d.enteredAt)} {shortDate(d.enteredAt)}</bdi></td>
        <td className={td}>{d.enteredBy}</td>
        <td className={td}>
          <CellSelect label="الحركة" autoFocus={d.isNew} value={current?.value ?? (d.type ? "__current" : "")} options={typeItems}
            onChange={(v) => {
              const o = itemsForNewMovement(items).find((x) => x.item.id === v);
              if (o) change({ type: o.item.name, kind: o.kind, itemId: o.item.id, itemCode: o.item.code, itemTouched: true }, true);
            }} />
        </td>
        <td className={td}>
          <input type="date" dir="ltr" aria-label="تاريخ الحدث" className={`${field} min-w-27`} value={d.eventDate}
            onChange={(e) => change({ eventDate: e.target.value }, true)} />
        </td>
        <td className={td}>
          <CellSelect label="الموظف" value={d.employeeId} options={people} onChange={(v) => change({ employeeId: v }, true)} />
        </td>
        <td className={td}>
          <select aria-label="الشيفت" className={field} value={d.shift} onChange={(e) => change({ shift: e.target.value, shiftTouched: true }, true)}>
            <option value="">—</option>
            {shiftOptions(d.shift).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </td>
        <td className={td}>
          <button type="button" onDoubleClick={toggleUnit} title="دبل كليك للتبديل بين ساعة وشيفت"
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); toggleUnit(); } }}
            className="flex h-7 w-full select-none items-center justify-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-1 cursor-pointer whitespace-nowrap tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:border-emerald-800 dark:bg-emerald-950/40">
            <span>{d.unit === null ? "—" : money(d.unit)}</span>
            {d.unitType && <b className="text-[10.5px] text-emerald-800 dark:text-emerald-300">{UNIT_LABEL[d.unitType]}</b>}
          </button>
        </td>
        <td className={td}>
          <input inputMode="decimal" size={3} aria-label="الكمية" className={`${field} text-center`} value={d.quantity}
            onFocus={(e) => e.target.select()} onChange={(e) => change({ quantity: e.target.value })} />
        </td>
        <td className={`${td} tabular-nums font-bold`} aria-live="polite">{total === null ? "—" : money(total)}</td>
        <td className={td}>
          {canDecide ? (
            <select aria-label="الحالة" className={field} value={d.status} onChange={(e) => change({ status: e.target.value as MovementStatus })}>
              {MOVEMENT_STATUSES.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          ) : d.status}
        </td>
        <td className={td}>
          <div className="flex items-center gap-1">
            <input size={6} aria-label="ملاحظات / تفاصيل" className={`${field} flex-1`} value={d.notes} onChange={(e) => change({ notes: e.target.value })} />
            <Button size="sm" className="w-7 px-0!" onClick={saveDraft} aria-label="حفظ" title="حفظ (Enter)">✓</Button>
            <Button size="sm" variant="outline" className="w-7 px-0!" onClick={() => { setDraft(null); setNotice(null); }} aria-label="إلغاء" title="إلغاء (Esc)">✕</Button>
          </div>
          {error && <p role="alert" className="mt-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">{error}</p>}
        </td>
      </tr>
    );
  }

  const filtered = !!(type || employeeId || source);
  const clearFilters = () => { setType(""); setEmployeeId(""); setSource(""); };

  return (
    <div className="flex flex-col gap-2 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الفلاتر: سطر واحد على الشاشات المكتبية */}
      <section aria-label="الفلاتر وأدوات الشاشة"
        className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0">
        {dateField("تاريخ من", "من", from, setFrom)}
        {dateField("تاريخ إلى", "إلى", to, setTo)}
        <div role="radiogroup" aria-label="أساس التاريخ" className="flex shrink-0 items-center gap-2">
          {radio("entry", "تاريخ الإدخال")}
          {radio("event", "تاريخ الحدث")}
        </div>
        {filterField("الموظف", "كل الموظفين", employeeId, employeeOptions, setEmployeeId)}
        {filterField("نوع حركة", "كل الحركات", type, typeOptions, setType)}
        {filterField("بواسطة", "بواسطة: الكل", source, sourceOptions, setSource)}
        <div className="flex shrink-0 gap-1">
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="مسح الفلاتر" title="مسح الفلاتر" onClick={clearFilters} disabled={!filtered}>
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="تحديث" title="تحديث" onClick={refresh}>
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="طباعة" title="طباعة" onClick={printReport}>
            <Printer aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
          <Button variant="primary" size="sm" className="w-7 px-0!" aria-label="تحويل جميع الموافقات إلى تم بالفعل" title="تحويل جميع الموافقات إلى تم بالفعل" onClick={() => setConfirmOpen(true)} disabled={approvedIds.size === 0 || !!draft || !canDecide}>
            <CheckCheck aria-hidden="true" className="w-3.5 h-3.5" />
          </Button>
        </div>
      </section>

      {notice && (
        <div role="status" className={`rounded-xl border px-3 py-2 text-sm ${notice.tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>
          {notice.text}
        </div>
      )}

      {/* الجدول */}
      <section aria-label="جدول الخصومات والإضافات"
        className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[1100px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-24`}><CalendarDays aria-hidden="true" className="inline w-4 h-4 me-1.5" />تاريخ الإدخال</th>
              <th scope="col" className={`${thClass} w-16`}>مدخل الطلب</th>
              <th scope="col" className={`${thClass} w-32`}>الحركة</th>
              <th scope="col" className={`${thClass} w-20`}>تاريخ الحدث</th>
              <th scope="col" className={`${thClass} min-w-32`}>الموظف</th>
              <th scope="col" className={`${thClass} w-24`}>الشيفت</th>
              <th scope="col" className={`${thClass} w-24`}>الوحدة</th>
              <th scope="col" className={`${thClass} w-16`}>الكمية</th>
              <th scope="col" className={`${thClass} w-16`}>الإجمالي</th>
              <th scope="col" className={`${thClass} w-20`}>الحالة</th>
              <th scope="col" className={`${thClass} min-w-40`}>ملاحظات / تفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !draft ? (
              <tr>
                <td colSpan={11} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Scale aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {movements.length === 0 ? "لا توجد حركات مسجلة." : "لا توجد حركات مطابقة للفلاتر الحالية."}
                </td>
              </tr>
            ) : rows.map((m) => draft?.id === m.id ? editRow(draft) : (
              <tr key={m.id} {...rowProps(m)} id={`mv-row-${m.id}`} tabIndex={0} title="انقر للتعديل، وزر الماوس الأيمن للإجراءات" onClick={() => startEdit(m)}
                onKeyDown={(e) => { if (e.key === "Enter") startEdit(m); else rowProps(m).onKeyDown(e); }}
                className={`cursor-pointer border-y border-slate-200/80 dark:border-slate-700/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 ${rowTone(m)} ${m.id === savedId ? "ring-2 ring-inset ring-primary-500" : ""}`}>
                <td className={`${tdClass} text-center tabular-nums`}>
                  <bdi className="inline-flex items-center gap-2 whitespace-nowrap">
                    <span dir="ltr" className="font-semibold">{timeOf(m.enteredAt)}</span>
                    <span dir="ltr" className="text-slate-500 dark:text-slate-400">{shortDate(m.enteredAt)}</span>
                  </bdi>
                </td>
                <td className={`${tdClass} text-center tabular-nums`}>{m.enteredBy}</td>
                <td className={`${tdClass} font-medium`}>{m.type}</td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{shortDate(m.eventDate)}</span></td>
                <td className={`${tdClass} font-medium`}>
                  {employeeIds.has(m.employeeId)
                    ? <span onClick={(e) => onNameClick(e, m)} title="اضغط مرتين لفتح كارت الموظف"
                        className="cursor-pointer select-none underline decoration-transparent decoration-dotted underline-offset-4 transition-colors hover:text-primary-700 hover:decoration-current dark:hover:text-primary-400">{nameOf(m)}</span>
                    : nameOf(m)}
                </td>
                <td className={`${tdClass} text-center`}>{m.shift}</td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}>
                  {money(m.unit)}{m.unitType && <b className="ms-1 text-[10.5px] text-slate-500 dark:text-slate-400">{UNIT_LABEL[m.unitType]}</b>}
                </td>
                <td className={`${tdClass} text-center tabular-nums`}>{money(m.quantity)}</td>
                <td className={`${tdClass} text-center tabular-nums font-bold`}>{money(m.total)}</td>
                <td className={`${tdClass} text-center`}>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLE[m.status].badge}`}>{m.status}</span>
                </td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{m.notes}</td>
              </tr>
            ))}
            {draft && !rows.some((r) => r.id === draft.id) && editRow(draft)}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي: دليل ألوان الحالات + عدد السجلات */}
      <footer className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="دليل ألوان الحالات">
          {LEGEND_ORDER.map((s) => (
            <li key={s} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block h-4 w-6 rounded border ${STATUS_STYLE[s].swatch}`} />
              {s}
            </li>
          ))}
        </ul>
        <span className="ms-auto tabular-nums" dir="ltr" aria-live="polite">
          Record <b>{rows.length}</b> / <b>{movements.length}</b>
        </span>
      </footer>

      {menu && (() => {
        const m = menu.item;
        const locked = m.status === "موافقة" || m.status === "تم بالفعل";
        const open = m.status === "طلب";
        return (
          <RowContextMenu x={menu.x} y={menu.y} label="إجراءات الحركة" onClose={closeMenu} items={[
            { key: "edit", label: "تعديل", disabled: !canEdit(m), onSelect: () => startEdit(m) },
            { key: "ok", label: "اعتماد", disabled: !canDecide || !open, onSelect: () => decide(m, "موافقة") },
            { key: "no", label: "رفض", disabled: !canDecide || !open, onSelect: () => decide(m, "رفض") },
            { key: "cancel", label: "إلغاء الحركة", disabled: m.status === "إلغاء" || (locked && !canDecide), onSelect: () => decide(m, "إلغاء") },
            { key: "del", label: "حذف", danger: true, disabled: locked || !canEdit(m), onSelect: () => remove(m) },
          ]} />
        );
      })()}

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="تحويل جميع الموافقات إلى تم بالفعل" size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>رجوع</Button>
            <Button variant="primary" onClick={convertAll}>تحويل</Button>
          </>
        }>
        <p className="text-sm text-slate-700 dark:text-slate-200">
          سيتم تحويل <b className="tabular-nums">{approvedIds.size}</b> حركة بحالة «موافقة» من الحركات المعروضة حالياً إلى «تم بالفعل». هل تريد المتابعة؟
        </p>
      </Modal>
    </div>
  );
}

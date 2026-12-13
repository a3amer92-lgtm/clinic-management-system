import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, Plus, Printer, RefreshCw, CheckCheck, X, Scale } from "lucide-react";
import { Button, Modal, SearchableSelect } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { listEmployees } from "../services/employeeDirectory";
import MovementFormDialog from "../components/MovementFormDialog";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, addDays, clearBtn, esc, fieldClass, labelClass, printHtml, stepBtn, tdClass, thClass, todayIso,
} from "../components/ledgerStyles";
import {
  MOVEMENT_STATUSES, convertApprovedToDone, filterMovements, listMovements,
  type DateBasis, type HrMovement, type MovementStatus,
} from "../services/movementsStore";

/** بداية نطاق التاريخ الافتراضي كما في الشاشة الأصلية (2019/04/01). */
const DEFAULT_FROM = "2019-04-01";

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

/** ترتيب عناصر دليل الألوان كما في الشاشة الأصلية (من اليمين لليسار). */
const LEGEND_ORDER: MovementStatus[] = ["طلب", "إلغاء", "رفض", "موافقة", "تم بالفعل"];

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

  /** نموذج الإضافة/التعديل: initial=null حركة جديدة. key يعيد تهيئة النموذج في كل فتح. */
  const [form, setForm] = useState<{ initial: HrMovement | null; key: string } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const openAdd = useCallback(() => setForm({ initial: null, key: `new-${Date.now()}` }), []);
  // زر «إضافة» الموجود في الهيدر العلوي يفتح نموذج حركة جديدة (يُسجَّل طالما الشاشة ظاهرة فقط).
  useToolbarActions([{ id: "add", label: "إضافة", icon: Plus, onClick: openAdd, shortcut: "Alt+N" }], [openAdd]);
  useHeaderShortcuts({ add: openAdd }, !form);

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

  /** بعد الحفظ: يظهر السجل في الجدول فوراً حتى لو كانت الفلاتر الحالية تخفيه (نوسّعها ونُعلم المستخدم). */
  function onSaved(saved: HrMovement) {
    const list = listMovements();
    setMovements(list);
    setEmployees(listEmployees());
    const visible = filterMovements([saved], { type, employeeId, source, basis, from, to }).length > 0;
    if (!visible) {
      setType(""); setEmployeeId(""); setSource("");
      const day = (basis === "entry" ? saved.enteredAt : saved.eventDate).slice(0, 10);
      if (from && day < from) setFrom(day);
      if (to && day > to) setTo(day);
    }
    setSavedId(saved.id);
    setForm(null);
    setNotice({ tone: "ok", text: `${form?.initial ? "تم تعديل" : "تمت إضافة"} الحركة${visible ? "." : " (تم توسيع الفلاتر لإظهارها)."}` });
  }

  // يمرّر الجدول إلى الصف الذي حُفظ للتو.
  useEffect(() => {
    if (savedId) document.getElementById(`mv-row-${savedId}`)?.scrollIntoView({ block: "nearest" });
  }, [savedId, movements]);

  function refresh() {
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
      `<td>${esc(shortDate(m.eventDate))}</td><td>${esc(nameOf(m))}</td><td>${esc(m.shift)}</td><td>${money(m.unit)}</td><td>${money(m.quantity)}</td>` +
      `<td>${money(m.total)}</td><td>${esc(m.status)}</td><td class="l">${esc(m.notes)}</td></tr>`).join("");
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الخصومات والإضافات</title>
<style>body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;margin:14px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0 8px;font-size:12px;color:#475569}
table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e3a8a;color:#fff;padding:5px;border:1px solid #1e3a8a}td{padding:4px 5px;border:1px solid #cbd5e1;text-align:center}td.l{text-align:right}
tr{page-break-inside:avoid}.s0{background:#fef3c7}.s1{background:#e2e8f0}.s2{background:#ffe4e6}.s3{background:#d1fae5}</style></head><body>
<h1>الخصومات والإضافات</h1><p>عدد السجلات: ${rows.length} / ${movements.length}</p>
<table><thead><tr><th>تاريخ الإدخال</th><th>مدخل الطلب</th><th>الحركة</th><th>تاريخ الحدث</th><th>الموظف</th><th>الشيفت</th><th>الوحدة</th><th>الكمية</th><th>الإجمالي</th><th>الحالة</th><th>ملاحظات / تفاصيل</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
    printHtml(html);
  }

  /** حقل تاريخ مع زرّي اليوم السابق/التالي (الأسهم < > في الشاشة الأصلية). */
  const dateField = (label: string, value: string, set: (v: string) => void) => (
    <div className="flex items-center gap-1">
      <span className={`${labelClass} w-12`}>{label}</span>
      <button type="button" className={stepBtn} onClick={() => value && set(addDays(value, -1))} disabled={!value}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-4 h-4" /></button>
      <input type="date" dir="ltr" className={`${fieldClass} w-36`} value={value} aria-label={label} onChange={(e) => set(e.target.value)} />
      <button type="button" className={stepBtn} onClick={() => value && set(addDays(value, 1))} disabled={!value}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-4 h-4" /></button>
    </div>
  );

  const radio = (value: DateBasis, label: string) => (
    <label className="inline-flex items-center gap-2 h-9 cursor-pointer whitespace-nowrap text-sm text-slate-700 dark:text-slate-200">
      <input type="radio" name="movement-date-basis" className="h-4 w-4 accent-primary-700" checked={basis === value} onChange={() => setBasis(value)} />
      {label}
    </label>
  );

  /** حقل اختيار مع زر المسح (C في الشاشة الأصلية). */
  const filterField = (label: string, value: string, options: { value: string; label: string }[], set: (v: string) => void, allLabel: string, cls: string) => (
    <div className="flex items-end gap-2">
      <SearchableSelect className={cls} label={label} value={value} options={options} allLabel={allLabel} onChange={set} />
      <button type="button" className={clearBtn} onClick={() => set("")} disabled={!value} aria-label={`مسح ${label}`} title={`مسح ${label}`}>
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 min-h-[calc(100vh-9.5rem)]">
      {/* شريط الأدوات والفلاتر — نفس ترتيب الشاشة الأصلية من اليمين لليسار */}
      <section aria-label="الفلاتر وأدوات الشاشة"
        className="flex flex-wrap items-start gap-x-6 gap-y-4 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {dateField("تاريخ من", from, setFrom)}
            {radio("entry", "تاريخ الإدخال")}
          </div>
          <div className="flex items-center gap-3">
            {dateField("إلى", to, setTo)}
            {radio("event", "تاريخ الحدث")}
          </div>
        </div>

        <div className="w-full sm:w-52">
          {filterField("بواسطة", source, sourceOptions, setSource, "الكل", "flex-1")}
        </div>

        <div className="flex flex-col gap-2 w-full sm:w-64">
          {filterField("نوع حركة", type, typeOptions, setType, "الكل", "flex-1")}
          {filterField("الموظف", employeeId, employeeOptions, setEmployeeId, "الكل", "flex-1")}
        </div>

        <div className="flex flex-col gap-2 self-end">
          <Button variant="outline" size="sm" icon={<RefreshCw aria-hidden="true" className="w-4 h-4" />} onClick={refresh}>Refresh</Button>
          <Button variant="outline" size="sm" icon={<Printer aria-hidden="true" className="w-4 h-4" />} onClick={printReport}>طباعة</Button>
        </div>

        <div className="ms-auto self-end">
          <Button variant="primary" size="sm" icon={<CheckCheck aria-hidden="true" className="w-4 h-4" />}
            onClick={() => setConfirmOpen(true)} disabled={approvedIds.size === 0}
            className="max-w-44 h-auto! py-1.5 leading-snug text-center">
            تحويل جميع الموافقات إلى تم بالفعل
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
              <th scope="col" className={`${thClass} w-40`}><CalendarDays aria-hidden="true" className="inline w-4 h-4 me-1.5" />تاريخ الإدخال</th>
              <th scope="col" className={`${thClass} w-24`}>مدخل الطلب</th>
              <th scope="col" className={`${thClass} w-44`}>الحركة</th>
              <th scope="col" className={`${thClass} w-28`}>تاريخ الحدث</th>
              <th scope="col" className={`${thClass} w-52`}>الموظف</th>
              <th scope="col" className={`${thClass} w-24`}>الشيفت</th>
              <th scope="col" className={`${thClass} w-24`}>الوحدة</th>
              <th scope="col" className={`${thClass} w-24`}>الكمية</th>
              <th scope="col" className={`${thClass} w-24`}>الإجمالي</th>
              <th scope="col" className={`${thClass} w-28`}>الحالة</th>
              <th scope="col" className={`${thClass} min-w-56`}>ملاحظات / تفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Scale aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {movements.length === 0 ? "لا توجد حركات مسجلة." : "لا توجد حركات مطابقة للفلاتر الحالية."}
                </td>
              </tr>
            ) : rows.map((m) => (
              <tr key={m.id} id={`mv-row-${m.id}`} tabIndex={0} title="انقر للتعديل" onClick={() => setForm({ initial: m, key: m.id })}
                onKeyDown={(e) => { if (e.key === "Enter") setForm({ initial: m, key: m.id }); }}
                className={`cursor-pointer border-y border-slate-200/80 dark:border-slate-700/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 ${STATUS_STYLE[m.status].row} ${m.id === savedId ? "ring-2 ring-inset ring-primary-500" : ""}`}>
                <td className={`${tdClass} text-center tabular-nums`}>
                  <bdi className="inline-flex items-center gap-2 whitespace-nowrap">
                    <span dir="ltr" className="font-semibold">{timeOf(m.enteredAt)}</span>
                    <span dir="ltr" className="text-slate-500 dark:text-slate-400">{shortDate(m.enteredAt)}</span>
                  </bdi>
                </td>
                <td className={`${tdClass} text-center tabular-nums`}>{m.enteredBy}</td>
                <td className={`${tdClass} font-medium`}>{m.type}</td>
                <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}><span dir="ltr">{shortDate(m.eventDate)}</span></td>
                <td className={`${tdClass} font-medium`}>{nameOf(m)}</td>
                <td className={`${tdClass} text-center`}>{m.shift}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{money(m.unit)}</td>
                <td className={`${tdClass} text-center tabular-nums`}>{money(m.quantity)}</td>
                <td className={`${tdClass} text-center tabular-nums font-bold`}>{money(m.total)}</td>
                <td className={`${tdClass} text-center`}>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLE[m.status].badge}`}>{m.status}</span>
                </td>
                <td className={`${tdClass} text-slate-600 dark:text-slate-300`}>{m.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي: دليل ألوان الحالات + عدد السجلات */}
      <footer className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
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

      {form && <MovementFormDialog key={form.key} initial={form.initial} employees={employees} onClose={() => setForm(null)} onSaved={onSaved} />}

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

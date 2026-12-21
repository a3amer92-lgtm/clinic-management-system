import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, CircleDot, Clock, FileSpreadsheet, Lock, Pencil, Printer, Save, Search, Trash2, Wallet, X } from "lucide-react";
import { Button, Input, Modal, SearchableSelect, Select, Textarea } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { useAuth } from "../../../auth/AuthContext";
import { advanceRequestPermissions } from "../services/advanceRequestPermissions";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import RowContextMenu from "../components/RowContextMenu";
import { useRowContextMenu } from "../components/useRowContextMenu";
import { fieldClass, printHtml, tdClass, thClass } from "../components/ledgerStyles";
import { listEmployees } from "../services/employeeDirectory";
import {
  ADVANCE_STATUS_LABEL, EMPTY_ADVANCE_FILTERS, MAX_INSTALLMENTS, MONTH_NAMES, advanceStatus, buildInstallments, deleteAdvance, filterAdvances,
  installmentState, listAdvances, newAdvanceId, nextSeq, nowIso, paidOfInstallment, parseMoney, registerPayment, remainingOfAdvance,
  remainingOfInstallment, saveAdvance, totalPaid, validateAdvanceInput, type Advance, type AdvanceErrors, type AdvanceFilters, type AdvanceInput,
  type AdvanceStatus,
} from "../services/advancesStore";
import {
  INSTALLMENT_STATE_LABEL, advanceListPrintHtml, advancePrintHtml, downloadAdvancesXlsx, fmtDate, fmtMoney, fmtPayWhen,
} from "../services/advancesView";

/** نفس أنماط جدول «الخصومات والإضافات» (رأس أزرق داكن، نص أبيض، حدود وخط موحّدان). */
const TH = `${thClass} sticky top-0 z-10 px-1! text-[12.5px]! whitespace-normal! leading-tight`;
const TD = `${tdClass} px-1! text-[12.5px] text-center tabular-nums`;
const TABLE_BOX = "overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";

const MAIN_COLS = [
  ["seq", "مسلسل", 5], ["by", "بواسطة", 10], ["date", "بتاريخ", 9], ["emp", "الموظف", 11], ["amount", "مبلغ السلفة", 8], ["paid", "المبلغ المسدد", 8],
  ["rem", "المتبقي", 9], ["when", "تاريخ / وقت الصرف", 11], ["bank", "على بنك", 10], ["status", "حالة السلفة / الصرف", 10], ["notes", "ملاحظات", 9],
] as const;
const INST_COLS = [["m", "الشهر", 21], ["y", "السنة", 14], ["due", "القسط المطلوب", 22], ["paid", "المدفوع", 19], ["done", "تم", 24]] as const;

const STATUS_STYLE: Record<AdvanceStatus, { cls: string; Icon: typeof Clock }> = {
  pending: { cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800", Icon: Clock },
  disbursed: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800", Icon: CheckCircle2 },
  due: { cls: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800", Icon: Clock },
  closed: { cls: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600", Icon: Lock },
};
const INST_STYLE = {
  paid: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800", Icon: CheckCircle2 },
  partial: { cls: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800", Icon: CircleDot },
  unpaid: { cls: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600", Icon: Clock },
} as const;

function Pill({ cls, Icon, children }: { cls: string; Icon: typeof Clock; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${cls}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden />{children}
    </span>
  );
}

const defaultFilters = (): AdvanceFilters => {
  const y = new Date().getFullYear();
  return { ...EMPTY_ADVANCE_FILTERS, from: `${y}-01-01`, to: `${y}-12-31` };
};

const MONTH_OPTIONS = MONTH_NAMES.map((n, i) => ({ value: String(i + 1), label: n }));

export default function AdvancesPage() {
  const { user } = useAuth();
  const userName = user?.name ?? "";
  /** سجل السلف المعتمدة وإجراءاته (تعديل/سداد/حذف) لموظف HR فقط، ويُفحص هنا أيضاً وليس بإخفاء الأزرار فقط. */
  const canManage = advanceRequestPermissions(user?.role ?? "").manageLedger;
  const [advances, setAdvances] = useState<Advance[]>(listAdvances);
  const [filters, setFilters] = useState<AdvanceFilters>(defaultFilters);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selInstId, setSelInstId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<{ id: string | null; values: AdvanceInput; errors: AdvanceErrors } | null>(null);
  const [pay, setPay] = useState<{ advanceId: string; installmentId: string; amount: string; error: string } | null>(null);
  const [employees, setEmployees] = useState(listEmployees);
  const searchRef = useRef<HTMLInputElement>(null);
  const { menu, rowProps, closeMenu } = useRowContextMenu<Advance>();
  const now = new Date();

  const filtered = filterAdvances(advances, filters, now);
  const selected = filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;
  const selInst = selected?.installments.find((i) => i.id === selInstId) ?? null;

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const setFilter = <K extends keyof AdvanceFilters>(k: K, v: AdvanceFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const reload = useCallback(() => setAdvances(listAdvances()), []);

  /* ---------- إضافة / تعديل ---------- */
  const openEdit = useCallback((a: Advance) => {
    if (!canManage) return;
    setEmployees(listEmployees());
    const first = a.installments[0];
    setForm({
      id: a.id, errors: {},
      values: {
        employeeId: a.employeeId, amount: String(a.amount), advanceDate: a.advanceDate, payDate: a.payDate, payTime: a.payTime, bank: a.bank, notes: a.notes,
        installmentsCount: String(a.installments.length), startMonth: String(first?.month ?? 1), startYear: String(first?.year ?? new Date().getFullYear()),
      },
    });
  }, [canManage]);

  const locked = !!form?.id && (advances.find((a) => a.id === form.id)?.payments.length ?? 0) > 0;

  function submitForm() {
    if (!form || !canManage || !form.id) return; // لا إنشاء مباشر للسلف: الإنشاء يتم عبر «طلبات السلف» ثم الصرف.
    const v = form.values;
    const errors = validateAdvanceInput(v);
    const emp = employees.find((e) => e.id === v.employeeId);
    if (!errors.employeeId && !emp && !(form.id && advances.find((a) => a.id === form.id)?.employeeId === v.employeeId)) errors.employeeId = "الموظف غير موجود في بيانات الموظفين.";
    if (Object.keys(errors).length) return setForm({ ...form, errors });
    const old = form.id ? advances.find((a) => a.id === form.id) : undefined;
    const amount = parseMoney(v.amount) as number;
    const base = {
      employeeId: v.employeeId, employeeName: emp?.name ?? old?.employeeName ?? "", employeeCode: emp?.zkCode ?? old?.employeeCode ?? "",
      amount, advanceDate: v.advanceDate, payDate: v.payDate, payTime: v.payTime, bank: v.bank.trim(), notes: v.notes.trim(),
    };
    const next: Advance = old && locked
      ? { ...old, ...base, employeeId: old.employeeId, employeeName: old.employeeName, employeeCode: old.employeeCode, amount: old.amount }
      : {
        id: old?.id ?? newAdvanceId(), seq: old?.seq ?? nextSeq(), createdBy: old?.createdBy ?? userName, createdAt: old?.createdAt ?? nowIso(),
        payments: [], ...base,
        installments: buildInstallments(amount, Number(v.installmentsCount), Number(v.startYear), Number(v.startMonth), () => `${newAdvanceId()}-i`),
      };
    if (!saveAdvance(next)) return setNotice({ ok: false, text: "تعذّر الحفظ (مساحة التخزين غير متاحة)." });
    reload();
    setSelectedId(next.id); setSelInstId(null);
    // يبقى السجل ظاهراً: يُوسَّع نطاق التاريخ إن كان تاريخ السلفة خارجه.
    setFilters((f) => ({ ...f, from: f.from && next.advanceDate < f.from ? next.advanceDate : f.from, to: f.to && next.advanceDate > f.to ? next.advanceDate : f.to }));
    setForm(null);
    setNotice({ ok: true, text: form.id ? `تم تعديل السلفة رقم ${next.seq}.` : `تمت إضافة السلفة رقم ${next.seq}.` });
  }

  /* ---------- حذف ---------- */
  const doDelete = useCallback((a: Advance | null) => {
    if (!a || !canManage) return;
    if (a.payments.length > 0) return setNotice({ ok: false, text: "لا يمكن حذف سلفة لها عمليات سداد مسجلة." });
    if (!window.confirm(`حذف السلفة رقم ${a.seq} للموظف «${a.employeeName}»؟`)) return;
    const r = deleteAdvance(a.id, userName);
    if (!r.ok) return setNotice({ ok: false, text: r.error });
    reload(); setSelectedId(null);
    setNotice({ ok: true, text: `تم حذف السلفة رقم ${a.seq}.` });
  }, [reload, userName, canManage]);

  /* ---------- سداد ---------- */
  const openPay = useCallback((a: Advance, instId?: string) => {
    const inst = (instId ? a.installments.find((i) => i.id === instId) : undefined) ?? a.installments.find((i) => remainingOfInstallment(a, i) > 0);
    if (!inst || remainingOfInstallment(a, inst) <= 0) return setNotice({ ok: false, text: "كل أقساط هذه السلفة مسددة." });
    setPay({ advanceId: a.id, installmentId: inst.id, amount: remainingOfInstallment(a, inst).toFixed(2), error: "" });
  }, []);
  function submitPay() {
    if (!pay || !canManage) return;
    const r = registerPayment(pay.advanceId, pay.installmentId, pay.amount, userName);
    if (!r.ok) return setPay({ ...pay, error: r.error });
    reload(); setSelectedId(pay.advanceId); setSelInstId(pay.installmentId); setPay(null);
    setNotice({ ok: true, text: "تم تسجيل السداد." });
  }
  const payAdvance = pay ? advances.find((a) => a.id === pay.advanceId) ?? null : null;

  /* ---------- طباعة وتصدير ---------- */
  const printSelected = useCallback((a: Advance | null) => {
    if (!a) return setNotice({ ok: false, text: "حدّد سلفة أولاً." });
    printHtml(advancePrintHtml(a, new Date()));
  }, []);
  const printList = useCallback((list: Advance[]) => {
    if (!list.length) return setNotice({ ok: false, text: "لا توجد سلف للطباعة." });
    printHtml(advanceListPrintHtml(list, new Date()));
  }, []);
  const exportList = useCallback(async (list: Advance[]) => {
    if (!list.length) return setNotice({ ok: false, text: "لا توجد سلف للتصدير." });
    try { await downloadAdvancesXlsx(list, new Date()); } catch { setNotice({ ok: false, text: "تعذّر إنشاء ملف Excel." }); }
  }, []);

  /* ---------- أزرار الهيدر الرئيسي ---------- */
  const h = useRef({ doDelete, printSelected, printList, exportList, selected, filtered });
  h.current = { doDelete, printSelected, printList, exportList, selected, filtered };
  const focusSearch = useCallback(() => { searchRef.current?.focus(); searchRef.current?.select(); }, []);
  useToolbarActions([
    { id: "search", label: "بحث", icon: Search, shortcut: "Alt+F", onClick: focusSearch },
    {
      id: "print", label: "طباعة", icon: Printer, onClick: () => h.current.printSelected(h.current.selected),
      menu: [
        { id: "print-one", label: "طباعة بيانات السلفة المحددة", icon: Printer, onClick: () => h.current.printSelected(h.current.selected) },
        { id: "print-list", label: "طباعة قائمة السلف", icon: Printer, onClick: () => h.current.printList(h.current.filtered) },
        { id: "export", label: "تصدير بيانات السلف (Excel)", icon: FileSpreadsheet, onClick: () => { void h.current.exportList(h.current.filtered); } },
      ],
    },
    { id: "save", label: "حفظ", icon: Save, onClick: () => {}, disabled: true },
    { id: "delete", label: "حذف", icon: Trash2, onClick: () => h.current.doDelete(h.current.selected), disabled: !selected || !canManage },
  ], [selected?.id, focusSearch, canManage]);
  useHeaderShortcuts({ search: focusSearch }, !form && !pay);

  const rowsMissing = advances.length === 0
    ? "لا توجد سلف مسجلة. تُنشأ السلفة عند صرف طلب سلفة معتمد من تبويب «طلبات السلف»."
    : "لا توجد سلف مطابقة للفلاتر.";

  return (
    <div className="flex min-h-[calc(100vh-9.5rem)] flex-col gap-2">
      {/* شريط الفلاتر بنفس شكل شاشة الخصومات والإضافات: سطر واحد مضغوط. من اليمين: كود/اسم، الحالة، من تاريخ، إلى تاريخ */}
      <section aria-label="فلاتر السلف"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900 xl:flex-nowrap [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0">
        <div className="min-w-40 flex-[1.4_1_12rem]">
          <Input ref={searchRef} aria-label="كود الموظف / الاسم" title="كود الموظف / الاسم" type="search" placeholder="ابحث عن موظف..." autoComplete="off"
            value={filters.query} onChange={(e) => setFilter("query", e.target.value)} icon={<Search aria-hidden="true" className="h-3.5 w-3.5" />} />
        </div>
        <SearchableSelect className="min-w-28 flex-1 [&>label]:sr-only" label="حالة السلفة" allLabel="جميع الحالات" value={filters.status}
          options={(Object.keys(ADVANCE_STATUS_LABEL) as AdvanceStatus[]).map((st) => ({ value: st, label: ADVANCE_STATUS_LABEL[st] }))}
          onChange={(v) => setFilter("status", v as AdvanceFilters["status"])} />
        {([["من تاريخ", "من", "from"], ["إلى تاريخ", "إلى", "to"]] as const).map(([label, short, key]) => (
          <div key={key} className="flex shrink-0 items-center">
            <span className="me-1 text-[11px] text-slate-500 dark:text-slate-400">{short}</span>
            <input type="date" dir="ltr" className={`${fieldClass} h-7! w-32 px-1! text-[11.5px]!`} value={filters[key]} aria-label={label} title={label}
              onChange={(e) => setFilter(key, e.target.value)} />
          </div>
        ))}
        <Button variant="outline" size="sm" className="w-7 px-0!" aria-label="إعادة ضبط الفلاتر" title="إعادة ضبط الفلاتر" onClick={() => setFilters(defaultFilters())}>
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </Button>
      </section>

      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`rounded-xl border px-3 py-2 text-sm ${notice.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>{notice.text}</div>
      )}

      {/* الجدولان بجوار بعضهما: السلف (يمين، الأكبر) وأقساط السلفة (يسار، الأصغر) */}
      <div className="flex flex-1 flex-col items-stretch gap-2 lg:flex-row">
        <section aria-label="السلف المسجلة" className={`${TABLE_BOX} min-w-0 flex-1`}>
          <table className="w-full min-w-[900px] table-fixed border-collapse">
            <colgroup>{MAIN_COLS.map(([id, , w]) => <col key={id} style={{ width: `${w}%` }} />)}</colgroup>
            <thead><tr>{MAIN_COLS.map(([id, label]) => <th key={id} scope="col" className={TH}>{label}</th>)}</tr></thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={MAIN_COLS.length} className={`${TD} py-16 text-sm text-slate-500 dark:text-slate-400`}>{rowsMissing}</td></tr>
              ) : filtered.map((a) => {
                const st = advanceStatus(a, now);
                const active = a.id === selected?.id;
                return (
                  <tr key={a.id} aria-selected={active} {...rowProps(a)} tabIndex={0}
                    onClick={() => { setSelectedId(a.id); setSelInstId(null); }} onDoubleClick={() => openEdit(a)}
                    onKeyDown={(e) => { if (e.key === "Enter") openEdit(a); else if (e.key === " ") { e.preventDefault(); setSelectedId(a.id); setSelInstId(null); } }}
                    className={`cursor-pointer border-y border-slate-200/80 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 ${active ? "bg-sky-50 dark:bg-sky-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                    <td className={TD}>{a.seq}</td>
                    <td className={`${TD} truncate`} title={a.createdBy}>{a.createdBy || "—"}</td>
                    <td className={TD}>{fmtDate(a.advanceDate)}</td>
                    <td className={`${TD} whitespace-normal break-words font-medium`} title={`${a.employeeName} (${a.employeeCode})`}>{a.employeeName || "—"}</td>
                    <td className={TD}>{fmtMoney(a.amount)}</td>
                    <td className={TD}>{fmtMoney(totalPaid(a))}</td>
                    <td className={TD}>{fmtMoney(remainingOfAdvance(a))}</td>
                    <td className={TD}>{fmtPayWhen(a)}</td>
                    <td className={`${TD} truncate`} title={a.bank}>{a.bank || "—"}</td>
                    <td className={TD}><Pill cls={STATUS_STYLE[st].cls} Icon={STATUS_STYLE[st].Icon}>{ADVANCE_STATUS_LABEL[st]}</Pill></td>
                    <td className={`${TD} truncate`} title={a.notes}>{a.notes || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section aria-label="أقساط السلفة" className={`${TABLE_BOX} min-w-0 lg:w-[29%] lg:max-w-[26rem] lg:shrink-0`}>
          <table className="w-full table-fixed border-collapse">
            <colgroup>{INST_COLS.map(([id, , w]) => <col key={id} style={{ width: `${w}%` }} />)}</colgroup>
            <thead><tr>{INST_COLS.map(([id, label]) => <th key={id} scope="col" className={TH}>{label}</th>)}</tr></thead>
            <tbody>
              {!selected ? (
                <tr><td colSpan={INST_COLS.length} className={`${TD} py-16 text-sm text-slate-500 dark:text-slate-400`}>حدّد سلفة لعرض أقساطها.</td></tr>
              ) : selected.installments.map((i) => {
                const state = installmentState(selected, i);
                const paid = paidOfInstallment(selected, i.id);
                const active = i.id === selInst?.id;
                return (
                  <tr key={i.id} onClick={() => setSelInstId(i.id)} onDoubleClick={() => openPay(selected, i.id)}
                    title="نقرتان لتسجيل سداد القسط"
                    className={`cursor-pointer border-y border-slate-200/80 dark:border-slate-700/70 ${active ? "bg-sky-50 dark:bg-sky-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                    <td className={TD}>{MONTH_NAMES[i.month - 1] ?? i.month}</td>
                    <td className={TD}>{i.year}</td>
                    <td className={TD}>{fmtMoney(i.due)}</td>
                    <td className={TD}>{paid > 0 ? fmtMoney(paid) : "-"}</td>
                    <td className={TD}><Pill cls={INST_STYLE[state].cls} Icon={INST_STYLE[state].Icon}>{INSTALLMENT_STATE_LABEL[state]}</Pill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      {menu && (
        <RowContextMenu x={menu.x} y={menu.y} label={`إجراءات السلفة ${menu.item.seq}`} onClose={closeMenu} items={[
          { key: "edit", label: "تعديل السلفة", icon: <Pencil className="size-4" aria-hidden />, onSelect: () => openEdit(menu.item), disabled: !canManage },
          { key: "pay", label: "تسجيل سداد قسط", icon: <Wallet className="size-4" aria-hidden />, onSelect: () => openPay(menu.item), disabled: !canManage || remainingOfAdvance(menu.item) <= 0, hint: remainingOfAdvance(menu.item) <= 0 ? "السلفة مسددة بالكامل" : undefined },
          { key: "print", label: "طباعة بيانات السلفة", icon: <Printer className="size-4" aria-hidden />, onSelect: () => printSelected(menu.item) },
          { key: "delete", label: "حذف السلفة", icon: <Trash2 className="size-4" aria-hidden />, danger: true, separatorBefore: true, onSelect: () => doDelete(menu.item), disabled: !canManage || menu.item.payments.length > 0, hint: menu.item.payments.length > 0 ? "لها عمليات سداد" : undefined },
        ]} />
      )}

      {/* نافذة إضافة / تعديل سلفة */}
      <Modal open={!!form} onClose={() => setForm(null)} size="xl" title="تعديل سلفة" icon={<Wallet className="size-5" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button><Button onClick={submitForm}>حفظ</Button></>}>
        {form && (() => {
          const v = form.values, er = form.errors;
          const set = (p: Partial<AdvanceInput>) => setForm({ ...form, values: { ...v, ...p }, errors: { ...er, ...Object.fromEntries(Object.keys(p).map((k) => [k, undefined])) } });
          const amt = parseMoney(v.amount), cnt = Number(v.installmentsCount);
          const preview = amt && amt > 0 && Number.isInteger(cnt) && cnt >= 1 && cnt <= MAX_INSTALLMENTS
            ? buildInstallments(amt, cnt, Number(v.startYear) || 2000, Number(v.startMonth) || 1, () => "x") : null;
          const empOptions = employees.map((e) => ({ value: e.id, label: `${e.name} — ${e.zkCode}` }));
          return (
            <div className="grid gap-(--ui-component-gap) sm:grid-cols-2">
              <div className="sm:col-span-2">
                {locked ? (
                  <Input label="الموظف" aria-label="الموظف" value={advances.find((a) => a.id === form.id)?.employeeName ?? ""} disabled />
                ) : (
                  <>
                    <SearchableSelect label="الموظف" allLabel="اختر الموظف" value={v.employeeId} options={empOptions} onChange={(x) => set({ employeeId: x })} />
                    {er.employeeId && <p role="alert" className="mt-1 text-xs text-rose-600">{er.employeeId}</p>}
                    {employees.length === 0 && <p className="mt-1 text-xs text-slate-500">لا يوجد موظفون مسجلون في النظام.</p>}
                  </>
                )}
              </div>
              <Input label="مبلغ السلفة" aria-label="مبلغ السلفة" inputMode="decimal" value={v.amount} disabled={locked} error={er.amount} onChange={(e) => set({ amount: e.target.value })} />
              <Input label="تاريخ السلفة" aria-label="تاريخ السلفة" type="date" value={v.advanceDate} error={er.advanceDate} onChange={(e) => set({ advanceDate: e.target.value })} />
              <Input label="تاريخ الصرف" aria-label="تاريخ الصرف" type="date" value={v.payDate} error={er.payDate} onChange={(e) => set({ payDate: e.target.value })} />
              <Input label="وقت الصرف" aria-label="وقت الصرف" type="time" value={v.payTime} error={er.payTime} onChange={(e) => set({ payTime: e.target.value })} />
              <Input label="البنك / جهة الصرف" aria-label="البنك / جهة الصرف" value={v.bank} onChange={(e) => set({ bank: e.target.value })} />
              <Input label="عدد الأقساط" aria-label="عدد الأقساط" type="number" min={1} max={MAX_INSTALLMENTS} value={v.installmentsCount} disabled={locked} error={er.installmentsCount} onChange={(e) => set({ installmentsCount: e.target.value })} />
              <Select label="شهر القسط الأول" aria-label="شهر القسط الأول" options={MONTH_OPTIONS} value={v.startMonth} disabled={locked} error={er.startMonth} onChange={(e) => set({ startMonth: e.target.value })} />
              <Input label="سنة القسط الأول" aria-label="سنة القسط الأول" type="number" value={v.startYear} disabled={locked} error={er.startYear} onChange={(e) => set({ startYear: e.target.value })} />
              <div className="sm:col-span-2"><Textarea label="ملاحظات" aria-label="ملاحظات" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
              <p className="text-xs text-slate-500 sm:col-span-2" aria-live="polite">
                {locked ? "السلفة لها عمليات سداد: يمكن تعديل التواريخ والبنك والملاحظات فقط."
                  : preview ? `سيتم تجهيز ${preview.length} قسط/أقساط: القسط ${fmtMoney(preview[0].due)}${preview.length > 1 && preview[preview.length - 1].due !== preview[0].due ? ` (والأخير ${fmtMoney(preview[preview.length - 1].due)})` : ""} بدءاً من ${MONTH_NAMES[preview[0].month - 1]} ${preview[0].year}.`
                    : "أدخل المبلغ وعدد الأقساط لتجهيز الأقساط."}
              </p>
            </div>
          );
        })()}
      </Modal>

      {/* نافذة تسجيل سداد قسط */}
      <Modal open={!!pay && !!payAdvance} onClose={() => setPay(null)} size="md" title="تسجيل سداد قسط" icon={<CalendarDays className="size-5" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setPay(null)}>إلغاء</Button><Button onClick={submitPay}>تسجيل السداد</Button></>}>
        {pay && payAdvance && (
          <div className="flex flex-col gap-(--ui-component-gap)">
            <p className="text-sm text-slate-600 dark:text-slate-300">السلفة رقم {payAdvance.seq} — {payAdvance.employeeName} — المتبقي من السلفة: {fmtMoney(remainingOfAdvance(payAdvance))}</p>
            <Select label="القسط" aria-label="القسط" value={pay.installmentId}
              options={payAdvance.installments.filter((i) => remainingOfInstallment(payAdvance, i) > 0).map((i) => ({ value: i.id, label: `${MONTH_NAMES[i.month - 1]} ${i.year} — المتبقي ${fmtMoney(remainingOfInstallment(payAdvance, i))}` }))}
              onChange={(e) => { const inst = payAdvance.installments.find((i) => i.id === e.target.value); setPay({ ...pay, installmentId: e.target.value, amount: inst ? remainingOfInstallment(payAdvance, inst).toFixed(2) : "", error: "" }); }} />
            <Input label="مبلغ السداد" aria-label="مبلغ السداد" inputMode="decimal" value={pay.amount} error={pay.error || undefined} onChange={(e) => setPay({ ...pay, amount: e.target.value, error: "" })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

import { useCallback, useMemo, useRef, useState } from "react";
import { FolderCheck, Plus, Printer, Trash2 } from "lucide-react";
import { Button, Input, Modal } from "../../../shared/ui";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { checkClass, esc, printHtml, tdClass, thClass } from "../components/ledgerStyles";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import {
  MAX_CODE_LENGTH, MAX_NAME_LENGTH, addHiringDocument, deleteHiringDocuments, listHiringDocuments, setHiringDocumentActive,
  type HiringDocument,
} from "../services/hiringDocumentsStore";

/** تقرير طباعة مسوغات التعيين المختارة (A4، عربي RTL). لا يحتوي على أي عناصر من واجهة النظام. */
function hiringDocumentsPrintHtml(docs: HiringDocument[], now = new Date()): string {
  const date = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;
  const rows = docs.map((d) => `<tr><td class="c">${esc(d.code)}</td><td>${esc(d.name)}</td></tr>`).join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>مسوغات التعيين</title><style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "IBM Plex Sans Arabic", "IBM Plex Sans", Tahoma, "Segoe UI", Arial, sans-serif; color: #1e293b; font-size: 13px; line-height: 1.7; margin: 0; direction: rtl; }
    header { border-bottom: 2px solid #2554C7; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: baseline; }
    h1 { font-size: 19px; margin: 0; } .sub { color: #64748b; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: right; }
    th { background: #eff6ff; font-weight: 700; text-align: center; }
    td.c, th.c { width: 90px; text-align: center; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
    footer { margin-top: 12px; color: #64748b; font-size: 11px; text-align: center; }
  </style></head><body>
    <header><h1>مسوغات التعيين</h1><span class="sub">تاريخ الطباعة: ${date}</span></header>
    <table><thead><tr><th class="c">الكود</th><th>المستند / مسوغ التعيين</th></tr></thead><tbody>${rows}</tbody></table>
    <footer>عدد المسوغات: ${docs.length}</footer>
  </body></html>`;
}

/**
 * الإعدادات ← سياسة عقود العاملين ← مسوغات التعيين.
 * الإضافة والمسح والطباعة من أزرار الهيدر الرئيسي فقط. ثلاثة تحديدات مستقلة تماماً:
 * التفعيل (مربع «فعال»)، وتحديد الصفوف للمسح (بالنقر على الصف)، واختيار البنود للطباعة (مربع «طباعة» في كل سطر).
 */
export default function HiringDocumentsPage() {
  const [docs, setDocs] = useState<HiringDocument[]>(listHiringDocuments);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [printIds, setPrintIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [form, setForm] = useState({ code: "", name: "" });
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});
  const anchor = useRef<string | null>(null);
  const reload = useCallback(() => {
    const fresh = listHiringDocuments();
    setDocs(fresh);
    const ids = new Set(fresh.map((d) => d.id));
    setDeleteIds((s) => s.filter((x) => ids.has(x)));
    setPrintIds((s) => s.filter((x) => ids.has(x)));
  }, []);

  /* ---------- إضافة ---------- */
  const openAdd = useCallback(() => { setForm({ code: "", name: "" }); setErrors({}); setNotice(null); setAddOpen(true); }, []);
  function submitAdd() {
    const res = addHiringDocument(form);
    if (!res.ok) { setErrors(res.errors); if (res.message) setNotice({ ok: false, text: res.message }); return; }
    setAddOpen(false);
    reload();
    setNotice({ ok: true, text: `تمت إضافة المسوغ: ${res.doc.name}` });
  }

  /* ---------- مسح ---------- */
  const selectedDocs = useMemo(() => docs.filter((d) => deleteIds.includes(d.id)), [docs, deleteIds]);
  const askDelete = useCallback(() => {
    if (selectedDocs.length === 0) { setNotice({ ok: false, text: "حدّد مسوغاً واحداً على الأقل من الجدول قبل المسح." }); return; }
    setNotice(null);
    setConfirmOpen(true);
  }, [selectedDocs.length]);
  function doDelete() {
    setConfirmOpen(false);
    const res = deleteHiringDocuments(deleteIds);
    if (!res.ok) { setNotice({ ok: false, text: res.message ?? "تعذّر الحذف." }); return; }
    reload();
    const parts: string[] = [];
    if (res.deleted.length) parts.push(`تم حذف ${res.deleted.length} مسوغ.`);
    if (res.blocked.length) parts.push(`لم يُحذف (مستخدم في ملفات موظفين): ${res.blocked.map((b) => `${b.doc.name} (${b.employees})`).join("، ")}.`);
    setNotice({ ok: res.blocked.length === 0, text: parts.join(" ") });
  }

  /* ---------- طباعة ---------- */
  const printSelected = useCallback(() => {
    const chosen = docs.filter((d) => printIds.includes(d.id));
    if (chosen.length === 0) { setNotice({ ok: false, text: "علّم المسوغات المراد طباعتها من عمود «طباعة» أولاً." }); return; }
    setNotice(null);
    printHtml(hiringDocumentsPrintHtml(chosen));
  }, [docs, printIds]);

  /* ---------- أزرار الهيدر الرئيسي (الموجودة بالفعل) ---------- */
  const h = useRef({ openAdd, askDelete, printSelected });
  h.current = { openAdd, askDelete, printSelected };
  const onAdd = useCallback(() => h.current.openAdd(), []);
  useToolbarActions([
    { id: "add", label: "إضافة", icon: Plus, onClick: onAdd, shortcut: "Alt+N" },
    { id: "print", label: "طباعة", icon: Printer, onClick: () => h.current.printSelected() },
    { id: "delete", label: "حذف", icon: Trash2, onClick: () => h.current.askDelete(), disabled: deleteIds.length === 0 },
  ], [onAdd, deleteIds.length]);
  useHeaderShortcuts({ add: onAdd }, !addOpen && !confirmOpen);

  /* ---------- تحديد الصفوف للمسح: نقر = تبديل، Shift = نطاق ---------- */
  function clickRow(id: string, shift: boolean) {
    setNotice(null);
    if (shift && anchor.current) {
      const a = docs.findIndex((d) => d.id === anchor.current), b = docs.findIndex((d) => d.id === id);
      if (a >= 0 && b >= 0) {
        const range = docs.slice(Math.min(a, b), Math.max(a, b) + 1).map((d) => d.id);
        setDeleteIds((s) => [...new Set([...s, ...range])]);
        return;
      }
    }
    anchor.current = id;
    setDeleteIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }
  function toggleActive(d: HiringDocument, active: boolean) {
    if (!setHiringDocumentActive(d.id, active)) { setNotice({ ok: false, text: "تعذّر حفظ حالة التفعيل (مساحة التخزين غير متاحة)." }); return; }
    reload();
  }

  const lblCls = "mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300";

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <div role={notice.ok ? "status" : "alert"} className={`w-full rounded-xl border px-3 py-2 text-sm ${notice.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"}`}>
          {notice.text}
        </div>
      )}

      <section aria-label="مسوغات التعيين" className="w-full overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[560px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${thClass} w-24`}>فعال</th>
              <th scope="col" className={`${thClass} w-28`}>كود</th>
              <th scope="col" className={thClass}>المستند / مسوغ التعيين</th>
              <th scope="col" className={`${thClass} w-24`}>طباعة</th>
            </tr>
          </thead>
          <tbody>
            {docs.length === 0 && (
              <tr><td colSpan={4} className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                <FolderCheck aria-hidden="true" className="mx-auto mb-2 size-8 text-slate-300 dark:text-slate-600" />
                لا توجد مسوغات. استخدم زر «إضافة» في الهيدر.
              </td></tr>
            )}
            {docs.map((d, i) => {
              const sel = deleteIds.includes(d.id);
              return (
                <tr key={d.id} data-selected={sel || undefined} tabIndex={0} aria-label={`${d.code} ${d.name}`}
                  onClick={(e) => clickRow(d.id, e.shiftKey)}
                  onKeyDown={(e) => { if (e.key === " " && e.target === e.currentTarget) { e.preventDefault(); clickRow(d.id, e.shiftKey); } }}
                  className={`cursor-pointer border-y border-slate-200/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 dark:border-slate-700/70 ${sel
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : i % 2 ? "bg-slate-50/70 hover:bg-slate-100/70 dark:bg-slate-900 dark:hover:bg-slate-800/60" : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                  <td className={`${tdClass} text-center ${sel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className={checkClass} checked={d.active} aria-label={`فعال — ${d.name}`} onChange={(e) => toggleActive(d, e.target.checked)} />
                  </td>
                  <td className={`${tdClass} text-center font-semibold tabular-nums`}>{d.code}</td>
                  <td className={`${tdClass} text-slate-800 dark:text-slate-100 ${d.active ? "" : "text-slate-500 dark:text-slate-400"}`}>{d.name}</td>
                  <td className={`${tdClass} text-center`} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className={checkClass} checked={printIds.includes(d.id)} aria-label={`طباعة — ${d.name}`}
                      onChange={(e) => setPrintIds((cur) => (e.target.checked ? [...new Set([...cur, d.id])] : cur.filter((x) => x !== d.id)))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} size="md" title="إضافة مسوغ تعيين" icon={<FolderCheck className="size-5" aria-hidden />}
        footer={<><Button variant="outline" onClick={() => setAddOpen(false)}>إلغاء</Button><Button onClick={submitAdd}>حفظ</Button></>}>
        <form onSubmit={(e) => { e.preventDefault(); submitAdd(); }} className="grid gap-(--ui-component-gap)">
          <Input label="كود المسوغ" required autoFocus dir="ltr" inputMode="numeric" maxLength={MAX_CODE_LENGTH} className="text-center tabular-nums" value={form.code}
            error={errors.code} onChange={(e) => { setForm({ ...form, code: e.target.value }); setErrors({ ...errors, code: undefined }); }} />
          <Input label="اسم المستند" required maxLength={MAX_NAME_LENGTH} value={form.name}
            error={errors.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors({ ...errors, name: undefined }); }} />
          <button type="submit" className="sr-only" tabIndex={-1}>حفظ</button>
        </form>
      </Modal>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="تأكيد الحذف" size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirmOpen(false)}>رجوع</Button><Button variant="danger" onClick={doDelete}>حذف</Button></>}>
        <p className={`${lblCls} !text-sm !font-normal text-slate-700 dark:text-slate-200`}>
          {selectedDocs.length === 1
            ? <>هل تريد حذف المسوغ <b>«{selectedDocs[0].name}»</b> نهائياً؟</>
            : <>هل تريد حذف <b>{selectedDocs.length}</b> مسوغات نهائياً؟</>}
          {" "}لا يمكن التراجع عن هذا الإجراء. المسوغات المستخدمة في ملفات الموظفين لن تُحذف.
        </p>
      </Modal>
    </div>
  );
}

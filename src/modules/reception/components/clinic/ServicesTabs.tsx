import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { Plus, Printer, Receipt, Trash2, X } from "lucide-react";
import { MOCK_TIMELINE } from "../../data/clinicReceptionMock";
import { formatMoney, priceFor, type CatalogService } from "../../../../shared/data/servicesCatalog";
import type { LineCalc } from "../../billing";
import { formatEntryDateTime } from "../../registration";
import type { VisitPayment, VisitServiceLine } from "../../types";

type TabId = "services" | "payments" | "samples" | "movement";

const fmt = formatMoney;

/** خانة رقمية قابلة للتعديل: تُحفظ عند الخروج منها أو Enter، وتعود للقيمة السابقة لو الإدخال غير صالح. */
function NumInput({ value, label, onCommit, min = 0, integer = false }: { value: number; label: string; onCommit: (n: number) => void; min?: number; integer?: boolean }) {
  return (
    <input
      key={value} className="svc-input" dir="ltr" inputMode={integer ? "numeric" : "decimal"} aria-label={label} defaultValue={String(value)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      onBlur={(e) => {
        const n = Number(e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
        if (!Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) { e.target.value = String(value); return; }
        if (n !== value) onCommit(n); else e.target.value = String(value);
      }}
    />
  );
}

export interface ServicesTabsProps {
  lines: VisitServiceLine[];
  calcs: LineCalc[];
  paidPerLine: number[];
  payments: VisitPayment[];
  /** الخدمات الفعالة من دليل الخدمات (الإعدادات). */
  catalog: CatalogService[];
  priceCategoryId?: string;
  onAddService: (s: CatalogService) => void;
  onChangeLine: (id: string, patch: Partial<Pick<VisitServiceLine, "qty" | "discount" | "price">>) => void;
  onRemoveLines: (ids: string[]) => void;
}

/** Renders "-" / empty values as a muted dash. */
function Cell({ children }: { children: string }) {
  return children === "-" || children === "" ? <span className="none">-</span> : <>{children}</>;
}

/** "الخدمات المقدمة" — real tabs, only the active panel is visible. */
export default function ServicesTabs({ lines, calcs, paidPerLine, payments, catalog, priceCategoryId, onAddService, onChangeLine, onRemoveLines }: ServicesTabsProps) {
  const [active, setActive] = useState<TabId>("services");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");

  // تنظيف التحديد من سطور لم تعد موجودة
  useEffect(() => {
    setChecked((prev) => {
      const ids = new Set(lines.map((l) => l.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [lines]);

  const allChecked = lines.length > 0 && checked.size === lines.length;
  const paymentsSum = payments.reduce((a, p) => a + p.amount, 0);

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: "services", label: "خدمات مقدمة", count: lines.length },
    { id: "payments", label: "سدادات المريض", count: payments.length },
    { id: "samples", label: "عينات وأسئلة" },
    { id: "movement", label: "الحركة" },
  ];

  function toggleAll(on: boolean) {
    setChecked(on ? new Set(lines.map((l) => l.id)) : new Set());
  }

  function toggleRow(id: string, on: boolean) {
    const next = new Set(checked);
    if (on) next.add(id); else next.delete(id);
    setChecked(next);
  }

  function removeChecked() {
    if (checked.size === 0) return;
    if (!window.confirm(`حذف ${checked.size} من الخدمات المحددة من هذه الزيارة؟`)) return;
    onRemoveLines([...checked]);
    setChecked(new Set());
  }

  const pickable = catalog.filter((s) => {
    const q = pickerQuery.trim().toLowerCase();
    return !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
  });

  // RTL: the left arrow moves to the next tab, the right arrow to the previous.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === active);
    let j = -1;
    if (e.key === "ArrowLeft") j = (i + 1) % tabs.length;
    else if (e.key === "ArrowRight") j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = tabs.length - 1;
    if (j < 0) return;
    e.preventDefault();
    setActive(tabs[j].id);
    document.getElementById(`tabbtn-${tabs[j].id}`)?.focus();
  }

  const panel = (id: TabId, children: ReactNode) => (
    <div className={`service-panel ${active === id ? "active" : ""}`} id={`tab-${id}`} role="tabpanel" aria-labelledby={`tabbtn-${id}`} hidden={active !== id}>
      {children}
    </div>
  );

  const paymentsTotal = fmt(paymentsSum);

  return (
    <section className="card a-services" aria-label="الخدمات المقدمة">
      <div className="services-tabs" role="tablist" aria-label="أقسام الخدمات المقدمة" onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button
            key={t.id} type="button" role="tab" id={`tabbtn-${t.id}`}
            className={`service-tab ${active === t.id ? "active" : ""}`}
            aria-selected={active === t.id} aria-controls={`tab-${t.id}`} tabIndex={active === t.id ? 0 : -1}
            onClick={() => setActive(t.id)}
          >
            {t.label}{t.count !== undefined && <> <span className="count">{t.count}</span></>}
          </button>
        ))}
      </div>

      <div className="services-content">
        {panel("services", <>
          <div className="tbl-scroll">
            <table className="svc">
              <thead>
                <tr>
                  <th className="c-code">
                    <label className="chk-wrap">
                      <input type="checkbox" className="chk" aria-label="تحديد الكل" checked={allChecked} onChange={(e) => toggleAll(e.target.checked)} />
                      <span>كود</span>
                    </label>
                  </th>
                  <th>الخدمة المقدمة</th><th>سعر الخدمة</th><th>الكمية</th><th>الاجمالى</th><th>أجل مبلغ</th><th>أجل %</th>
                  <th>كاش</th><th>خصم كاش</th><th>ض مضافة</th><th>المسدد</th><th>الموافقة</th><th>ICD 10</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr className="empty">
                    <td colSpan={13}><Receipt aria-hidden="true" />لم تتم إضافة خدمات بعد</td>
                  </tr>
                ) : lines.map((x, i) => {
                  const c = calcs[i];
                  return (
                    <tr key={x.id}>
                      <td className="c-code">
                        <label className="chk-wrap">
                          <input type="checkbox" className="chk" aria-label="تحديد الخدمة" checked={checked.has(x.id)} onChange={(e) => toggleRow(x.id, e.target.checked)} />
                          <span className="n">{x.code}</span>
                        </label>
                      </td>
                      <td className="name">{x.name}</td>
                      <td className="n">{x.priceNature === "open" ? <NumInput value={x.price} label="سعر الخدمة" onCommit={(n) => onChangeLine(x.id, { price: n })} /> : fmt(x.price)}</td>
                      <td className="n"><NumInput value={x.qty} label="الكمية" min={1} integer onCommit={(n) => onChangeLine(x.id, { qty: n })} /></td>
                      <td className="n tot">{fmt(c.gross)}</td>
                      <td className="n">{fmt(c.contractShare)}</td>
                      <td className="n">{c.due > 0 ? fmt((c.contractShare / c.due) * 100) : "0.00"}</td>
                      <td className="n">{fmt(c.patientShare)}</td>
                      <td className="n"><NumInput value={x.discount} label="الخصم" onCommit={(n) => onChangeLine(x.id, { discount: n })} /></td>
                      <td className="n">{fmt(c.vat)}</td>
                      <td className="n paid-c">{fmt(paidPerLine[i] ?? 0)}</td>
                      <td><Cell>{""}</Cell></td><td><Cell>{""}</Cell></td>
                    </tr>
                  );
                })}
              </tbody>
              {lines.length > 0 && (
                <tfoot>
                  <tr>
                    <td /><td /><td /><td />
                    <td className="n tot">{fmt(calcs.reduce((a, c) => a + c.gross, 0))}</td>
                    <td /><td /><td /><td /><td />
                    <td className="n paid-c">{fmt(paidPerLine.reduce((a, n) => a + n, 0))}</td>
                    <td /><td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div className="panel-foot">
            <button type="button" className="btn-primary" onClick={() => { setPickerQuery(""); setPickerOpen(true); }}><Plus aria-hidden="true" />إضافة خدمة</button>
            {checked.size > 0 && (
              <button type="button" className="svc-del" onClick={removeChecked}><Trash2 aria-hidden="true" />حذف المحدد ({checked.size})</button>
            )}
          </div>
          {pickerOpen && (
            <div className="svc-picker-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setPickerOpen(false); }}>
              <div className="svc-picker" role="dialog" aria-modal="true" aria-label="إضافة خدمة" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setPickerOpen(false); } }}>
                <div className="svc-picker-head">
                  <b>إضافة خدمة من الدليل</b>
                  <button type="button" className="icon-btn" aria-label="إغلاق" onClick={() => setPickerOpen(false)}><X aria-hidden="true" /></button>
                </div>
                <input className="ctl" autoFocus placeholder="ابحث باسم الخدمة أو كودها" value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} />
                <ul className="svc-picker-list">
                  {catalog.length === 0 && <li className="svc-picker-empty">لا توجد خدمات فعالة في الدليل — أضفها من الإعدادات ← الخدمات والأسعار</li>}
                  {catalog.length > 0 && pickable.length === 0 && <li className="svc-picker-empty">لا توجد خدمة مطابقة</li>}
                  {pickable.map((s) => (
                    <li key={s.id}>
                      <button type="button" onClick={() => { onAddService(s); setPickerOpen(false); }}>
                        <span className="n code">{s.code}</span>
                        <span className="nm">{s.name}</span>
                        <span className="n pr">{fmt(priceFor(s, priceCategoryId))}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </>)}

        {panel("payments", <>
          <div className="tbl-scroll">
            <table className="pay">
              <thead>
                <tr>
                  <th>تاريخ حركة</th><th>المستخدم</th><th>م. عيادات</th><th>م. داخلي</th><th>مسلسل</th>
                  <th>اسم الخزينة</th><th>الحركة</th><th>ط. سداد</th><th>المبلغ</th><th>طباعة</th>
                  <th>تاريخ تحصيل</th><th>نوع الفيزا</th><th>رقم مستند</th><th>بانت</th>
                </tr>
              </thead>
              <tbody>
                {payments.length === 0 && (
                  <tr className="empty"><td colSpan={14}>لا توجد سدادات مسجلة لهذه الزيارة</td></tr>
                )}
                {payments.map((x, i) => (
                  <tr key={x.id}>
                    <td className="n">{formatEntryDateTime(x.at) || "-"}</td><td>{x.by}</td><td className="n"><Cell>-</Cell></td>
                    <td className="n"><Cell>-</Cell></td><td className="n">{i + 1}</td><td><Cell>-</Cell></td>
                    <td><span className="badge s-done">قبض</span></td><td>نقدي</td>
                    <td className="n amt">{fmt(x.amount)}</td>
                    <td><button type="button" className="icon-btn" aria-label="طباعة" title="طباعة"><Printer aria-hidden="true" /></button></td>
                    <td className="n"><Cell>-</Cell></td><td><Cell>-</Cell></td>
                    <td className="n"><Cell>-</Cell></td><td><Cell>-</Cell></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pay-total">
            <span className="lbl">إجمالي مسدد</span>
            <span className="val">{paymentsTotal}</span>
          </div>
        </>)}

        {panel("samples", (
          <div className="form-grid">
            <div className="field"><label htmlFor="f-sample">العينة</label>
              <select className="ctl" id="f-sample" defaultValue=""><option value="">اختر العينة</option></select></div>
            <div className="field"><label htmlFor="f-sample-status">حالة العينة</label>
              <select className="ctl" id="f-sample-status" defaultValue=""><option value="">لم يتم الاستلام</option></select></div>
            <div className="field full"><label htmlFor="f-question">السؤال</label>
              <input className="ctl" id="f-question" type="text" /></div>
            <div className="field full"><label htmlFor="f-answer">الإجابة</label>
              <textarea className="ctl" id="f-answer" rows={3} /></div>
          </div>
        ))}

        {panel("movement", (
          <ol className="tl">
            {MOCK_TIMELINE.map((x) => (
              <li key={x.time} className={x.tone === "last" ? "is-last" : x.tone ?? ""}>
                <span className="t">{x.time}</span><span className="d">{x.text}</span>
              </li>
            ))}
          </ol>
        ))}
      </div>
    </section>
  );
}

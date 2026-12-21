/** تنسيق وتصدير وطباعة السلف (دوال نقية للعرض، لا تلمس التخزين). */
import writeXlsxFile from "write-excel-file/universal-single-thread";
import type { SheetData } from "write-excel-file/universal-single-thread";
import {
  ADVANCE_STATUS_LABEL, MONTH_NAMES, advanceStatus, installmentState, paidOfInstallment, remainingOfAdvance, remainingOfInstallment, totalPaid,
  type Advance,
} from "./advancesStore";

export const fmtMoney = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** YYYY-MM-DD → dd/mm/yyyy */
export const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
export const fmtPayWhen = (a: Pick<Advance, "payDate" | "payTime">) => (a.payDate ? `${a.payTime || ""} ${fmtDate(a.payDate)}`.trim() : "—");
export const INSTALLMENT_STATE_LABEL = { paid: "مدفوع", partial: "جزئي", unpaid: "مستحق" } as const;

const HEAD = { fontWeight: "bold" as const, backgroundColor: "#1e3a8a", textColor: "#ffffff", align: "center" as const };
const text = (value: string, extra: object = {}) => ({ value, type: String, ...extra });
const amount = (n: number) => ({ value: n, type: Number, format: "#,##0.00" });

export function buildAdvanceSheets(list: Advance[], now: Date = new Date()) {
  const main: SheetData = [
    ["مسلسل", "بواسطة", "بتاريخ", "كود الموظف", "الموظف", "مبلغ السلفة", "المبلغ المسدد", "المتبقي", "تاريخ / وقت الصرف", "على بنك", "الحالة", "ملاحظات"].map((h) => text(h, HEAD)),
    ...list.map((a) => [
      { value: a.seq, type: Number }, text(a.createdBy), text(fmtDate(a.advanceDate)), text(a.employeeCode, { format: "@" }), text(a.employeeName),
      amount(a.amount), amount(totalPaid(a)), amount(remainingOfAdvance(a)), text(fmtPayWhen(a)), text(a.bank || "—"),
      text(ADVANCE_STATUS_LABEL[advanceStatus(a, now)]), text(a.notes || "—"),
    ]),
  ];
  const inst: SheetData = [
    ["مسلسل السلفة", "الموظف", "الشهر", "السنة", "القسط المطلوب", "المدفوع", "المتبقي", "الحالة"].map((h) => text(h, HEAD)),
    ...list.flatMap((a) => a.installments.map((i) => [
      { value: a.seq, type: Number }, text(a.employeeName), text(MONTH_NAMES[i.month - 1] ?? String(i.month)), { value: i.year, type: Number },
      amount(i.due), amount(paidOfInstallment(a, i.id)), amount(remainingOfInstallment(a, i)), text(INSTALLMENT_STATE_LABEL[installmentState(a, i)]),
    ])),
  ];
  return [
    { sheet: "السلف", data: main, columns: [8, 16, 12, 12, 26, 14, 14, 14, 20, 18, 12, 30].map((width) => ({ width })) },
    { sheet: "الأقساط", data: inst, columns: [12, 26, 12, 8, 14, 14, 14, 12].map((width) => ({ width })) },
  ];
}

export async function downloadAdvancesXlsx(list: Advance[], now: Date = new Date()): Promise<void> {
  const blob = await writeXlsxFile(buildAdvanceSheets(list, now) as never).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `advances-${now.toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const PAGE_CSS = `body{font-family:Tahoma,Arial,sans-serif;padding:16px;color:#0f172a}h1{font-size:16px;margin:0 0 8px}h2{font-size:13px;margin:14px 0 6px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #cbd5e1;padding:5px 8px;text-align:center}th{background:#dbeafe}
.meta{font-size:12px;margin:2px 0;color:#334155}`;

/** HTML طباعة سلفة واحدة (بياناتها وأقساطها). */
export function advancePrintHtml(a: Advance, now: Date = new Date()): string {
  const rows = a.installments.map((i) =>
    `<tr><td>${MONTH_NAMES[i.month - 1] ?? i.month}</td><td>${i.year}</td><td>${fmtMoney(i.due)}</td><td>${fmtMoney(paidOfInstallment(a, i.id))}</td><td>${fmtMoney(remainingOfInstallment(a, i))}</td><td>${INSTALLMENT_STATE_LABEL[installmentState(a, i)]}</td></tr>`).join("");
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>سلفة ${a.seq}</title><style>${PAGE_CSS}</style></head><body>
<h1>سلفة موظف — مسلسل ${a.seq}</h1>
<p class="meta">الموظف: ${esc(a.employeeName)} (${esc(a.employeeCode)})</p>
<p class="meta">مبلغ السلفة: ${fmtMoney(a.amount)} — المسدد: ${fmtMoney(totalPaid(a))} — المتبقي: ${fmtMoney(remainingOfAdvance(a))}</p>
<p class="meta">تاريخ السلفة: ${fmtDate(a.advanceDate)} — الصرف: ${esc(fmtPayWhen(a))} — البنك: ${esc(a.bank || "—")} — الحالة: ${ADVANCE_STATUS_LABEL[advanceStatus(a, now)]}</p>
<p class="meta">بواسطة: ${esc(a.createdBy)} — ملاحظات: ${esc(a.notes || "—")}</p>
<h2>الأقساط</h2><table><thead><tr><th>الشهر</th><th>السنة</th><th>القسط المطلوب</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

/** HTML طباعة قائمة السلف الظاهرة. */
export function advanceListPrintHtml(list: Advance[], now: Date = new Date()): string {
  const rows = list.map((a) =>
    `<tr><td>${a.seq}</td><td>${esc(a.createdBy)}</td><td>${fmtDate(a.advanceDate)}</td><td>${esc(a.employeeName)}</td><td>${fmtMoney(a.amount)}</td><td>${fmtMoney(totalPaid(a))}</td><td>${fmtMoney(remainingOfAdvance(a))}</td><td>${esc(fmtPayWhen(a))}</td><td>${esc(a.bank || "—")}</td><td>${ADVANCE_STATUS_LABEL[advanceStatus(a, now)]}</td><td>${esc(a.notes || "—")}</td></tr>`).join("");
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>السلف</title><style>${PAGE_CSS}</style></head><body><h1>السلف</h1>
<table><thead><tr><th>مسلسل</th><th>بواسطة</th><th>بتاريخ</th><th>الموظف</th><th>مبلغ السلفة</th><th>المسدد</th><th>المتبقي</th><th>تاريخ / وقت الصرف</th><th>على بنك</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

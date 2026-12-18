/**
 * تصدير مسير الرواتب إلى ملف XLSX حقيقي (مكتبة write-excel-file، وضع بلا Web Workers).
 * القيم غير المتاحة تُكتب نصاً «غير متاح» لا صفراً. buildPayrollSheets دالة نقية للاختبار.
 */
import writeXlsxFile from "write-excel-file/universal-single-thread";
import type { SheetData } from "write-excel-file/universal-single-thread";
import { CALC_STATUS_LABEL, summarizePayroll, type EmployeePayroll } from "./payrollCalc";
import { currencyLabel, monthLabel, type PrintMeta } from "./payrollPrint";

const HEAD = { fontWeight: "bold" as const, backgroundColor: "#1e3a8a", textColor: "#ffffff", align: "center" as const };
const TOTAL = { fontWeight: "bold" as const, backgroundColor: "#e2e8f0" };
const FMT = "#,##0.00";

const text = (value: string, extra: object = {}) => ({ value, type: String, ...extra });
const amount = (n: number | null, extra: object = {}) =>
  n === null ? text("غير متاح", { textColor: "#b45309", ...extra }) : { value: n, type: Number, format: FMT, ...extra };

export interface PayrollSheet { sheet: string; data: SheetData; columns: { width: number }[] }

export function buildPayrollSheets(list: EmployeePayroll[], meta: PrintMeta): PayrollSheet[] {
  const t = summarizePayroll(list);
  const cur = currencyLabel(meta.settings.general.currency);
  const heads = ["كود ZK", "اسم الموظف", "القسم", "المسمى الوظيفي", "نوع الراتب", "الراتب الأساسي", "إجمالي المستحقات", "إجمالي الاستقطاعات", "صافي الراتب", "حالة الاحتساب", "ملاحظات المراجعة"];
  const register: SheetData = [
    [text(`مسير الرواتب — ${monthLabel(meta.year, meta.month)} — ${meta.approved ? "معتمد" : "مسودة غير معتمدة"} — العملة: ${cur}`, { fontWeight: "bold", fontSize: 13 })],
    [],
    heads.map((h) => text(h, HEAD)),
    ...list.map((e) => [
      text(e.zkCode, { format: "@" }), text(e.name), text(e.department || "—"), text(e.jobTitle || "—"), text(e.basisLabel),
      amount(e.baseSalary), amount(e.totalEarnings), amount(e.totalDeductions), amount(e.net),
      text(CALC_STATUS_LABEL[e.status]), text(e.issues.map((i) => i.message).join(" | ")),
    ]),
    [text(`الإجمالي (${t.calculated} من ${t.employees} موظف)`, TOTAL), text("", TOTAL), text("", TOTAL), text("", TOTAL), text("", TOTAL),
      amount(t.base, TOTAL), amount(t.earnings, TOTAL), amount(t.deductions, TOTAL), amount(t.net, TOTAL), text("", TOTAL), text("", TOTAL)],
    [],
    [text("التأمينات الاجتماعية والضرائب والسلف: غير مُعدّة في النظام ولم تدخل الحساب.", { textColor: "#b45309" })],
  ];

  const detail: SheetData = [
    ["كود ZK", "اسم الموظف", "البند", "المجموعة", "المبلغ", "تفاصيل"].map((h) => text(h, HEAD)),
    ...list.flatMap((e) => e.lines.map((l) => [
      text(e.zkCode, { format: "@" }), text(e.name), text(l.label), text(l.group === "earning" ? "مستحقات" : "استقطاعات"), amount(l.amount), text(l.detail),
    ])),
  ];

  return [
    { sheet: "مسير الرواتب", data: register, columns: [{ width: 10 }, { width: 28 }, { width: 18 }, { width: 18 }, { width: 12 }, { width: 16 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 18 }, { width: 60 }] },
    { sheet: "تفاصيل البنود", data: detail, columns: [{ width: 10 }, { width: 28 }, { width: 28 }, { width: 14 }, { width: 16 }, { width: 36 }] },
  ];
}

/** يبني ملف XLSX (Blob). */
export async function payrollXlsxBlob(list: EmployeePayroll[], meta: PrintMeta): Promise<Blob> {
  const sheets = buildPayrollSheets(list, meta).map((s) => ({ ...s, rightToLeft: true, stickyRowsCount: s.sheet === "مسير الرواتب" ? 3 : 1 }));
  return writeXlsxFile(sheets as never).toBlob();
}

export const payrollFileName = (year: number, month: number) => `payroll-${year}-${String(month).padStart(2, "0")}.xlsx`;

/** تنزيل الملف في المتصفح. */
export async function downloadPayrollXlsx(list: EmployeePayroll[], meta: PrintMeta): Promise<void> {
  const blob = await payrollXlsxBlob(list, meta);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = payrollFileName(meta.year, meta.month);
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

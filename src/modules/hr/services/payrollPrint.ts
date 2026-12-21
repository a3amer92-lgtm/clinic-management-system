/**
 * قوالب طباعة مسير الرواتب وقسيمة الراتب (HTML فقط، دوال نقية).
 * A4، عربي RTL، بنفس خط وألوان مستندات المشروع (انظر workerContractPrint).
 * القيم غير المتاحة تُطبع «غير متاح» ولا تُحوَّل إلى أصفار، والبنود غير المُعدّة تُطبع «غير مُعدّة».
 */
import { fmtMoney } from "./salaryCalc";
import { ARABIC_MONTHS } from "./attendanceDetails";
import { CALC_STATUS_LABEL, summarizePayroll, type EmployeePayroll } from "./payrollCalc";
import { CURRENCIES, type PayrollSettings } from "./payrollSettingsStore";

export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const CURRENCY_SHORT: Record<string, string> = { EGP: "ج.م", SAR: "ر.س", AED: "د.إ", USD: "$" };
export const currencyLabel = (code: string) => CURRENCY_SHORT[code] ?? CURRENCIES.find((c) => c.code === code)?.label ?? code;
export const monthLabel = (year: number, month: number) => `${ARABIC_MONTHS[month - 1]} ${year}`;
export const money = (n: number | null | undefined): string => (n === null || n === undefined ? "غير متاح" : fmtMoney(n));

const LOGO = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="6" fill="#0f766e"/><path d="M12 6v5m0 0v5m0-5h5m-5 0H7" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;

const STYLE = `
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "IBM Plex Sans Arabic", "IBM Plex Sans", Tahoma, "Segoe UI", Arial, sans-serif; color: #1e293b; font-size: 12px; line-height: 1.6; margin: 0; }
  header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #2554C7; padding-bottom: 8px; margin-bottom: 10px; }
  h1 { font-size: 18px; margin: 0; } .sub { color: #64748b; font-size: 11.5px; }
  h2 { font-size: 13px; margin: 12px 0 4px; color: #2554C7; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 8px; text-align: right; vertical-align: middle; }
  th { background: #f1f5f9; font-weight: 600; }
  .kv th { width: 22%; } .num { text-align: center; direction: ltr; white-space: nowrap; }
  .grid th { background: #eff6ff; text-align: center; }
  .total td, .total th { font-weight: 700; background: #f8fafc; }
  .net { margin-top: 10px; display: flex; justify-content: space-between; align-items: center; background: #14285a; color: #fff; padding: 10px 14px; border-radius: 6px; font-size: 15px; font-weight: 700; }
  .warn { border: 1px solid #fcd34d; background: #fffbeb; color: #78350f; padding: 6px 10px; margin: 8px 0; border-radius: 4px; }
  .muted { color: #64748b; } .na { color: #b45309; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
  .sign { display: flex; gap: 24px; margin-top: 34px; break-inside: avoid; } .sign div { flex: 1; text-align: center; border-top: 1px solid #475569; padding-top: 6px; }
  footer { margin-top: 14px; color: #64748b; font-size: 10.5px; text-align: center; }
  thead { display: table-header-group; } tr { break-inside: avoid; }
`;

const shell = (title: string, body: string, landscape = false) =>
  `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}${landscape ? "@page { size: A4 landscape; margin: 10mm; }" : ""}</style></head><body>${body}</body></html>`;

export interface PrintMeta {
  year: number;
  month: number;
  settings: PayrollSettings;
  /** true = مسير معتمد (لقطة)، false = مسودة محسوبة. */
  approved: boolean;
  approvedAt?: string;
  approvedBy?: string | null;
  printedAt?: Date;
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, "/");

/** قسيمة راتب موظف واحد. */
export function payslipHtml(e: EmployeePayroll, meta: PrintMeta): string {
  const cur = currencyLabel(meta.settings.general.currency);
  const earn = e.lines.filter((l) => l.group === "earning");
  const ded = e.lines.filter((l) => l.group === "deduction");
  const unresolved = (group: "earning" | "deduction") => e.issues.filter((i) => i.category && i.category !== "basic"
    && (group === "earning" ? ["allowance", "incentive", "overtime"] : ["absence", "unpaidLeave", "late", "earlyLeave", "movementDeduction"]).includes(i.category));
  const rows = (list: typeof earn) => list.map((l) => `<tr><td>${esc(l.label)}<div class="muted">${esc(l.detail)}</div></td><td class="num">${money(l.amount)}</td></tr>`).join("")
    || `<tr><td class="muted" colspan="2">لا توجد بنود</td></tr>`;
  const na = (group: "earning" | "deduction") => unresolved(group).map((i) => `<tr><td class="na" colspan="2">غير محتسب: ${esc(i.message)}</td></tr>`).join("")
    + (e.unavailableItems ?? []).filter((u) => u.kind === group).map((u) => `<tr><td class="na" colspan="2">${esc(u.name)}: غير مُعدّ — ${esc(u.reason)}</td></tr>`).join("");
  const notCfg = meta.settings.general.print.includeInsuranceTaxDetails
    ? e.notConfigured.map((n) => `<tr><td>${esc(n)}</td><td class="num na">غير مُعدّة</td></tr>`).join("") : "";
  const a = e.attendance;
  const draft = !meta.approved || e.status !== "eligible"
    ? `<div class="warn"><b>${meta.approved ? "" : "مسودة غير معتمدة — "}${esc(CALC_STATUS_LABEL[e.status])}</b>${e.issues.length ? `<ul style="margin:4px 0 0;padding-inline-start:18px">${e.issues.map((i) => `<li>${esc(i.message)}</li>`).join("")}</ul>` : ""}</div>` : "";

  return shell(`قسيمة راتب - ${e.name}`, `
<header><div><h1>قسيمة راتب</h1><div class="sub">${esc(monthLabel(meta.year, meta.month))} — ${meta.approved ? "رواتب معتمدة" : "مسودة"}</div></div>${meta.settings.general.print.showLogo ? LOGO : ""}</header>
${draft}
<table class="kv"><tr><th>اسم الموظف</th><td>${esc(e.name)}</td><th>كود ZK</th><td class="num">${esc(e.zkCode)}</td></tr>
<tr><th>القسم</th><td>${esc(e.department || "—")}</td><th>المسمى الوظيفي</th><td>${esc(e.jobTitle || "—")}</td></tr>
<tr><th>نوع الراتب</th><td>${esc(e.basisLabel)}</td><th>الرقم القومي</th><td class="num">${esc(e.nationalId || "—")}</td></tr></table>
<h2>ملخص الحضور</h2>
<table class="grid"><tr><th>أيام العمل</th><th>الحضور</th><th>الغياب</th><th>أيام التأخير</th><th>دقائق التأخير</th><th>الانصراف المبكر (د)</th><th>الإجازات</th><th>إجازة بدون راتب</th></tr>
<tr><td class="num">${a.workDays}</td><td class="num">${a.presentDays}</td><td class="num">${a.absentDays}</td><td class="num">${a.lateDays}</td><td class="num">${a.lateMinutes}</td><td class="num">${a.earlyMinutes}</td><td class="num">${a.leaveDays}</td><td class="num">${a.unpaidLeaveDays}</td></tr></table>
<div class="two"><div><h2>المستحقات</h2><table class="grid"><thead><tr><th>البند</th><th>المبلغ (${cur})</th></tr></thead><tbody>${rows(earn)}${na("earning")}
<tr class="total"><td>إجمالي المستحقات</td><td class="num">${money(e.totalEarnings)}</td></tr></tbody></table></div>
<div><h2>الاستقطاعات</h2><table class="grid"><thead><tr><th>البند</th><th>المبلغ (${cur})</th></tr></thead><tbody>${rows(ded)}${na("deduction")}${notCfg}
<tr class="total"><td>إجمالي الاستقطاعات</td><td class="num">${money(e.totalDeductions)}</td></tr></tbody></table></div></div>
<div class="net"><span>صافي الراتب</span><span dir="ltr">${money(e.net)} ${e.net === null ? "" : cur}</span></div>
<div class="sign"><div>الموظف</div><div>الموارد البشرية</div><div>المحاسب</div></div>
<footer>طُبعت بتاريخ ${stamp(meta.printedAt)}${meta.approved && meta.approvedAt ? ` — اعتُمد بتاريخ ${stamp(new Date(meta.approvedAt))}${meta.approvedBy ? ` بواسطة ${esc(meta.approvedBy)}` : ""} (اعتماد محلي)` : ""}</footer>`);
}

/** طباعة جدول المسير كاملاً (أفقي). */
export function registerHtml(list: EmployeePayroll[], meta: PrintMeta): string {
  const cur = currencyLabel(meta.settings.general.currency);
  const t = summarizePayroll(list);
  const body = list.map((e) => `<tr><td class="num">${esc(e.zkCode)}</td><td>${esc(e.name)}</td><td>${esc(e.department || "—")}</td><td>${esc(e.jobTitle || "—")}</td>
<td class="num">${money(e.baseSalary)}</td><td class="num">${money(e.totalEarnings)}</td><td class="num">${money(e.totalDeductions)}</td><td class="num">${money(e.net)}</td><td>${esc(CALC_STATUS_LABEL[e.status])}</td></tr>`).join("");
  return shell(`الرواتب - ${monthLabel(meta.year, meta.month)}`, `
<header><div><h1>الرواتب</h1><div class="sub">${esc(monthLabel(meta.year, meta.month))} — ${meta.approved ? "رواتب معتمدة" : "مسودة غير معتمدة"} — العملة: ${esc(cur)}</div></div>${meta.settings.general.print.showLogo ? LOGO : ""}</header>
${t.calculated < t.employees ? `<div class="warn">الإجماليات تخص ${t.calculated} موظفاً من ${t.employees}؛ الباقون بيانات رواتبهم غير مكتملة.</div>` : ""}
<table class="grid"><thead><tr><th>كود ZK</th><th>اسم الموظف</th><th>القسم</th><th>المسمى الوظيفي</th><th>الراتب الأساسي</th><th>إجمالي المستحقات</th><th>إجمالي الاستقطاعات</th><th>صافي الراتب</th><th>الحالة</th></tr></thead>
<tbody>${body}<tr class="total"><td colspan="4">الإجمالي (${t.calculated} من ${t.employees})</td><td class="num">${money(t.base)}</td><td class="num">${money(t.earnings)}</td><td class="num">${money(t.deductions)}</td><td class="num">${money(t.net)}</td><td></td></tr></tbody></table>
<p class="muted">التأمينات الاجتماعية والضرائب والسلف: غير مُعدّة في النظام ولم تدخل الحساب.</p>
<footer>طُبع بتاريخ ${stamp(meta.printedAt)}${meta.approved && meta.approvedAt ? ` — اعتُمد بتاريخ ${stamp(new Date(meta.approvedAt))}${meta.approvedBy ? ` بواسطة ${esc(meta.approvedBy)}` : ""} (اعتماد محلي)` : ""}</footer>`, true);
}

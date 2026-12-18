/**
 * قالب طباعة «عقد العامل» ببياناته الفعلية: A4، عربي RTL، بنفس خط وألوان مستندات المشروع (employeeProfileExport).
 * البنود تُؤخذ من نسخة العقد المحفوظة (لا من السياسة الحالية) فلا يتغير مستند قديم بتغيّر السياسة.
 */
import { renderClauseText, type ClauseVariableId } from "./contractPolicyStore";
import { STATE_LABEL, totalMonthly, type WorkerContract } from "./workerContractsStore";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const slash = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).replace(/-/g, "/") : "—");
export const money = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** قيم متغيرات البنود لعقد معيّن. المتغير بلا قيمة يظهر «—» في المستند المطبوع. */
export function clauseValues(c: WorkerContract): Record<ClauseVariableId, string> {
  return {
    employee_name: c.employeeName,
    employee_code: c.employeeCode || "—",
    job_title: c.jobTitle || "—",
    department: c.department || "—",
    contract_number: c.contractNumber,
    contract_type: c.typeName,
    start_date: slash(c.startDate),
    end_date: c.endDate ? slash(c.endDate) : "غير محدد المدة",
    probation_days: c.probationDays !== null ? String(c.probationDays) : "—",
  };
}

export const renderContractClause = (c: WorkerContract, body: string) => renderClauseText(body, clauseValues(c));

const moneyRows = (list: { name: string; amount: number }[]) =>
  list.map((m) => `<tr><td>${esc(m.name)}</td><td class="num">${money(m.amount)}</td></tr>`).join("");

export function contractToHtml(c: WorkerContract): string {
  const clauses = c.clauses.filter((x) => x.included);
  const draftMark = c.state === "approved" || c.state === "terminated" ? "" : `<div class="mark">${esc(STATE_LABEL[c.state])}</div>`;
  const kv = (rows: [string, string][]) =>
    `<table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || "—")}</td></tr>`).join("")}</table>`;

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(`عقد ${c.contractNumber}`)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: "IBM Plex Sans", "IBM Plex Sans Arabic", Tahoma, "Segoe UI", Arial, sans-serif; color: #1e293b; font-size: 12.5px; line-height: 1.7; }
  header { text-align: center; border-bottom: 2px solid #2554C7; padding-bottom: 8px; margin-bottom: 12px; }
  h1 { font-size: 20px; margin: 0; } .sub { color: #64748b; margin-top: 2px; }
  h2 { font-size: 13.5px; margin: 14px 0 4px; color: #2554C7; }
  section { break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 8px; text-align: right; }
  .kv th { width: 26%; background: #f1f5f9; font-weight: 600; }
  .grid th { background: #ecfeff; text-align: center; } .num { text-align: center; direction: ltr; }
  .total td { font-weight: 700; background: #f8fafc; }
  ol { margin: 0; padding-inline-start: 22px; } ol li { margin-bottom: 6px; break-inside: avoid; }
  ol li b { display: block; }
  .notes { border: 1px dashed #94a3b8; padding: 6px 10px; white-space: pre-wrap; }
  .sign { display: flex; gap: 24px; margin-top: 36px; break-inside: avoid; }
  .sign div { flex: 1; text-align: center; border-top: 1px solid #475569; padding-top: 6px; }
  .mark { position: fixed; top: 42%; right: 0; left: 0; text-align: center; font-size: 84px; font-weight: 700; color: rgba(148,163,184,.25); transform: rotate(-20deg); pointer-events: none; }
  footer { margin-top: 18px; color: #64748b; font-size: 10.5px; text-align: center; }
</style></head><body>
${draftMark}
<header><h1>عقد عمل</h1><div class="sub">رقم العقد: <span dir="ltr">${esc(c.contractNumber)}</span> — ${esc(c.typeName)}</div></header>
<section><h2>بيانات الموظف</h2>${kv([
  ["الاسم", c.employeeName], ["الرقم الوظيفي", c.employeeCode], ["القسم", c.department], ["المسمى الوظيفي", c.jobTitle],
])}</section>
<section><h2>بيانات العقد</h2>${kv([
  ["نوع العقد", c.typeName], ["تاريخ البداية", slash(c.startDate)], ["تاريخ النهاية", c.endDate ? slash(c.endDate) : "غير محدد المدة"],
  ["فترة الاختبار", c.probationDays !== null ? `${c.probationDays} يوماً` : "لا توجد"], ["حالة العقد", STATE_LABEL[c.state]],
  ...(c.termination ? ([["تاريخ الإنهاء", slash(c.termination.date)], ["سبب الإنهاء", c.termination.reason]] as [string, string][]) : []),
])}</section>
<section><h2>البيانات المالية (شهرياً)</h2>
<table class="grid"><thead><tr><th>البند</th><th>المبلغ</th></tr></thead><tbody>
<tr><td>الراتب الأساسي</td><td class="num">${money(c.baseSalary)}</td></tr>
${moneyRows(c.allowances)}${moneyRows(c.benefits)}
<tr class="total"><td>الإجمالي</td><td class="num">${money(totalMonthly(c))}</td></tr></tbody></table></section>
${clauses.length ? `<section><h2>الشروط والبنود</h2><ol>${clauses.map((x) => `<li><b>${esc(x.title)}</b>${esc(renderContractClause(c, x.body))}</li>`).join("")}</ol></section>` : ""}
${c.notes ? `<section><h2>ملاحظات</h2><div class="notes">${esc(c.notes)}</div></section>` : ""}
<div class="sign"><div>الطرف الأول (المنشأة)</div><div>الطرف الثاني (${esc(c.employeeName)})</div></div>
<footer>طُبع بتاريخ ${slash(new Date().toISOString())}</footer>
</body></html>`;
}

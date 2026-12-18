/**
 * طبقة العرض لشاشة «عقود العاملين»: تحوّل العقود المحفوظة (workerContractsStore) إلى صفوف الجدول
 * وتحسب الحالة والمدة المتبقية والتصفية والترقيم. لا تكتب في أي تخزين.
 */
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";
import { effectiveEnd, type ContractState, type WorkerContract } from "./workerContractsStore";
import type { ContractPolicy } from "./contractPolicyStore";

/* ------------------------------------------------------------------ الأنواع ------------------------------------------------------------------ */

export interface WorkerContractRow {
  id: string;
  contractNumber: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  /** التصنيف الوظيفي (فلتر «النوع»). */
  classification: string;
  department: string;
  jobTitle: string;
  typeId: string;
  typeName: string;
  /** هل هذا النوع بلا تاريخ انتهاء (غير محدد المدة). */
  open: boolean;
  startDate: string;
  /** null للعقد غير محدد المدة: لا يُصطنع له تاريخ نهاية. */
  endDate: string | null;
  state: ContractState;
  /** تاريخ الإنهاء الفعلي إن أُنهي العقد. */
  terminatedOn: string | null;
  /** له عقد تجديد لاحق. */
  renewed: boolean;
}

/** تحويل عقد محفوظ إلى صف عرض. */
export function toRow(c: WorkerContract): WorkerContractRow {
  return {
    id: c.id, contractNumber: c.contractNumber, employeeId: c.employeeId, employeeName: c.employeeName, employeeCode: c.employeeCode,
    classification: c.classification, department: c.department, jobTitle: c.jobTitle, typeId: c.typeId, typeName: c.typeName,
    open: c.open, startDate: c.startDate, endDate: c.endDate, state: c.state, terminatedOn: c.termination?.date ?? null, renewed: c.renewedToId !== null,
  };
}

/** الحالة المعروضة: حالة العقد المحفوظة أولاً، وللمعتمد تُشتق من التواريخ. */
export type ContractStatus = "draft" | "pending" | "terminated" | "renewed" | "active" | "expiring" | "expired";

export const STATUS_LABEL: Record<ContractStatus, string> = {
  draft: "مسودة",
  pending: "بانتظار الاعتماد",
  terminated: "منهي",
  renewed: "مُجدَّد",
  active: "ساري",
  expiring: "قريب الانتهاء",
  expired: "منتهي",
};

/** الحد الافتراضي لوصف العقد بأنه «قريب الانتهاء» عند تعطيل التنبيهات في السياسة. */
export const DEFAULT_EXPIRING_DAYS = 30;

export interface ContractFilters {
  search: string;
  classification: string;
  department: string;
  typeId: string;
  /** نطاق زمني: يظهر العقد إذا تقاطعت مدته مع النطاق. */
  from: string;
  to: string;
}

export const EMPTY_FILTERS: ContractFilters = { search: "", classification: "", department: "", typeId: "", from: "", to: "" };

/* ------------------------------------------------------------------ تواريخ ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, "0");
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** يحوّل ISO إلى رقم أيام ثابت (UTC) لتجنب أخطاء التوقيت الصيفي؛ NaN لتاريخ غير صالح. */
function dayNumber(isoDate: string): number {
  const m = ISO_RE.exec(isoDate);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

export function shiftIsoDays(isoDate: string, delta: number): string {
  const n = dayNumber(isoDate);
  if (Number.isNaN(n)) return isoDate;
  const d = new Date((n + delta) * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** yyyy/mm/dd كما في بقية شاشات الموارد البشرية. */
export const slashDate = (isoDate: string) => isoDate.slice(0, 10).replace(/-/g, "/");

/** المدة المتبقية بالأيام من تاريخ النهاية؛ null عند عدم وجود تاريخ نهاية، وسالب إذا انتهى العقد. */
export function remainingDays(endDate: string | null, today: string): number | null {
  if (!endDate) return null;
  const diff = dayNumber(endDate) - dayNumber(today);
  return Number.isNaN(diff) ? null : diff;
}

/** حدّ «قريب الانتهاء»: أكبر مدة تنبيه في السياسة إن كانت التنبيهات مفعّلة، وإلا القيمة الافتراضية. */
export function expiringThresholdDays(policy: ContractPolicy): number {
  if (!policy.alerts.enabled || policy.alerts.daysBefore.length === 0) return DEFAULT_EXPIRING_DAYS;
  return Math.max(...policy.alerts.daysBefore);
}

export function contractStatus(row: Pick<WorkerContractRow, "endDate" | "state" | "renewed">, today: string, expiringDays: number): ContractStatus {
  if (row.state === "draft") return "draft";
  if (row.state === "pending") return "pending";
  if (row.state === "terminated") return "terminated";
  if (row.renewed) return "renewed";
  const left = remainingDays(row.endDate, today);
  if (left === null) return "active";
  if (left < 0) return "expired";
  return left <= expiringDays ? "expiring" : "active";
}

/** المدة المتبقية للعرض: للعقد المعتمد غير المنتهي والذي له تاريخ نهاية فقط. */
export function displayRemainingDays(row: Pick<WorkerContractRow, "endDate" | "state">, today: string): number | null {
  if (row.state !== "approved") return null;
  const left = remainingDays(row.endDate, today);
  return left !== null && left >= 0 ? left : null;
}

/* ------------------------------------------------------------------ التصفية ------------------------------------------------------------------ */

export function filterContracts(rows: WorkerContractRow[], f: ContractFilters): WorkerContractRow[] {
  const q = normalizeArabic(f.search.trim());
  return rows.filter((r) => {
    if (q && !normalizeArabic(`${r.employeeName} ${r.employeeCode} ${r.contractNumber}`).includes(q)) return false;
    if (f.classification && r.classification !== f.classification) return false;
    if (f.department && r.department !== f.department) return false;
    if (f.typeId && r.typeId !== f.typeId) return false;
    if (f.to && r.startDate > f.to) return false;
    const end = effectiveEnd({ endDate: r.endDate, termination: r.terminatedOn ? { date: r.terminatedOn, reason: "", by: "", at: "" } : null });
    if (f.from && end !== null && end < f.from) return false;
    return true;
  });
}

/* ------------------------------------------------------------------ ترقيم الصفحات ------------------------------------------------------------------ */

export const PAGE_SIZES = [10, 25, 50] as const;

export interface PageWindow {
  page: number;
  pages: number;
  /** فهرس أول صف (من 0) ونهاية غير شاملة. */
  start: number;
  end: number;
}

export function pageWindow(total: number, page: number, size: number): PageWindow {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * size;
  return { page: p, pages, start, end: Math.min(total, start + size) };
}

/** أرقام الصفحات المعروضة مع «…» للفجوات (null = فجوة). */
export function pageButtons(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  const out: (number | null)[] = [];
  let prev = 0;
  for (const n of [...keep].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)) {
    if (n - prev > 1) out.push(null);
    out.push(n);
    prev = n;
  }
  return out;
}

/* ------------------------------------------------------------------ حالات الأزرار ------------------------------------------------------------------ */

export interface ActionState { history: boolean; end: boolean; renew: boolean }

/**
 * تفعيل أزرار شريط الإجراءات حسب السجل المحدد. هذه حالة العقد فقط؛ الصلاحيات والسياسة تُفحص عند التنفيذ
 * (renewalBlocker / terminationBlocker / contractPermissions) وتظهر رسالتها للمستخدم.
 */
export function actionState(row: WorkerContractRow | null, status: ContractStatus | null): ActionState {
  if (!row || !status) return { history: false, end: false, renew: false };
  return {
    history: true,
    end: row.state === "approved" && !row.renewed && status !== "expired",
    // غير محدد المدة لا يُجدَّد: لا تاريخ نهاية له.
    renew: row.state === "approved" && !row.open && !row.renewed,
  };
}

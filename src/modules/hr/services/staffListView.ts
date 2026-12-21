/**
 * طبقة العرض لشاشة «قائمة الموظفين» (HR): دوال نقية بلا قراءة تخزين ولا كتابة، لتسهيل الاختبار.
 * القراءة الفعلية من مخازن النظام في staffListData.ts، والتصدير/الطباعة في staffListExport.ts.
 *
 * مبدأ الشاشة: لا بيانات مخترعة. أي قيمة غير مسجّلة في النظام تُعرض «—» ولا يُخمَّن لها بديل.
 */
import { normalizeArabic } from "../../../shared/utils/normalizeArabic.ts";

/* ------------------------------------------------------------------ الحالة ------------------------------------------------------------------ */

/** حالة الموظف المعروضة في التبويبات (مشتقة من بيانات الكارت والإجازات المعتمدة — راجع staffStatusOf). */
export type StaffStatus = "active" | "leave" | "suspended" | "left";

export const STAFF_STATUS_LABEL: Record<StaffStatus, string> = {
  active: "على رأس العمل",
  leave: "إجازة",
  suspended: "موقوف",
  left: "تركوا العمل",
};

export interface StatusInput {
  /** «فعال» في كارت الموظف. إلغاؤه = إيقاف الموظف (هذا هو المعتمد في النظام: راجع deleteEmployee). */
  active: boolean;
  /** «نهاية عمل» في الكارت (نص حر). */
  workEnd: string;
  /** لديه إجازة معتمدة تغطي اليوم. */
  onLeaveToday: boolean;
}

/**
 * الحالة الوظيفية بالأولوية:
 *  1) ترك العمل: تاريخ «نهاية عمل» مسجَّل وصالح ولا يتجاوز اليوم. (تاريخ مستقبلي = ما زال يعمل. نص غير مفهوم كتاريخ لا يُعتمد.)
 *  2) موقوف: «فعال» ملغى في الكارت.
 *  3) إجازة: إجازة معتمدة تغطي اليوم — ولا تُعد أبداً «ترك عمل» ولا «موقوف».
 *  4) على رأس العمل.
 */
export function staffStatusOf(i: StatusInput, today: string): StaffStatus {
  const end = parseFlexibleDate(i.workEnd);
  if (end && end <= today) return "left";
  if (!i.active) return "suspended";
  if (i.onLeaveToday) return "leave";
  return "active";
}

/* ------------------------------------------------------------------ التواريخ ------------------------------------------------------------------ */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

function validIso(y: number, m: number, d: number): string | null {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * يحوّل تاريخاً مكتوباً في حقل نصي حر إلى yyyy-mm-dd، أو null إن لم يكن تاريخاً مفهوماً بلا لبس.
 * الصيغ: yyyy-mm-dd و yyyy/mm/dd (مع وقت اختياري)، و d/m/yyyy و d-m-yyyy و d.m.yyyy (اليوم أولاً كما في التنسيق المصري).
 */
export function parseFlexibleDate(raw: string | null | undefined): string | null {
  const s = toLatinDigits((raw ?? "").trim());
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return validIso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return validIso(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

/** التنسيق الموحد المعروض: dd/mm/yyyy. نص غير مفهوم كتاريخ يُعرض كما كُتب (لا يُخفى ولا يُغيَّر). فارغ ← «—». */
export function formatStaffDate(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "—";
  const iso = parseFlexibleDate(text);
  if (!iso) return text;
  const [y, mo, d] = iso.split("-");
  return `${d}/${mo}/${y}`;
}

/* ------------------------------------------------------------------ العقود والإجازات ------------------------------------------------------------------ */

export interface ContractLike {
  employeeId: string;
  state: string;
  startDate: string;
  endDate: string | null;
  termination: { date: string } | null;
  typeName: string;
}

/**
 * نوع العقد الساري لكل موظف: عقد «معتمد» بدأ ولم ينتهِ ولم يُنهَ في تاريخ سابق لليوم.
 * إن تعدد (لا يُفترض) يؤخذ الأحدث بداية. لا عقد ساري ← لا مدخل للموظف (يُعرض «—»).
 */
export function currentContractTypes(contracts: readonly ContractLike[], today: string): Map<string, string> {
  const best = new Map<string, ContractLike>();
  for (const c of contracts) {
    if (c.state !== "approved" || !c.employeeId || !c.typeName.trim()) continue;
    if (c.startDate > today) continue;
    const end = c.termination?.date ?? c.endDate;
    if (end && end < today) continue;
    const cur = best.get(c.employeeId);
    if (!cur || c.startDate > cur.startDate) best.set(c.employeeId, c);
  }
  return new Map([...best].map(([id, c]) => [id, c.typeName.trim()]));
}

export interface LeaveLike { employeeId: string; from: string; to: string }

/** الموظفون الذين تغطي إحدى إجازاتهم (المعتمدة فقط — يُمرَّر الفلتر من الخارج) تاريخ اليوم. */
export function employeesOnLeave(leaves: readonly LeaveLike[], today: string): Set<string> {
  const out = new Set<string>();
  for (const l of leaves) {
    const from = parseFlexibleDate(l.from);
    const to = parseFlexibleDate(l.to) ?? from;
    if (from && to && from <= today && today <= to && l.employeeId) out.add(l.employeeId);
  }
  return out;
}

/* ------------------------------------------------------------------ الصفوف ------------------------------------------------------------------ */

export type InsuranceState = "insured" | "uninsured" | "unknown";

export const INSURANCE_LABEL: Record<InsuranceState, string> = { insured: "مؤمن", uninsured: "غير مؤمن", unknown: "—" };

/** الجزء المقروء من كارت الموظف. */
export interface CardLike {
  code: string;
  section: string;
  jobTitle: string;
  workStart: string;
  workEnd: string;
  active: boolean;
  insuranceStart: string;
  insuranceNumber: string;
  salaryAmount: string;
}

export interface StaffRowInput {
  id: string;
  name: string;
  /** كود البصمة المسجل للموظف (بديل للكود إن لم يُسجَّل «الكود» في الكارت). */
  zkCode: string;
  /** null = لا كارت محفوظ لهذا الموظف. */
  card: CardLike | null;
  contractType: string;
  onLeaveToday: boolean;
}

export interface StaffRow {
  id: string;
  code: string;
  name: string;
  /** الاسم بعد التطبيع للبحث الجزئي. */
  nameKey: string;
  jobTitle: string;
  department: string;
  /** نص تاريخ التعيين المعروض (dd/mm/yyyy أو «—»). */
  hireDate: string;
  insurance: InsuranceState;
  contractType: string;
  status: StaffStatus;
  /** null = غير مسجَّل (يُعرض «—»). */
  salary: number | null;
  hasCard: boolean;
}

/** مبلغ موجب مكتوب بأرقام (فواصل الآلاف مسموحة). أي نص آخر ← null بدل قراءة جزء منه خطأً (parseFloat تقبل بادئة الرقم). */
const parseAmount = (v: string): number | null => {
  const s = toLatinDigits(v ?? "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
};

export function buildStaffRow(i: StaffRowInput, today: string): StaffRow {
  const c = i.card;
  const code = (c?.code ?? "").trim() || i.zkCode.trim();
  const insurance: InsuranceState = !c ? "unknown" : c.insuranceStart.trim() || c.insuranceNumber.trim() ? "insured" : "uninsured";
  return {
    id: i.id,
    code,
    name: i.name.trim(),
    nameKey: normalizeArabic(i.name),
    jobTitle: (c?.jobTitle ?? "").trim(),
    department: (c?.section ?? "").trim(),
    hireDate: formatStaffDate(c?.workStart),
    insurance,
    contractType: i.contractType.trim(),
    // موظف بلا كارت: لا يوجد ما يدل على إيقافه أو تركه؛ الحالة الافتراضية للنظام «فعال» (emptyCardData.active = true).
    status: staffStatusOf({ active: c ? c.active : true, workEnd: c?.workEnd ?? "", onLeaveToday: i.onLeaveToday }, today),
    salary: c ? parseAmount(c.salaryAmount) : null,
    hasCard: !!c,
  };
}

const collator = new Intl.Collator("ar", { numeric: true, sensitivity: "base" });
/** ترتيب العرض: بالكود تصاعدياً (أرقام الأكواد تُقارن رقمياً: 2 قبل 10)، ثم بالاسم. */
export const compareStaff = (a: StaffRow, b: StaffRow): number => collator.compare(a.code, b.code) || collator.compare(a.name, b.name);

/* ------------------------------------------------------------------ الفلاتر والتبويبات ------------------------------------------------------------------ */

export interface StaffFilters { code: string; name: string; department: string; jobTitle: string }
export const EMPTY_STAFF_FILTERS: StaffFilters = { code: "", name: "", department: "", jobTitle: "" };

export const hasActiveFilters = (f: StaffFilters): boolean => !!(f.code.trim() || f.name.trim() || f.department || f.jobTitle);

const sameText = (a: string, b: string) => normalizeArabic(a) === normalizeArabic(b);

/** الفلاتر الأربعة معاً بنظام AND. الكود والاسم: بحث جزئي (الاسم بتطبيع عربي)، القسم والمسمى: تطابق كامل. */
export function filterStaff(rows: readonly StaffRow[], f: StaffFilters): StaffRow[] {
  const code = toLatinDigits(f.code).trim().toLowerCase();
  const name = normalizeArabic(f.name);
  return rows.filter((r) =>
    (!code || r.code.toLowerCase().includes(code)) &&
    (!name || r.nameKey.includes(name)) &&
    (!f.department || sameText(r.department, f.department)) &&
    (!f.jobTitle || sameText(r.jobTitle, f.jobTitle)));
}


/* ------------------------------------------------------------------ الأعمدة والتنسيق ------------------------------------------------------------------ */

export type StaffColumnId = "code" | "name" | "jobTitle" | "department" | "hireDate" | "insurance" | "contractType" | "status" | "salary";

/** الأعمدة بالترتيب الثابت المطلوب من اليمين لليسار. weight = وزن عرض العمود نسبةً للأعمدة الظاهرة. */
export const STAFF_COLUMNS: readonly { id: StaffColumnId; label: string; weight: number }[] = [
  { id: "code", label: "الكود", weight: 6 },
  { id: "name", label: "الاسم", weight: 17 },
  { id: "jobTitle", label: "المسمى الوظيفي", weight: 15 },
  { id: "department", label: "القسم", weight: 13 },
  { id: "hireDate", label: "تاريخ التعيين", weight: 11 },
  { id: "insurance", label: "التأمين", weight: 8 },
  { id: "contractType", label: "نوع التعاقد", weight: 10 },
  { id: "status", label: "الحالة", weight: 14 },
  { id: "salary", label: "الراتب", weight: 8 },
];

/** عروض ثابتة (px) للأعمدة القصيرة؛ الاسم بنسبة مئوية، والمسمى الوظيفي والقسم يتقاسمان الباقي — فيملأ الجدول العرض بلا أعمدة مبالغ في اتساعها. */
export const STAFF_COLUMN_WIDTH: Partial<Record<StaffColumnId, string>> = {
  code: "64px", name: "22%", hireDate: "104px", insurance: "84px", contractType: "112px", status: "128px", salary: "88px",
};

/** الأعمدة الظاهرة: عند إخفاء الراتب يُحذف العمود بالكامل (الرأس والقيم). */
export const visibleColumns = (showSalary: boolean) => STAFF_COLUMNS.filter((c) => showSalary || c.id !== "salary");

/** عرض كل عمود كنسبة مئوية من مجموع أوزان الأعمدة الظاهرة — فتُعاد الأعمدة المتبقية لملء الجدول تلقائياً. */
export function columnWidths(showSalary: boolean): { id: StaffColumnId; percent: number }[] {
  const cols = visibleColumns(showSalary);
  const total = cols.reduce((a, c) => a + c.weight, 0);
  return cols.map((c) => ({ id: c.id, percent: Math.round((c.weight / total) * 1000) / 10 }));
}

/** الراتب: فواصل آلاف، وكسور عشرية فقط إن وُجدت. غير مسجَّل ← «—». */
export const formatSalary = (n: number | null): string =>
  n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** قيمة نصية لعمود في صف (للتصدير والطباعة). */
export function cellText(r: StaffRow, id: StaffColumnId): string {
  switch (id) {
    case "code": return r.code || "—";
    case "name": return r.name || "—";
    case "jobTitle": return r.jobTitle || "—";
    case "department": return r.department || "—";
    case "hireDate": return r.hireDate;
    case "insurance": return INSURANCE_LABEL[r.insurance];
    case "contractType": return r.contractType || "—";
    case "status": return STAFF_STATUS_LABEL[r.status];
    case "salary": return formatSalary(r.salary);
  }
}

/* ------------------------------------------------------------------ الترقيم ------------------------------------------------------------------ */

export const STAFF_PAGE_SIZES = [10, 25, 50, 100] as const;

export interface StaffPageWindow { page: number; pages: number; start: number; end: number }

/** نافذة الصفحة الحالية (الصفحة تُقيَّد بين 1 وآخر صفحة). start/end فهرسان من 0 والنهاية غير شاملة. */
export function staffPageWindow(total: number, page: number, size: number): StaffPageWindow {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * size;
  return { page: p, pages, start, end: Math.min(total, start + size) };
}

/** أرقام الصفحات المعروضة مع null لموضع «…». */
export function staffPageButtons(page: number, pages: number): (number | null)[] {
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

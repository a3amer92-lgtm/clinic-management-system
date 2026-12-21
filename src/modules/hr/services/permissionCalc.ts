/**
 * حساب الإذن عند الإضافة: عدد الساعات، رصيد الساعات قبل/بعد، وقيمة الخصم.
 * دوال خالصة (بلا تخزين) لتسهيل الاختبار؛ شاشة الأذونات تمرّر لها البيانات من المخازن الحالية.
 *
 *  - رصيد الشهر = ساعات نظام الاستئذان المربوط بكارت الموظف (عدد الأذونات × مدة الإذن، مقروءة من اسم النظام).
 *  - رصيد قبل  = رصيد الشهر − ساعات أذونات الموظف الأخرى (نوع «إذن» غير الملغية) في شهر تاريخ الاستئذان.
 *  - رصيد بعد  = max(0, قبل − الساعات).
 *  - الخصم     = (الساعات الزائدة عن الرصيد) × قيمة الساعة من كارت الموظف.
 *  - المأمورية لا تستهلك رصيداً ولا يُخصم عنها (الرصيد قبل = بعد).
 *  - توزيع الرصيد داخل الشهر (allocateMonth) بترتيب الإدخال: الأول إدخالاً يأخذ من الرصيد أولاً، وما زاد عن الرصيد يُخصم.
 *    إجمالي الخصم الشهري = (إجمالي الساعات − الرصيد)+ × قيمة الساعة مهما كان ترتيب الإدخال.
 */
import type { PermissionRequest } from "./permissionRequestsStore";
import { TYPE_PERMISSION } from "./permissionRequestsStore";
import type { PermissionSystem } from "./permissionSystemsStore";
import { shiftDurationMinutes } from "./shiftTime";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** الأرقام العربية الهندية → لاتينية، ليُقرأ «٤ ساعات» كما «4 ساعات». */
const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

/** عدد الأذونات الشهري من اسم النظام، أو null إن لم يُفهم. */
function countFromName(name: string): number | null {
  if (/لا\s*يوجد/.test(name)) return 0;
  if (/إذنان|اذنان|إذنين|اذنين/.test(name)) return 2;
  if (/إذن\s*واحد|اذن\s*واحد/.test(name)) return 1;
  const m = name.match(/(\d+)\s*(?:أذونات|اذونات|إذن|اذن)/);
  return m ? parseInt(m[1], 10) : null;
}

/** مدة الإذن الواحد بالساعات من اسم النظام، أو null إن لم تُفهم. */
function hoursFromName(name: string): number | null {
  if (/ساعتين|ساعتان/.test(name)) return 2;
  if (/ساعة\s*واحدة/.test(name)) return 1;
  const m = name.match(/(\d+(?:\.\d+)?)\s*ساع(?:ات|ة)/);
  return m ? parseFloat(m[1]) : null;
}

/**
 * رصيد الساعات الشهري لنظام الاستئذان.
 *  - إن كان للنظام «عدد ساعات الإذن الواحد» رقمياً: الرصيد = عدد الأذونات شهرياً × ساعات الإذن الواحد (لا قراءة للاسم).
 *  - الأنظمة القديمة التي لم تُحدَّد ساعاتها بعد تُقرأ من اسمها كما كانت (null إن تعذّر فهمه، نظام باسم مخصص).
 */
export function monthlyAllowanceHours(system: Pick<PermissionSystem, "name"> & Partial<Pick<PermissionSystem, "monthlyCount" | "permissionHours">> | undefined): number | null {
  if (!system) return null;
  if (typeof system.permissionHours === "number") return r2((system.monthlyCount ?? 0) * system.permissionHours);
  const name = latin(system.name);
  const count = countFromName(name);
  if (count === 0) return 0;
  const hours = hoursFromName(name);
  return count === null || hours === null ? null : r2(count * hours);
}

/** عدد ساعات الفترة من وقتين HH:MM (ما بعد منتصف الليل يُحسب لليوم التالي)، أو null إن كان أحدهما ناقصاً أو متساويين. */
export function hoursBetween(from: string, to: string): number | null {
  const m = shiftDurationMinutes(from, to);
  return m === null ? null : r2(m / 60);
}

export interface PermissionCalcInput {
  type: string;
  employeeId: string;
  /** تاريخ الاستئذان YYYY-MM-DD */
  date: string;
  hours: number;
  /** نظام الاستئذان المربوط بالموظف (undefined إن لم يُربط). */
  system: PermissionSystem | undefined;
  /** قيمة الساعة من كارت الموظف، أو null إن لم تُسجَّل. */
  hourlyRate: number | null;
  /** السجلات الحالية (غير المحذوفة). عند التعديل تُستثنى منها السجل المُعدَّل. */
  existing: readonly PermissionRequest[];
  /** وقت إدخال هذا الإذن (يحدد ترتيبه في توزيع الرصيد)؛ الغائب = آخر ما أُدخل. */
  enteredAt?: string;
}

export type PermissionCalc =
  | { ok: true; balanceBefore: number; balanceAfter: number; deduction: number; excess: number; note?: string }
  | { ok: false; error: string };

const cancelled = (status: string) => /إلغاء|ملغ|رفض|مرفوض/.test(status);

/** ساعات الأذونات المستهلكة للموظف في شهر التاريخ (نوع «إذن» غير الملغي). */
export function consumedHours(existing: readonly PermissionRequest[], employeeId: string, date: string): number {
  const month = date.slice(0, 7);
  return r2(existing
    .filter((r) => r.employeeId === employeeId && r.permissionType === TYPE_PERMISSION && r.permissionDate.slice(0, 7) === month && !cancelled(r.status))
    .reduce((sum, r) => sum + r.hours, 0));
}

/** هل الإذن يدخل المرتب؟ المحتسَب غير المرفوض/الملغي، وبعد الموافقة (الطلب المعلّق يحجز الرصيد فقط ولا يُخصم منه المرتب). */
export const isPayrollPermission = (r: Pick<PermissionRequest, "permissionType" | "status">): boolean =>
  isCountedPermission(r) && r.status !== "طلب";

/** هل السجل «إذن» محتسَب (غير ملغي/مرفوض)؟ المأمورية لا تدخل الرصيد. */
export const isCountedPermission = (r: Pick<PermissionRequest, "permissionType" | "status">): boolean =>
  r.permissionType === TYPE_PERMISSION && !cancelled(r.status);

export interface AllocRecord { /** ترتيب الإدخال (ISO). */ enteredAt: string; id?: string; hours: number }
export interface AllocRow { balanceBefore: number; balanceAfter: number; /** ساعات خارج الرصيد. */ excess: number; deduction: number }
export interface Allocation {
  /** بنفس ترتيب المدخلات. */
  rows: AllocRow[];
  /** رصيد الشهر (0 إن كان غير معروف). */
  allowance: number;
  freeUsed: number;
  remaining: number;
  excessHours: number;
  deduction: number;
  /** true = توجد ساعات زائدة ولا توجد قيمة ساعة لاحتساب خصمها. */
  needsRate: boolean;
}

/**
 * يوزّع رصيد الشهر على أذونات موظف واحد في شهر واحد بترتيب الإدخال (enteredAt ثم id ثم الترتيب في المدخلات).
 * الجزء داخل الرصيد مجاني، والزائد فقط يُخصم بقيمة الساعة. دالة خالصة.
 */
export function allocateMonth(records: readonly AllocRecord[], allowance: number | null, hourlyRate: number | null): Allocation {
  // الحساب بالدقائق الصحيحة كي يكون الخصم = (دقائق الزائد ÷ 60) × قيمة الساعة دون تراكم أخطاء التقريب العشري.
  const toMin = (h: number) => Math.max(0, Math.round(h * 60));
  const toHrs = (m: number) => r2(m / 60);
  const capMin = toMin(allowance ?? 0);
  const order = records.map((_, i) => i).sort((a, b) =>
    records[a].enteredAt.localeCompare(records[b].enteredAt) || (records[a].id ?? "").localeCompare(records[b].id ?? "") || a - b);
  const rows: AllocRow[] = new Array(records.length);
  let remMin = capMin, excessMin = 0, deduction = 0, needsRate = false;
  for (const i of order) {
    const minutes = toMin(records[i].hours);
    const covered = Math.min(remMin, minutes);
    const excess = minutes - covered;
    const before = remMin;
    remMin -= covered;
    let ded = 0;
    if (excess > 0) {
      if (hourlyRate === null) needsRate = true; else ded = deductionForMinutes(excess, hourlyRate);
    }
    rows[i] = { balanceBefore: toHrs(before), balanceAfter: toHrs(remMin), excess: toHrs(excess), deduction: ded };
    excessMin += excess;
    deduction = r2(deduction + ded);
  }
  return { rows, allowance: toHrs(capMin), freeUsed: toHrs(capMin - remMin), remaining: toHrs(remMin), excessHours: toHrs(excessMin), deduction, needsRate };
}

/** خصم ساعات زائدة بالدقائق: (الدقائق ÷ 60) × قيمة الساعة. */
export const deductionForMinutes = (minutes: number, hourlyRate: number): number => r2((minutes / 60) * hourlyRate);

/** الساعات الخارجة عن الرصيد في سجل محفوظ؛ للسجلات القديمة بلا excessHours تُشتق من الرصيد قبل/بعد. */
export function storedExcessHours(r: Pick<PermissionRequest, "permissionType" | "hours" | "balanceBefore" | "balanceAfter" | "excessHours" | "deduction">): number {
  if (r.permissionType !== TYPE_PERMISSION) return 0;
  if (typeof r.excessHours === "number") return r.excessHours;
  if (!(r.deduction > 0)) return 0;
  return Math.max(0, r2(r.hours - Math.max(0, r.balanceBefore - r.balanceAfter)));
}

export interface StoredMonthSummary {
  /** رصيد الشهر؛ null = غير معروف (لا نظام مربوط أو اسم مخصص). */
  allowance: number | null;
  freeUsed: number;
  remaining: number;
  totalHours: number;
  excessHours: number;
  deduction: number;
  count: number;
}

/** ملخص شهر موظف من القيم المحفوظة فعلاً في السجلات (نفس ما يُرحَّل للمرتب). */
export function summarizeStoredMonth(records: readonly PermissionRequest[], employeeId: string, month: string, allowance: number | null): StoredMonthSummary {
  const list = records.filter((r) => r.employeeId === employeeId && r.permissionDate.slice(0, 7) === month && isCountedPermission(r));
  const totalHours = r2(list.reduce((a, r) => a + r.hours, 0));
  const excessHours = r2(list.reduce((a, r) => a + storedExcessHours(r), 0));
  const deduction = r2(list.reduce((a, r) => a + r.deduction, 0));
  const freeUsed = r2(Math.max(0, totalHours - excessHours));
  return { allowance, freeUsed, remaining: Math.max(0, r2((allowance ?? 0) - freeUsed)), totalHours, excessHours, deduction, count: list.length };
}

export function calcPermission(i: PermissionCalcInput): PermissionCalc {
  const allowance = monthlyAllowanceHours(i.system);
  const used = consumedHours(i.existing, i.employeeId, i.date);
  // المتاح الآن؛ نظام غير معروف الساعات (أو غير مربوط) = بلا رصيد.
  const remaining = Math.max(0, r2((allowance ?? 0) - used));
  if (i.type !== TYPE_PERMISSION) return { ok: true, balanceBefore: remaining, balanceAfter: remaining, deduction: 0, excess: 0 };

  // أذونات الشهر نفسه + الإذن الجديد (يُرتَّب بترتيب إدخاله؛ الجديد آخراً ما لم يُمرَّر enteredAt).
  const month = i.date.slice(0, 7);
  const prior: AllocRecord[] = i.existing
    .filter((r) => r.employeeId === i.employeeId && r.permissionDate.slice(0, 7) === month && isCountedPermission(r))
    .map((r) => ({ enteredAt: r.enteredAt, id: r.id, hours: r.hours }));
  const a = allocateMonth([...prior, { enteredAt: i.enteredAt ?? "\uffff", id: "\uffff", hours: i.hours }], allowance, i.hourlyRate);
  const mine = a.rows[a.rows.length - 1];
  if (mine.excess > 0 && i.hourlyRate === null) return { ok: false, error: "قيمة الساعة غير مسجلة في كارت الموظف، ولا يمكن حساب خصم الساعات الزائدة عن الرصيد." };
  const note = !i.system ? "لا يوجد نظام استئذان مربوط بالموظف: تُحسب كل الساعات خصماً."
    : allowance === null ? "تعذّر قراءة رصيد الساعات من اسم نظام الاستئذان: تُحسب كل الساعات خصماً." : undefined;
  return { ok: true, balanceBefore: mine.balanceBefore, balanceAfter: mine.balanceAfter, deduction: mine.deduction, excess: mine.excess, note };
}

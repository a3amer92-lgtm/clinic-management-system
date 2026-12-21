/**
 * الإجازات الرسمية (الموارد البشرية ← الإجازات الرسمية).
 *
 * التخزين: نفس طبقة بيانات النظام الحالية (مفتاح يبدأ بـ clinic. فيدخل في النسخ الاحتياطي/الاستعادة).
 * العلاقة: كل إجازة رسمية تحمل قائمة معرّفات الموظفين «المكلّفين بالعمل» في ذلك اليوم (workingEmployeeIds)،
 * ومعرّفات الموظفين هي معرّفات دليل الموظفين الأساسي (employeeDirectory) — لا نسخة مكررة من بياناتهم.
 *
 * قاعدة الأولوية (مصدر واحد للنظام كله، تستهلكه buildMonthDetails ومنها الحضور والرواتب):
 *  - يوم إجازة رسمية مفعّلة + الموظف غير مكلّف بالعمل ← «عطلة رسمية» (لا غياب ولا تأخير ولا خصم).
 *  - يوم إجازة رسمية + الموظف مكلّف بالعمل ← قواعد الحضور والانصراف الطبيعية.
 *  - غير ذلك ← القواعد المعتادة.
 *
 * التكليف بالعمل لا يسجّل حضوراً: هو استثناء من اعتبار اليوم إجازة فقط.
 */
import { listPayrollRuns } from "./payrollRunsStore";
import { roleIdOf } from "./contractPermissions";
import { normalizeArabic } from "../../../shared/utils/normalizeArabic";

export const OFFICIAL_HOLIDAYS_KEY = "clinic.hr.officialHolidays.v1";

export interface OfficialHoliday {
  id: string;
  name: string;
  /** yyyy-mm-dd */
  date: string;
  notes: string;
  /** مفعّلة / غير مفعّلة: غير المفعّلة لا تؤثر على الحضور. */
  active: boolean;
  /** الموظفون المكلّفون بالعمل خلال هذه الإجازة. */
  workingEmployeeIds: string[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** تاريخ تقويمي صالح فعلاً (يرفض 2027-02-30). */
export function isValidIsoDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function normalizeOne(r: unknown): OfficialHoliday | null {
  if (!isRec(r)) return null;
  const id = str(r.id).trim();
  const name = str(r.name).trim();
  const date = str(r.date).slice(0, 10);
  if (!id || !name || !isValidIsoDate(date)) return null;
  const ids = Array.isArray(r.workingEmployeeIds) ? r.workingEmployeeIds.filter((x): x is string => typeof x === "string" && !!x) : [];
  return {
    id, name, date, notes: str(r.notes),
    active: typeof r.active === "boolean" ? r.active : true,
    workingEmployeeIds: [...new Set(ids)],
    createdAt: str(r.createdAt), createdBy: str(r.createdBy), updatedAt: str(r.updatedAt),
  };
}

function readRaw(): { list: OfficialHoliday[]; ok: boolean } {
  try {
    const p = JSON.parse(localStorage.getItem(OFFICIAL_HOLIDAYS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return { list: [], ok: false };
    return { list: p.map(normalizeOne).filter((x): x is OfficialHoliday => x !== null), ok: true };
  } catch {
    return { list: [], ok: false };
  }
}

/** مرتبة بالتاريخ ثم الاسم. قراءة آمنة: التالف يُهمل ولا يُنشأ شيء تلقائياً. */
export function listOfficialHolidays(): OfficialHoliday[] {
  return readRaw().list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "ar"));
}

export function newOfficialHolidayId(existing: readonly { id: string }[] = listOfficialHolidays()): string {
  const base = `oh_${Date.now().toString(36)}`;
  const taken = new Set(existing.map((e) => e.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}

/** صلاحية الإدارة: المدير العام والموارد البشرية فقط (نفس أسلوب صلاحيات عقود العاملين: فحص واجهة على دور المستخدم). */
export function canManageOfficialHolidays(role: string): boolean {
  const id = roleIdOf(role);
  return id === "general-manager" || id === "hr";
}

/** هل في هذا الشهر مسير رواتب معتمد؟ (التعديل بعد الاعتماد ممنوع حمايةً للسجلات المعتمدة). */
export function isPayrollMonthLocked(year: number, month: number): boolean {
  try { return listPayrollRuns().some((r) => r.year === year && r.month === month); } catch { return false; }
}

const monthOf = (date: string) => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) });

export type HolidayResult = { ok: true; saved: OfficialHoliday } | { ok: false; error: string };
export type HolidayDeleteResult = { ok: true } | { ok: false; error: string };
type LockFn = (year: number, month: number) => boolean;

function lockError(date: string): string {
  const { year, month } = monthOf(date);
  return `لا يمكن تعديل إجازة بتاريخ ${date.replace(/-/g, "/")}: يوجد مسير رواتب معتمد لشهر ${month}/${year}.`;
}

/** كتابة القائمة ثم إعادة قراءتها للتأكد من أنها حُفظت فعلاً (لا نجاح كاذب). */
function persist(list: OfficialHoliday[], mustContain?: OfficialHoliday): boolean {
  try {
    localStorage.setItem(OFFICIAL_HOLIDAYS_KEY, JSON.stringify(list));
    const back = readRaw();
    if (!back.ok || back.list.length !== list.length) return false;
    if (mustContain) {
      const got = back.list.find((h) => h.id === mustContain.id);
      return !!got && JSON.stringify(got) === JSON.stringify(mustContain);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * إضافة أو تعديل (حسب وجود المعرّف). يمنع: الاسم/التاريخ الفارغ أو غير الصالح، تكرار نفس الاسم بنفس التاريخ،
 * وتعديل إجازة تقع في شهر له مسير رواتب معتمد. لا يلمس سجلات الحضور ولا الرواتب.
 */
export function saveOfficialHoliday(
  input: Pick<OfficialHoliday, "id" | "name" | "date" | "notes" | "active" | "workingEmployeeIds">,
  by = "", isLocked: LockFn = isPayrollMonthLocked, now: Date = new Date(),
): HolidayResult {
  const name = input.name.trim().replace(/\s+/g, " ");
  const date = input.date.slice(0, 10);
  if (!name) return { ok: false, error: "أدخل اسم الإجازة الرسمية." };
  if (!isValidIsoDate(date)) return { ok: false, error: "أدخل تاريخاً صحيحاً للإجازة." };
  const { list } = readRaw();
  const cur = list.find((h) => h.id === input.id);
  const dup = list.find((h) => h.id !== input.id && h.date === date && normalizeArabic(h.name) === normalizeArabic(name));
  if (dup) return { ok: false, error: `الإجازة «${dup.name}» مسجلة بالفعل بنفس التاريخ.` };
  for (const d of new Set([date, ...(cur ? [cur.date] : [])])) {
    const { year, month } = monthOf(d);
    if (isLocked(year, month)) return { ok: false, error: lockError(d) };
  }
  const at = now.toISOString();
  const saved: OfficialHoliday = {
    id: input.id, name, date, notes: input.notes.trim(), active: input.active,
    workingEmployeeIds: [...new Set(input.workingEmployeeIds.filter(Boolean))],
    createdAt: cur?.createdAt || at, createdBy: cur?.createdBy ?? by, updatedAt: at,
  };
  const next = cur ? list.map((h) => (h.id === saved.id ? saved : h)) : [...list, saved];
  return persist(next, saved) ? { ok: true, saved } : { ok: false, error: "تعذّر الحفظ (مساحة التخزين غير متاحة). لم يتم حفظ الإجازة." };
}

/** حذف إجازة. يزيل أثرها من الحضور من الآن فصاعداً؛ لا يحذف أي سجل حضور، ولا يعمل على شهر له مسير معتمد. */
export function deleteOfficialHoliday(id: string, isLocked: LockFn = isPayrollMonthLocked): HolidayDeleteResult {
  const { list } = readRaw();
  const cur = list.find((h) => h.id === id);
  if (!cur) return { ok: false, error: "الإجازة غير موجودة." };
  const { year, month } = monthOf(cur.date);
  if (isLocked(year, month)) return { ok: false, error: lockError(cur.date) };
  const next = list.filter((h) => h.id !== id);
  return persist(next) && !readRaw().list.some((h) => h.id === id)
    ? { ok: true } : { ok: false, error: "تعذّر الحذف (مساحة التخزين غير متاحة)." };
}

/**
 * التواريخ التي تُعدّ «عطلة رسمية» لهذا الموظف: الإجازات المفعّلة التي لم يُكلَّف فيها بالعمل. (تاريخ ← اسم المناسبة)
 * عند تعدد المناسبات في يوم واحد تُدمج أسماؤها.
 */
export function officialHolidayMapFor(employeeId: string, holidays: readonly OfficialHoliday[] = listOfficialHolidays()): Map<string, string> {
  const map = new Map<string, string>();
  for (const h of holidays) {
    if (!h.active || h.workingEmployeeIds.includes(employeeId)) continue;
    const prev = map.get(h.date);
    map.set(h.date, prev ? `${prev}، ${h.name}` : h.name);
  }
  return map;
}

/**
 * أنظمة الإجازات (الإعدادات ← الموارد البشرية ← أنظمة الإجازات).
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي. لا تُنشأ أي بيانات تلقائياً،
 * ولا يوجد هنا أي احتساب أو تجديد للأرصدة: القيم تُحفظ وتُعرض كما أُدخلت.
 */
const STORAGE_KEY = "clinic.hr.leaveSystems.v1";

/** إعدادات رصيد قديمة: لم تعد تظهر في الشاشة، وتُحفظ كما هي حتى لا تُفقد بيانات مسجّلة. */
export interface LeaveBalanceSettings {
  /** فعال */
  active: boolean;
  /** يوم (من الشهر) */
  day: string;
  /** شهر */
  month: string;
  /** تاريخ آخر تشغيل: YYYY-MM-DD أو "" */
  lastRun: string;
  /** أيام رصيد */
  balanceDays: string;
}

/** نظام إجازات (صف في الجدول). الحقلان code وrenewable لا يظهران في الشاشة وتُحفظ قيمهما. */
export interface HrLeaveSystem {
  id: string;
  /** فعال */
  active: boolean;
  /** كود */
  code: string;
  /** المجدد */
  renewable: boolean;
  /** اسم نظام الإجازات */
  name: string;
  /** رصيد النظام: أيام الإجازة المستحقة سنوياً */
  annualDays: string;
  /** سياسة النظام */
  notes: string;
  balance: LeaveBalanceSettings;
}

export const emptyBalance = (): LeaveBalanceSettings => ({ active: false, day: "", month: "", lastRun: "", balanceDays: "" });

export function newLeaveSystem(id: string): HrLeaveSystem {
  // الصف الجديد فعّال افتراضياً كما في الشاشة المرجعية.
  return { id, active: true, code: "", renewable: false, name: "", annualDays: "", notes: "", balance: emptyBalance() };
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** قراءة آمنة: تتجاهل العناصر التالفة بدل أن تكسر الشاشة. */
export function listLeaveSystems(): HrLeaveSystem[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(p)) return [];
    const out: HrLeaveSystem[] = [];
    for (const r of p as Record<string, unknown>[]) {
      if (!r || typeof r !== "object" || typeof r.id !== "string" || !r.id) continue;
      const b = (r.balance && typeof r.balance === "object" ? r.balance : {}) as Record<string, unknown>;
      out.push({
        id: r.id, active: bool(r.active, true), code: str(r.code), renewable: bool(r.renewable, false),
        name: str(r.name), notes: str(r.notes),
        // البيانات المسجّلة قبل إضافة «رصيد النظام» تأخذ قيمة «أيام رصيد» السابقة.
        annualDays: str(r.annualDays === undefined ? b.balanceDays : r.annualDays),
        balance: { active: bool(b.active, false), day: str(b.day), month: str(b.month), lastRun: str(b.lastRun), balanceDays: str(b.balanceDays) },
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** حفظ القائمة كما هي. يعيد false عند تعذّر التخزين. */
export function saveLeaveSystems(list: HrLeaveSystem[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

/** معرّف جديد لنظام إجازات. */
export const newLeaveSystemId = () => `ls_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

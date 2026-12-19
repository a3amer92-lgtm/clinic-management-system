import type { EmployeeCardData, EmployeeCardLine } from "../types/employeeCard";
import { listShifts } from "./shiftsStore";

/**
 * بيانات كارت الموظف الإضافية، حسب معرّف الموظف.
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي، ولا يلمس مفتاح الموظفين نفسه.
 */
const STORAGE_KEY = "clinic.hr.employeeCards.v1";

/** أسباب جدول الخصومات والاستحقاقات بنفس ترتيب وتسميات التصميم المعتمد. */
export const CARD_LINE_REASONS = [
  "مرتب أساسى", "وردية أولي", "وردية ثانية", "وردية تالتة", "مرتب متغيير", "شيفت اضافى ج اسبوعية",
  "شيفت اضافى ج رسمية", "حوافز", "مكافأت", "بدل اجازة رسمية", "اوفرتايم",
];

/**
 * معرّف ثابت لكل بند مرتبط باسم البند (وليس بموضعه)، فلا يتأثر بإعادة ترتيب CARD_LINE_REASONS.
 * يختلف عمداً عن المعرّفات القديمة (l0..l10) كي لا تُربط بها بالخطأ.
 */
const CARD_LINE_ID_BY_REASON: Record<string, string> = {
  "مرتب أساسى": "line.basicSalary",
  "وردية أولي": "line.shift1",
  "وردية ثانية": "line.shift2",
  "وردية تالتة": "line.shift3",
  "مرتب متغيير": "line.variableSalary",
  "شيفت اضافى ج اسبوعية": "line.extraShiftWeekly",
  "شيفت اضافى ج رسمية": "line.extraShiftOfficial",
  "حوافز": "line.incentives",
  "مكافأت": "line.bonuses",
  "بدل اجازة رسمية": "line.officialLeaveAllowance",
  "اوفرتايم": "line.overtime",
};

/** بنود «بنود إضافية للراتب» بمعرّفاتها الثابتة وبنفس الترتيب (تستخدمها إعدادات الرواتب لاختيار ما يدخل في الراتب). */
export const CARD_LINE_OPTIONS: readonly { id: string; label: string }[] = CARD_LINE_REASONS.map((r) => ({ id: CARD_LINE_ID_BY_REASON[r], label: r }));

/** تطبيع بسيط لنص السبب للمقارنة: إزالة المسافات الزائدة فقط (دون أي دمج لصيغ مختلفة). */
const normReason = (s: unknown): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

function defaultLine(i: number): EmployeeCardLine {
  const reason = CARD_LINE_REASONS[i];
  return { id: CARD_LINE_ID_BY_REASON[reason] ?? `line.${reason}`, reason, amount: "0.00", checked: true };
}

function emptyLines(): EmployeeCardLine[] {
  return CARD_LINE_REASONS.map((_, i) => defaultLine(i));
}

const isLineLike = (x: unknown): x is Partial<EmployeeCardLine> => !!x && typeof x === "object" && !Array.isArray(x);

/**
 * دمج بنود الكارت المحفوظة مع القائمة الحالية.
 * القاعدة: لا يُنقل مبلغ إلى بند إلا بمطابقة مؤكدة:
 *  1) نفس id الثابت الجديد ونفس نص السبب (أو بدون سبب مسجّل)، أو
 *  2) نفس نص السبب تماماً (يغطي الكروت القديمة ذات المعرّفات l0..l10 حتى لو تغيّر ترتيبها).
 * لا يُستخدم id وحده، ولا رقم الصف أبداً. البنود غير المطابقة لا تُعرض، وتُرجَع في unmatched.
 */
function mergeLines(savedLines: unknown): { lines: EmployeeCardLine[]; unmatched: EmployeeCardLine[] } {
  const saved = (Array.isArray(savedLines) ? savedLines : []).filter(isLineLike);
  const used = new Set<number>();
  const lines = CARD_LINE_REASONS.map((_, i) => {
    const base = defaultLine(i);
    const reason = normReason(base.reason);
    let at = saved.findIndex((l, k) => !used.has(k) && l.id === base.id && (l.reason === undefined || normReason(l.reason) === reason));
    if (at < 0) at = saved.findIndex((l, k) => !used.has(k) && normReason(l.reason) === reason);
    if (at < 0) return base;
    used.add(at);
    const m = saved[at];
    return {
      ...base,
      amount: typeof m.amount === "string" ? m.amount : base.amount,
      checked: typeof m.checked === "boolean" ? m.checked : base.checked,
    };
  });
  const unmatched = saved
    .filter((_, k) => !used.has(k))
    .map((l) => ({
      id: typeof l.id === "string" ? l.id : "",
      reason: typeof l.reason === "string" ? l.reason : "",
      amount: typeof l.amount === "string" ? l.amount : "0.00",
      checked: typeof l.checked === "boolean" ? l.checked : true,
    }));
  return { lines, unmatched };
}

/** مبلغ غير صفري = بيانات فعلية تستحق الاحتفاظ بها. */
function hasAmount(l: EmployeeCardLine): boolean {
  const n = parseFloat(l.amount.replace(/,/g, ""));
  return Number.isFinite(n) ? n !== 0 : l.amount.trim() !== "";
}

export function emptyCardData(): EmployeeCardData {
  return {
    code: "", active: true, monthlyName: "", kind: "regular", reportOnly: false,
    attendanceCard: "", fingerCode: "", attendAndLeave: true,
    address: "", mobile: "", birthDate: "", age: "", nationalId: "", nationalIdDate: "",
    qualification: "", qualificationDate: "", misya: "", khariya: "",
    field1: "", field2: "", field3: "", insuranceNumber: "",
    judicialOrder: "",
    workStart: "", workEnd: "", insuranceStart: "", unit: "", unitId: "", section: "", sectionId: "", jobTitle: "", jobTitleId: "",
    parentDept: "", directManager: "", otherWorkplace: "", salaryDue: "", email: "",
    sectionSystem: "", attendanceSystem: "", leaveSystem: "", leaveSystemId: "", permissionSystem: "", permissionSystemId: "", lateSystem: "", lateSystemId: "", dueSystem: "",
    salarySystemId: "", salaryBasis: "", salaryAmount: "0.00", hourlyRate: "",
    shiftValueA: "", shiftValueB: "", shiftValueC: "", shiftRateA: "", shiftRateB: "", shiftRateC: "", shiftA: "", shiftB: "", shiftC: "", monthlyWorkDays: "30", dailyWorkHours: "8",
    factorOfficialLeave: "1.00", factorHoliday: "1.00", maariya: "", deductFromSalary: false,
    insuranceLabelField: "", deductInsurance: false, fixedTimeFactor: "0.00",
    normalLeaveBalance: "0", forcedLeaveBalance: "0", sickDays: "0",
    privateSystemCode: false, group: "", groupAmount: "0.00", receptionRole: "", leaveDays: "0",
    autoLoginMin: "0", loginUser: "", loginPassword: "", dateFrom: "", dateTo: "", spcc: "",
    topMngm: false, siteKeyPerson: false,
    lines: emptyLines(), notes: "",
  };
}

/** طريقة الحساب المقترحة من اسم النظام عند اختياره (تُحفظ مع الموظف). */
export const basisFromName = (name: string): "basic" | "hours" => (/ساع/.test(name) ? "hours" : "basic");

type Store = Record<string, Partial<EmployeeCardData>>;

function readAll(): Store {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as unknown;
    return p && typeof p === "object" && !Array.isArray(p) ? (p as Store) : {};
  } catch {
    return {};
  }
}

/** بيانات كارت موظف (مدموجة مع القيم الافتراضية). */
export function loadCardData(employeeId: string): EmployeeCardData {
  const base = emptyCardData();
  const saved = readAll()[employeeId];
  if (!saved) return base;
  const merged = { ...base, ...saved } as EmployeeCardData;
  // الدمج بمطابقة مؤكدة (id ثابت + السبب، أو نص السبب) وليس برقم الصف.
  const { lines, unmatched } = mergeLines(saved.lines);
  merged.lines = lines;
  // بنود قديمة لم تعد في القائمة: لا تُعرض، لكن مبالغها غير الصفرية تُحفظ ولا تضيع عند الحفظ التالي.
  const keep = [...(Array.isArray(saved.archivedLines) ? saved.archivedLines : []).filter(isLineLike) as EmployeeCardLine[], ...unmatched.filter(hasAmount)];
  const seen = new Set<string>();
  const archived = keep.filter((l) => {
    const key = `${l.id}|${l.reason}|${l.amount}|${l.checked}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (archived.length) merged.archivedLines = archived; else delete merged.archivedLines;
  if (merged.shiftIds) {
    const names = new Map(listShifts().map((s) => [s.id, s.name]));
    [merged.shiftA, merged.shiftB, merged.shiftC] = [merged.shiftA, merged.shiftB, merged.shiftC]
      .map((n, i) => names.get(merged.shiftIds![i]) ?? n);
  }
  return merged;
}

export function saveCardData(employeeId: string, data: EmployeeCardData): boolean {
  const all = readAll();
  const shifts = listShifts();
  all[employeeId] = { ...data, shiftIds: [data.shiftA, data.shiftB, data.shiftC].map((n) => shifts.find((s) => s.name === n)?.id ?? "") };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

/** هل للموظف كارت محفوظ فعلاً؟ (loadCardData تعيد قيماً افتراضية دائماً فلا تصلح لهذا السؤال). قراءة فقط. */
export function hasCardData(employeeId: string): boolean {
  const c = readAll()[employeeId];
  return !!employeeId && Object.prototype.hasOwnProperty.call(readAll(), employeeId) && !!c && typeof c === "object";
}

/** معرّفات الموظفين التي لها كارت محفوظ (مفتاح الكارت = Employee ID دائماً). قراءة فقط. */
export const listCardOwnerIds = (): string[] => Object.keys(readAll());

/** نسخة قراءة فقط من الكروت الخام (للفحص والتدقيق). */
export const readRawCards = (): Record<string, Partial<EmployeeCardData>> => readAll();

export function deleteCardData(employeeId: string): void {
  const all = readAll();
  if (!(employeeId in all)) return;
  delete all[employeeId];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); } catch { /* التخزين غير متاح */ }
}

/** القيم المستخدمة سابقاً في حقل معيّن عبر كل الكروت — مصدر قوائم الاختيار (بدون اختراع قيم). */
export function usedValues(field: keyof EmployeeCardData): string[] {
  const set = new Set<string>();
  for (const c of Object.values(readAll())) {
    const v = c?.[field];
    if (typeof v === "string" && v.trim()) set.add(v.trim());
  }
  return [...set].sort((a, b) => a.localeCompare(b, "ar"));
}

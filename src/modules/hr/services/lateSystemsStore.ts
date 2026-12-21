/**
 * أنظمة التأخير (الإعدادات ← الموارد البشرية): قواعد الشرائح والمعاملات فقط.
 * لا يوجد هنا أي تحويل إلى خصم مالي أو أيام، ولا ربط بالموظفين أو الرواتب.
 * المفتاح يبدأ بـ clinic. ليدخل في النسخ الاحتياطي.
 */
const STORAGE_KEY = "clinic.hr.lateSystems.v1";

/** minutes: الدقائق × المعامل. shift: المعامل = عدد الشيفتات المخصومة. */
export type LateMethod = "minutes" | "shift";

export interface LateFactorRow {
  id: string;
  /** عدد مرات التأخير */
  count: number;
  method: LateMethod;
  grace: number;
  f1: number;
  f2: number;
  f3: number;
  f4: number;
}

export interface LateSystem {
  id: string;
  name: string;
  graceMinutes: number;
  /** حدود تراكمية بالدقائق بعد السماح؛ الرابعة مفتوحة. */
  tier1: number;
  tier2: number;
  tier3: number;
  rows: LateFactorRow[];
}

export const SYSTEM_KEYS = ["name", "graceMinutes", "tier1", "tier2", "tier3"] as const;
const toMethod = (v: unknown): LateMethod => (v === "shift" ? "shift" : "minutes");
export const ROW_KEYS = ["count", "grace", "f1", "f2", "f3", "f4"] as const;
export type Values = Record<string, string>;

export const newLateId = (p: "lt" | "lr") => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** يحوّل الأرقام العربية، ويعيد NaN لأي نص ليس رقماً غير سالب. */
export function parseNumber(v: string): number {
  const s = v.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

export function validateSystem(v: Values, others: LateSystem[]): { error: string } | { data: Omit<LateSystem, "id" | "rows"> } {
  const name = (v.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: "أدخل اسم نظام التأخير." };
  if (others.some((s) => s.name === name)) return { error: "يوجد نظام تأخير آخر بنفس الاسم." };
  const [graceMinutes, tier1, tier2, tier3] = SYSTEM_KEYS.slice(1).map((k) => parseNumber(v[k] ?? ""));
  if (!Number.isInteger(graceMinutes)) return { error: "فترة السماح: أدخل عدداً صحيحاً (صفر أو أكثر)." };
  if (![tier1, tier2, tier3].every((n) => Number.isInteger(n) && n > 0)) return { error: "حدود الشرائح يجب أن تكون أعداداً صحيحة موجبة." };
  if (tier1 >= tier2) return { error: "حد الشريحة الأولى يجب أن يكون أقل من الثانية." };
  if (tier2 >= tier3) return { error: "حد الشريحة الثانية يجب أن يكون أقل من الثالثة." };
  return { data: { name, graceMinutes, tier1, tier2, tier3 } };
}

export function validateRow(v: Values, others: LateFactorRow[]): { error: string } | { data: Omit<LateFactorRow, "id"> } {
  const [count, grace, f1, f2, f3, f4] = ROW_KEYS.map((k) => parseNumber(v[k] ?? ""));
  if (!Number.isInteger(count) || count < 1) return { error: "عدد مرات التأخير: أدخل عدداً صحيحاً من 1 فأكثر." };
  if (others.some((r) => r.count === count)) return { error: `عدد مرات التأخير (${count}) مسجّل من قبل في هذا النظام.` };
  if ([grace, f1, f2, f3, f4].some(Number.isNaN)) return { error: "أدخل كل المعاملات كأرقام غير سالبة (مثل 0 أو 2.5)." };
  return { data: { count, method: toMethod(v.method), grace, f1, f2, f3, f4 } };
}

/** 1) دقائق التأخير المحتسبة بعد السماح. */
export const countedMinutes = (actual: number, grace: number) => Math.max(0, actual - grace);

/** 2) الشريحة: 0 = لا يوجد تأخير محتسب. */
export function tierOf(counted: number, s: Pick<LateSystem, "tier1" | "tier2" | "tier3">): 0 | 1 | 2 | 3 | 4 {
  if (counted <= 0) return 0;
  if (counted <= s.tier1) return 1;
  if (counted <= s.tier2) return 2;
  return counted <= s.tier3 ? 3 : 4;
}

/**
 * 3) وحدات الخصم من صف «عدد مرات التأخير».
 * الشرائح 1–3: الدقائق المحتسبة كلها × معامل الشريحة.
 * الرابعة: (حد الثالثة × معامل الثالثة) + (الزائد عن حد الثالثة × معامل الرابعة).
 * يعيد null إذا لم يوجد صف لهذا العدد (لا يُفترض أي معامل).
 */
export function calcLate(s: LateSystem, actual: number, count: number) {
  const counted = countedMinutes(actual, s.graceMinutes);
  const tier = tierOf(counted, s);
  if (tier === 0) return { counted, tier, method: "minutes" as LateMethod, base: 0, minutes: 0, factor: 0, units: 0 };
  const row = s.rows.find((r) => r.count === count);
  if (!row) return null;
  const factor = [row.f1, row.f2, row.f3, row.f4][tier - 1];
  const method = toMethod(row.method);
  // خصم بالشيفت: معامل الشريحة هو عدد الشيفتات، بلا ضرب في الدقائق وبلا تراكم.
  if (method === "shift") return { counted, tier, method, base: 0, minutes: 0, factor, units: factor };
  /** قيمة الشريحة الثالثة المحتفَظ بها عند تجاوز حدها. */
  const base = tier === 4 ? s.tier3 * row.f3 : 0;
  const minutes = tier === 4 ? counted - s.tier3 : counted;
  return { counted, tier, method, base, minutes, factor, units: base + minutes * factor };
}

/** قراءة آمنة: تتجاهل العناصر التالفة بدل أن تكسر الشاشة. */
export function listLateSystems(): LateSystem[] {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as LateSystem[];
    if (!Array.isArray(p)) return [];
    const nums = (o: object, keys: readonly string[]) => keys.every((k) => Number.isFinite((o as Record<string, unknown>)[k]));
    return p
      .filter((s) => s && typeof s.id === "string" && typeof s.name === "string" && nums(s, SYSTEM_KEYS.slice(1)))
      .map((s) => ({ ...s, rows: (Array.isArray(s.rows) ? s.rows : []).filter((r) => r && typeof r.id === "string" && nums(r, ROW_KEYS)).map((r) => ({ ...r, method: toMethod(r.method) })) }));
  } catch {
    return [];
  }
}

export function saveLateSystems(list: LateSystem[]): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

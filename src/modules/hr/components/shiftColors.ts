import type { HrShiftSystem } from "../types";
import { isShiftColorKey, type ShiftColorKey } from "../services/shiftPalette";

/** ألوان تمييز الشيفتات: اللون ثابت لكل شيفت (حسب ترتيبه في نظام الحضور) في كل الشاشات. */
export interface ShiftColor { card: string; dot: string; chip: string; text: string }

const PALETTE: ShiftColor[] = [
  { card: "bg-primary-50 border-primary-200", dot: "bg-primary-600", chip: "bg-primary-100 text-primary-800", text: "text-primary-900" },
  { card: "bg-indigo-50 border-indigo-200", dot: "bg-indigo-600", chip: "bg-indigo-100 text-indigo-800", text: "text-indigo-900" },
  { card: "bg-amber-50 border-amber-200", dot: "bg-amber-500", chip: "bg-amber-100 text-amber-800", text: "text-amber-900" },
  { card: "bg-rose-50 border-rose-200", dot: "bg-rose-500", chip: "bg-rose-100 text-rose-800", text: "text-rose-900" },
  { card: "bg-sky-50 border-sky-200", dot: "bg-sky-500", chip: "bg-sky-100 text-sky-800", text: "text-sky-900" },
  { card: "bg-violet-50 border-violet-200", dot: "bg-violet-600", chip: "bg-violet-100 text-violet-800", text: "text-violet-900" },
];

export function shiftColor(index: number): ShiftColor {
  return PALETTE[(index < 0 ? 0 : index) % PALETTE.length];
}

/**
 * ألوان الشيفتات في شاشة توزيع شيفتات الموظفين: ثابتة حسب نوع الشيفت (من اسم النظام أو أسماء ورديات أيامه):
 * الصباحي أزرق، النهاري بنفسجي، المسائي برتقالي (والليلي نيلي كي لا يختلط بالثلاثة).
 * غير ذلك يرجع للوحة القديمة (shiftColor) حسب الترتيب.
 * دوال مضافة فقط — shiftColor كما هي فلا تتأثر الشاشات الأخرى.
 */
export type ShiftKind = "morning" | "day" | "evening" | "night";
export interface ShiftTone extends ShiftColor {
  /** كلاسات زر اليوم المحدد. */ on: string;
  /** خلفية هادئة لصف الشيفت، وصفه المحدد (شاشة مواعيد الشيفتات). اختيارية: الألوان القديمة لا تحددها. */
  row?: string; rowSel?: string;
}

/**
 * ألوان مرتبطة بالنظام نفسه (الحقل color) لا باسمه: هادئة وغير مشبعة (درجات 50/100) ليبقى النص واضحاً.
 * الأصناف مكتوبة كاملة لأن Tailwind لا يقرأ الأسماء المركّبة.
 */
const KEY_TONES: Record<ShiftColorKey, ShiftTone> = {
  sky: { card: "bg-sky-50 border-sky-200", dot: "bg-sky-500", chip: "bg-sky-100 text-sky-800", text: "text-sky-900", on: "bg-sky-600 border-sky-600 text-white", row: "bg-sky-50/80 hover:bg-sky-100/70 dark:bg-sky-950/20", rowSel: "bg-sky-100 dark:bg-sky-900/30" },
  amber: { card: "bg-amber-50 border-amber-200", dot: "bg-amber-500", chip: "bg-amber-100 text-amber-800", text: "text-amber-900", on: "bg-amber-600 border-amber-600 text-white", row: "bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/20", rowSel: "bg-amber-100 dark:bg-amber-900/30" },
  emerald: { card: "bg-emerald-50 border-emerald-200", dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-800", text: "text-emerald-900", on: "bg-emerald-600 border-emerald-600 text-white", row: "bg-emerald-50/80 hover:bg-emerald-100/70 dark:bg-emerald-950/20", rowSel: "bg-emerald-100 dark:bg-emerald-900/30" },
  violet: { card: "bg-violet-50 border-violet-200", dot: "bg-violet-500", chip: "bg-violet-100 text-violet-800", text: "text-violet-900", on: "bg-violet-600 border-violet-600 text-white", row: "bg-violet-50/80 hover:bg-violet-100/70 dark:bg-violet-950/20", rowSel: "bg-violet-100 dark:bg-violet-900/30" },
  rose: { card: "bg-rose-50 border-rose-200", dot: "bg-rose-500", chip: "bg-rose-100 text-rose-800", text: "text-rose-900", on: "bg-rose-600 border-rose-600 text-white", row: "bg-rose-50/80 hover:bg-rose-100/70 dark:bg-rose-950/20", rowSel: "bg-rose-100 dark:bg-rose-900/30" },
  teal: { card: "bg-teal-50 border-teal-200", dot: "bg-teal-500", chip: "bg-teal-100 text-teal-800", text: "text-teal-900", on: "bg-teal-600 border-teal-600 text-white", row: "bg-teal-50/80 hover:bg-teal-100/70 dark:bg-teal-950/20", rowSel: "bg-teal-100 dark:bg-teal-900/30" },
  orange: { card: "bg-orange-50 border-orange-200", dot: "bg-orange-500", chip: "bg-orange-100 text-orange-800", text: "text-orange-900", on: "bg-orange-600 border-orange-600 text-white", row: "bg-orange-50/80 hover:bg-orange-100/70 dark:bg-orange-950/20", rowSel: "bg-orange-100 dark:bg-orange-900/30" },
  indigo: { card: "bg-indigo-50 border-indigo-200", dot: "bg-indigo-500", chip: "bg-indigo-100 text-indigo-800", text: "text-indigo-900", on: "bg-indigo-600 border-indigo-600 text-white", row: "bg-indigo-50/80 hover:bg-indigo-100/70 dark:bg-indigo-950/20", rowSel: "bg-indigo-100 dark:bg-indigo-900/30" },
  lime: { card: "bg-lime-50 border-lime-200", dot: "bg-lime-500", chip: "bg-lime-100 text-lime-800", text: "text-lime-900", on: "bg-lime-600 border-lime-600 text-white", row: "bg-lime-50/80 hover:bg-lime-100/70 dark:bg-lime-950/20", rowSel: "bg-lime-100 dark:bg-lime-900/30" },
  fuchsia: { card: "bg-fuchsia-50 border-fuchsia-200", dot: "bg-fuchsia-500", chip: "bg-fuchsia-100 text-fuchsia-800", text: "text-fuchsia-900", on: "bg-fuchsia-600 border-fuchsia-600 text-white", row: "bg-fuchsia-50/80 hover:bg-fuchsia-100/70 dark:bg-fuchsia-950/20", rowSel: "bg-fuchsia-100 dark:bg-fuchsia-900/30" },
  cyan: { card: "bg-cyan-50 border-cyan-200", dot: "bg-cyan-500", chip: "bg-cyan-100 text-cyan-800", text: "text-cyan-900", on: "bg-cyan-600 border-cyan-600 text-white", row: "bg-cyan-50/80 hover:bg-cyan-100/70 dark:bg-cyan-950/20", rowSel: "bg-cyan-100 dark:bg-cyan-900/30" },
  pink: { card: "bg-pink-50 border-pink-200", dot: "bg-pink-500", chip: "bg-pink-100 text-pink-800", text: "text-pink-900", on: "bg-pink-600 border-pink-600 text-white", row: "bg-pink-50/80 hover:bg-pink-100/70 dark:bg-pink-950/20", rowSel: "bg-pink-100 dark:bg-pink-900/30" },
};

const KIND_TONES: Record<ShiftKind, ShiftTone> = {
  morning: { card: "bg-blue-50 border-blue-200", dot: "bg-blue-600", chip: "bg-blue-100 text-blue-800", text: "text-blue-900", on: "bg-blue-600 border-blue-600 text-white" },
  day: { card: "bg-purple-50 border-purple-200", dot: "bg-purple-600", chip: "bg-purple-100 text-purple-800", text: "text-purple-900", on: "bg-purple-600 border-purple-600 text-white" },
  evening: { card: "bg-orange-50 border-orange-200", dot: "bg-orange-600", chip: "bg-orange-100 text-orange-800", text: "text-orange-900", on: "bg-orange-700 border-orange-700 text-white" },
  night: { card: "bg-indigo-50 border-indigo-200", dot: "bg-indigo-600", chip: "bg-indigo-100 text-indigo-800", text: "text-indigo-900", on: "bg-indigo-600 border-indigo-600 text-white" },
};

function kindOfText(t: string): ShiftKind | null {
  const s = t.toLowerCase();
  if (/ليل|سهر|night/.test(s)) return "night";
  if (/صباح|morning/.test(s)) return "morning";
  if (/مسائ|مساء|evening/.test(s)) return "evening";
  if (/نهار|day/.test(s)) return "day";
  return null;
}

export function shiftKind(sys: Pick<HrShiftSystem, "name" | "days">): ShiftKind | null {
  const byName = kindOfText(sys.name);
  if (byName) return byName;
  const counts = new Map<ShiftKind, number>();
  for (const d of sys.days) {
    const k = kindOfText(d.shiftName ?? "");
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * لون النظام: اللون المخزَّن مع النظام (color) أولاً، فهو ثابت في كل الشاشات ومستقل عن الاسم.
 * أنظمة بلا لون محفوظ (كائنات قديمة غير مارّة بالمخزن) ترجع للسلوك السابق حسب النوع/الترتيب.
 */
export function shiftTone(sys: Pick<HrShiftSystem, "name" | "days"> & { color?: string }, fallbackIndex: number): ShiftTone {
  if (isShiftColorKey(sys.color)) return KEY_TONES[sys.color];
  const k = shiftKind(sys);
  if (k) return KIND_TONES[k];
  const c = shiftColor(fallbackIndex);
  return { ...c, on: `${c.dot} border-transparent text-white` };
}

/** ترتيب أعمدة الشيفتات: صباحي ← نهاري ← مسائي ← ليلي ← غير مصنَّف (والترتيب الأصلي عند التساوي). */
const KIND_RANK: Record<ShiftKind, number> = { morning: 0, day: 1, evening: 2, night: 3 };
export function shiftOrderRank(sys: Pick<HrShiftSystem, "name" | "days">): number {
  const k = shiftKind(sys);
  return k ? KIND_RANK[k] : 4;
}

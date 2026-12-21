import type { HrShiftSystem } from "../types";

/**
 * لوحة ألوان تمييز أنظمة الحضور. اللون يُخزَّن مع النظام (الحقل color) فيبقى ثابتاً في كل الشاشات،
 * ولا يعتمد على اسم الشيفت إطلاقاً، فيعمل مع أي اسم يضيفه المستخدم.
 * الترتيب مقصود: الألوان المتجاورة متباعدة في الدرجة كي يسهل التمييز بين أول الأنظمة.
 */
export const SHIFT_COLOR_KEYS = [
  "sky", "amber", "emerald", "violet", "rose", "teal", "orange", "indigo", "lime", "fuchsia", "cyan", "pink",
] as const;
export type ShiftColorKey = (typeof SHIFT_COLOR_KEYS)[number];

export const isShiftColorKey = (v: unknown): v is ShiftColorKey =>
  typeof v === "string" && (SHIFT_COLOR_KEYS as readonly string[]).includes(v);

/** أول لون غير مستخدم؛ وإن استُخدمت كلها فأقلها استخداماً (يتكرر بالترتيب). */
export function nextShiftColor(used: Iterable<string | undefined>): ShiftColorKey {
  const counts = new Map<ShiftColorKey, number>(SHIFT_COLOR_KEYS.map((k) => [k, 0]));
  for (const u of used) if (isShiftColorKey(u)) counts.set(u, (counts.get(u) ?? 0) + 1);
  let best: ShiftColorKey = SHIFT_COLOR_KEYS[0];
  for (const k of SHIFT_COLOR_KEYS) if ((counts.get(k) ?? 0) < (counts.get(best) ?? 0)) best = k;
  return best;
}

/**
 * يمنح كل نظام بلا لون (بيانات قديمة) لوناً تلقائياً بالترتيب دون تغيير ألوان الأنظمة التي لها لون.
 * يعيد المصفوفة نفسها إن لم يلزم تغيير.
 */
export function ensureShiftColors(list: HrShiftSystem[]): HrShiftSystem[] {
  if (list.every((s) => isShiftColorKey(s.color))) return list;
  const used: (string | undefined)[] = list.map((s) => s.color);
  return list.map((s) => {
    if (isShiftColorKey(s.color)) return s;
    const color = nextShiftColor(used);
    used.push(color);
    return { ...s, color };
  });
}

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

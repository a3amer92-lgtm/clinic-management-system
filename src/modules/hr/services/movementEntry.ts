/**
 * منطق الإدخال المباشر لحركات الخصومات والإضافات: قيمة الوحدة (ساعة/شيفت) من كارت الموظف.
 * لا توجد أي قيمة ثابتة هنا؛ كل المبالغ تُقرأ من كارت الموظف كما هي محفوظة.
 */
import type { EmployeeCardData } from "../types/employeeCard";
import type { HrEmployee, HrShiftSystem } from "../types";
import type { MovementKind } from "./movementTypesStore";
import { parseAmount } from "./salaryCalc";

export type UnitType = "hour" | "shift";
export const UNIT_LABEL: Record<UnitType, string> = { hour: "ساعة", shift: "شيفت" };

/** الوحدة المبدئية كما في الشاشة المرجعية: الإضافة بالساعة والخصم بالشيفت. */
export const defaultUnitType = (kind: MovementKind): UnitType => (kind === "addition" ? "hour" : "shift");

export type UnitPrice = { ok: true; value: number } | { ok: false; error: string };

type CardValues = Pick<EmployeeCardData,
  "hourlyRate" | "shiftA" | "shiftB" | "shiftC" | "shiftValueA" | "shiftValueB" | "shiftValueC">;

const positive = (s: string) => { const n = parseAmount(s ?? ""); return n > 0 ? n : null; };

/** فهرس اليوم بترتيب النظام: 0=السبت … 6=الجمعة. */
const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 1) % 7;

/**
 * قيمة الشيفت في الكارت المقابلة لشيفت السطر. الكارت يخزّن اسم «نظام الحضور»، والسطر يخزّن اسم الشيفت داخله،
 * فيُطابق بالترتيب: نظام الموظف المُسند في يوم الحدث، ثم أي شيفت في الكارت يحمل الاسم نفسه.
 * وإن لم يوجد تطابق: تُقبل القيمة فقط إذا كانت كل قيم الشيفت في الكارت متساوية (لا تخمين بين قيم مختلفة).
 */
function shiftPrice(card: CardValues, emp: HrEmployee | undefined, systems: HrShiftSystem[], shift: string, date: string): number | null {
  const wanted = shift.trim();
  const slots = (["A", "B", "C"] as const).map((c) => ({ name: card[`shift${c}`].trim(), value: positive(card[`shiftValue${c}`]) }));
  if (wanted) {
    const day = date ? weekday(date) : -1;
    const assigned = (emp?.shiftAssignments ?? [])
      .filter((a) => a.days.includes(day))
      .map((a) => systems.find((s) => s.id === a.shiftId))
      .find((s) => s?.days.some((d) => d.day === day && d.shiftName.trim() === wanted));
    const byAssignment = assigned && slots.find((s) => s.name === assigned.name.trim());
    if (byAssignment) return byAssignment.value;
    const byName = slots.filter((s) => s.name && (s.name === wanted
      || systems.some((x) => x.name.trim() === s.name && x.days.some((d) => d.shiftName.trim() === wanted))));
    const values = new Set(byName.map((s) => s.value));
    if (values.size === 1) return byName[0].value;
    if (values.size > 1) return null;
  }
  const all = [...new Set(slots.map((s) => s.value).filter((v): v is number => v !== null))];
  return all.length === 1 ? all[0] : null;
}

export function unitPrice(
  unitType: UnitType, card: CardValues, emp: HrEmployee | undefined, systems: HrShiftSystem[], shift: string, date: string,
): UnitPrice {
  if (unitType === "hour") {
    const value = positive(card.hourlyRate);
    return value === null ? { ok: false, error: "قيمة الساعة غير مسجلة في كارت الموظف." } : { ok: true, value };
  }
  const value = shiftPrice(card, emp, systems, shift, date);
  return value === null
    ? { ok: false, error: `قيمة الشيفت${shift ? ` «${shift.trim()}»` : ""} غير مسجلة في كارت الموظف.` }
    : { ok: true, value };
}

/**
 * ربط التأخير بكارت الموظف: نظام التأخير المسجَّل له + مبالغ الساعة والشيفت.
 * يحسب قيمة الخصم فقط ولا يسجّل أي حركة على المرتب (ذلك لمحرك الرواتب).
 */
import { loadCardData } from "./employeeCardStore";
import { calcLate, listLateSystems } from "./lateSystemsStore";
import { parseAmount } from "./salaryCalc";

export interface LateInput {
  employeeId: string;
  /** دقائق التأخير الفعلية قبل السماح. */
  lateMinutes: number;
  /** رقم مرة التأخير (يحدد صف المعاملات). */
  occurrence: number;
  /** الشيفت الذي تأخر فيه. */
  shift: "A" | "B" | "C";
}

export function lateDeduction({ employeeId, lateMinutes, occurrence, shift }: LateInput) {
  const fail = (reason: string) => ({ ok: false as const, reason });
  const card = loadCardData(employeeId);
  const system = listLateSystems().find((s) => (card.lateSystemId ? s.id === card.lateSystemId : s.name === card.lateSystem));
  if (!system) return fail("لا يوجد نظام تأخير مربوط بالموظف.");
  const calc = calcLate(system, lateMinutes, occurrence);
  if (!calc) return fail(`لا يوجد صف معاملات لمرة التأخير رقم ${occurrence}.`);
  if (calc.units === 0) return { ok: true as const, amount: 0, calc };
  if (calc.method === "shift") {
    const value = parseAmount(card[`shiftValue${shift}`]);
    return Number.isNaN(value) ? fail("مبلغ الشيفت غير مسجَّل في كارت الموظف.") : { ok: true as const, amount: calc.units * value, calc };
  }
  // سعر ساعة الشيفت إن وجد، وإلا مبلغ الساعة العام.
  const hourly = parseAmount(card[`shiftRate${shift}`] || card.hourlyRate);
  return Number.isNaN(hourly) ? fail("مبلغ الساعة غير مسجَّل في كارت الموظف.") : { ok: true as const, amount: (calc.units * hourly) / 60, calc };
}

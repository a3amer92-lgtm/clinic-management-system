import { basisFromName } from "./employeeCardStore";
import { SALARY_SYSTEMS_KEY } from "./salarySystemsStore";
import { listShifts } from "./shiftsStore";

/**
 * ترحيل لمرة واحدة: القيم المالية كانت محفوظة على نظام المرتب، فتُنسخ إلى كارت كل موظف مرتبط به،
 * ثم يبقى النظام اسماً فقط. السجلات الأصلية تُحفظ كاملة في مفتاح الأرشيف (يدخل في النسخ الاحتياطي).
 * آمن للتكرار: الكارت الذي له salaryBasis لا يُلمس. يُستدعى عند تشغيل التطبيق (ويشمل استعادة نسخة قديمة).
 */
const CARDS_KEY = "clinic.hr.employeeCards.v1";
const ARCHIVE_KEY = "clinic.hr.salarySystems.legacy.v1";
const FINANCIAL = ["basicAmount", "hourlyRate", "monthlyWorkDays", "dailyWorkHours", "shifts"];

type Row = Record<string, unknown>;
type LegacyShift = { name?: string; rate?: string; shiftId?: string };

const text = (v: unknown) => (typeof v === "string" ? v : "");
/** أرقام عربية → لاتينية حتى تُقرأ في كارت الموظف. */
const latin = (v: unknown) => text(v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/[٬\s]/g, "");

export function migrateSalaryData(): void {
  try {
    const systems = JSON.parse(localStorage.getItem(SALARY_SYSTEMS_KEY) ?? "[]") as Row[];
    const legacy = systems.filter((s) => FINANCIAL.some((k) => k in s));
    if (!legacy.length) return;

    const byId = new Map(legacy.map((s) => [text(s.id), s]));
    const registered = new Map(listShifts().map((s) => [s.id, s.name]));
    const cards = JSON.parse(localStorage.getItem(CARDS_KEY) ?? "{}") as Record<string, Row>;

    for (const card of Object.values(cards)) {
      const sys = byId.get(text(card.salarySystemId));
      if (!sys || card.salaryBasis !== undefined) continue;
      const shifts = (Array.isArray(sys.shifts) ? sys.shifts : []) as LegacyShift[];
      // القيم اليدوية التي كانت مخفية خلف النظام لا تُحذف.
      card.salaryBeforeMigration = Object.fromEntries(
        ["salaryAmount", "shiftA", "shiftB", "shiftC", "monthlyWorkDays", "dailyWorkHours"].map((k) => [k, text(card[k])]),
      );
      card.salaryBasis = basisFromName(text(sys.name));
      card.salaryAmount = latin(sys.basicAmount);
      card.hourlyRate = latin(sys.hourlyRate);
      card.monthlyWorkDays = latin(sys.monthlyWorkDays);
      card.dailyWorkHours = latin(sys.dailyWorkHours);
      card.shiftIds = [0, 1, 2].map((i) => shifts[i]?.shiftId ?? "");
      ["A", "B", "C"].forEach((code, i) => {
        const h = shifts[i];
        card[`shift${code}`] = registered.get(h?.shiftId ?? "") ?? text(h?.name);
        card[`shiftRate${code}`] = Number(latin(h?.rate).replace(/,/g, "")) > 0 ? latin(h?.rate) : "";
      });
    }

    const archive = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? "[]") as unknown[];
    // الأرشيف أولاً: لو فشل أي حفظ تبقى الأنظمة كما هي ويُعاد الترحيل في المرة القادمة.
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify([...archive, { at: new Date().toISOString(), systems: legacy }]));
    localStorage.setItem(CARDS_KEY, JSON.stringify(cards));
    localStorage.setItem(SALARY_SYSTEMS_KEY, JSON.stringify(
      systems.map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !FINANCIAL.includes(k)))),
    ));
  } catch (e) {
    console.error("تعذّر ترحيل بيانات المرتبات", e);
  }
}

import assert from "node:assert/strict";
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types/index.ts";
import { emptyCardData } from "./employeeCardStore.ts";
import { defaultPayrollSettings } from "./payrollSettingsStore.ts";
import { defaultLeaveTypes } from "./leaveTypesStore.ts";
import { buildPayroll, type PayrollSources } from "./payrollData.ts";
import type { OfficialHoliday } from "./officialHolidaysStore.ts";

/** الرواتب تقرأ نفس قاعدة الإجازات الرسمية: لا خصم غياب لغير المكلّف، وخصم طبيعي للمكلّف الغائب. */
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const NOW = new Date(2026, 11, 18, 10, 0, 0);
const shift: HrShiftSystem = {
  id: "sh1", name: "الصباحي", approved: true, autoDirection: false,
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, shiftName: "صباحية", checkIn: "09:00", checkOut: "17:00", checkOutNextDay: false, autoOvertime: false, overtimeFactor: 1 })),
};
const e1: HrEmployee = { id: "e1", name: "موظف", zkCode: "101", createdAt: "", shiftAssignments: [{ shiftId: "sh1", days: [0, 1, 2, 3, 4, 5, 6] }] };
function punches(absent: number[]): AttendanceRecord[] {
  const out: AttendanceRecord[] = [];
  for (let d = 1; d <= 30; d++) {
    if (absent.includes(d)) continue;
    for (const t of ["09:00:00", "17:00:00"]) {
      out.push({ key: `101|${d}|${t}`, zkCode: "101", recordTime: `2026-11-${String(d).padStart(2, "0")}T${t}`, readAt: "", punch: "unknown", deviceLabel: "d", employeeId: "e1", employeeName: null, note: "", isDemo: false });
    }
  }
  return out;
}
const holiday = (working: string[]): OfficialHoliday => ({
  id: "h", name: "عيد", date: "2026-11-10", notes: "", active: true, workingEmployeeIds: working, createdAt: "", createdBy: "", updatedAt: "",
});
function net(holidays: OfficialHoliday[]) {
  const settings = defaultPayrollSettings();
  settings.absenceLate.absence.monthly = { enabled: true, method: "calendarDays" };
  const src: PayrollSources = {
    employees: [e1], cards: { e1: { ...emptyCardData(), salarySystemId: "sal_m", salaryAmount: "6,000.00", monthlyWorkDays: "30", dailyWorkHours: "8" } },
    salarySystems: [{ id: "sal_m", code: "1", name: "اساسى وتأخير", active: true, createdAt: "", updatedAt: "" }],
    shifts: [shift], records: punches([10, 11]), movements: [], movementTypes: [], leaves: [], leaveTypes: defaultLeaveTypes(), lateSystems: [], settings,
    officialHolidays: holidays,
  };
  const r = buildPayroll(src, 2026, 11, NOW).employees[0];
  return { absent: r.attendance.absentDays, net: r.net };
}

assert.deepEqual(net([]), { absent: 2, net: 6000 - 2 * 200 }, "بلا إجازة: يومان غياب");
assert.deepEqual(net([holiday([])]), { absent: 1, net: 6000 - 200 }, "إجازة رسمية للموظف: لا خصم ليوم 10");
assert.deepEqual(net([holiday(["e1"])]), { absent: 2, net: 6000 - 2 * 200 }, "مكلّف بالعمل وغاب: خصم طبيعي");
assert.deepEqual(net([{ ...holiday([]), active: false }]), { absent: 2, net: 6000 - 2 * 200 }, "غير مفعلة: لا أثر");
console.log("officialHolidaysPayroll: ok");

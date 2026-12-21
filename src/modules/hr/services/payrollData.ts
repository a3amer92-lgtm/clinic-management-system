/**
 * تجميع مصادر البيانات الفعلية لمسير الرواتب من المخازن الحالية (قراءة فقط) وتمريرها لمحرك الحساب.
 * لا يُنشئ أي مصدر مكرر: كل شيء يأتي من نفس الدوال التي تستخدمها الشاشات الأخرى.
 * سجلات الحضور التجريبية (isDemo) مستبعدة (loadStoredAttendance تتجاهلها).
 */
import type { AttendanceRecord, HrEmployee, HrShiftSystem } from "../types";
import type { EmployeeCardData } from "../types/employeeCard";
import { loadStoredAttendance } from "./attendanceRecords";
import { buildMonthDetails, computeCoverage, isoLocal } from "./attendanceDetails";
import { listEmployees } from "./employeeDirectory";
import { employeeSchedule } from "./employeeSchedule";
import { loadCardData } from "./employeeCardStore";
import { listShifts } from "./shiftsStore";
import { listSalarySystems, type SalarySystem } from "./salarySystemsStore";
import { listMovements, type HrMovement } from "./movementsStore";
import { listMovementTypes, type MovementType } from "./movementTypesStore";
import { listLeaves, type HrLeave } from "./leavesStore";
import { listPermissionRequests, type PermissionRequest } from "./permissionRequestsStore";
import { loadLeaveTypes, type LeaveTypesConfig } from "./leaveTypesStore";
import { listLateSystems, type LateSystem } from "./lateSystemsStore";
import { loadPayrollSettings, type PayrollSettings } from "./payrollSettingsStore";
import { listPayrollItems, type PayrollItemDef } from "./payrollItemsStore";
import { listOfficialHolidays, officialHolidayMapFor, type OfficialHoliday } from "./officialHolidaysStore";
import { computeEmployeePayroll, type EmployeePayroll } from "./payrollCalc";

export interface PayrollSources {
  employees: HrEmployee[];
  cards: Record<string, EmployeeCardData>;
  salarySystems: SalarySystem[];
  shifts: HrShiftSystem[];
  records: AttendanceRecord[];
  movements: HrMovement[];
  movementTypes: MovementType[];
  leaves: HrLeave[];
  /** الأذونات (المصدر الوحيد: permissionRequestsStore). اختياري لتوافق المصادر القديمة/الاختبارات. */
  permissionRequests?: PermissionRequest[];
  leaveTypes: LeaveTypesConfig;
  lateSystems: LateSystem[];
  settings: PayrollSettings;
  /** تعريفات شاشة «بنود المرتبات» (مصدرها الوحيد؛ لا مخزن مكرر). اختياري لتوافق المصادر القديمة/الاختبارات. */
  payItems?: PayrollItemDef[];
  /** الإجازات الرسمية (المصدر الوحيد: officialHolidaysStore). اختياري لتوافق المصادر القديمة/الاختبارات. */
  officialHolidays?: OfficialHoliday[];
}

/** قراءة كل المصادر من التخزين الحالي (لا كتابة). */
export function loadPayrollSources(): PayrollSources {
  const employees = listEmployees();
  return {
    employees,
    cards: Object.fromEntries(employees.map((e) => [e.id, loadCardData(e.id)])),
    salarySystems: listSalarySystems(),
    shifts: listShifts(),
    records: loadStoredAttendance().filter((r) => !r.isDemo),
    movements: listMovements(),
    movementTypes: listMovementTypes(),
    leaves: listLeaves(),
    permissionRequests: listPermissionRequests(),
    leaveTypes: loadLeaveTypes(),
    lateSystems: listLateSystems(),
    settings: loadPayrollSettings(),
    payItems: listPayrollItems(),
    officialHolidays: listOfficialHolidays(),
  };
}

export interface PayrollResult {
  year: number;
  month: number;
  computedAt: string;
  settings: PayrollSettings;
  employees: EmployeePayroll[];
  /** عدد الموظفين غير النشطين المستبعدين من المسير. */
  excludedInactive: number;
}

/** احتساب مسير شهر (دالة نقية على المصادر الممرَّرة). */
export function buildPayroll(src: PayrollSources, year: number, month: number, now: Date = new Date()): PayrollResult {
  const nowIso = isoLocal(now);
  const coverage = computeCoverage(src.records.map((r) => r.recordTime));
  const active = src.employees.filter((e) => src.cards[e.id]?.active !== false);
  const employees = active.map((emp) => {
    const card = src.cards[emp.id];
    const needsAttendance = card.attendAndLeave !== false;
    const schedule = needsAttendance ? employeeSchedule(emp, src.shifts) : [];
    const punchTimes = src.records.filter((r) => r.employeeId === emp.id).map((r) => r.recordTime);
    const month_ = buildMonthDetails({
      year, month, schedule, punchTimes, coverage, now: nowIso,
      officialHolidays: officialHolidayMapFor(emp.id, src.officialHolidays ?? []),
    });
    const sys = src.salarySystems.find((s) => s.id === card.salarySystemId);
    return computeEmployeePayroll({
      employee: emp, card, salarySystemName: sys ? sys.name : null, month: month_, hasSchedule: schedule.length > 0,
      movements: src.movements.filter((m) => m.employeeId === emp.id),
      leaves: src.leaves.filter((l) => l.employeeId === emp.id),
      permissions: (src.permissionRequests ?? []).filter((r) => r.employeeId === emp.id),
    }, { year, month, settings: src.settings, leaveTypes: src.leaveTypes, lateSystems: src.lateSystems, movementTypes: src.movementTypes, payItems: src.payItems });
  });
  return { year, month, computedAt: nowIso, settings: src.settings, employees, excludedInactive: src.employees.length - active.length };
}

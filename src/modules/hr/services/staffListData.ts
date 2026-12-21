/**
 * تحميل بيانات شاشة «قائمة الموظفين» من مخازن النظام الحالية (قراءة فقط — لا كتابة ولا إنشاء بيانات):
 *  - الموظفون: employeeDirectory (الاسم + كود البصمة).
 *  - الكود، القسم، المسمى، تاريخ التعيين/الانتهاء، التأمين، الفعالية، الراتب: كارت الموظف (employeeCardStore).
 *  - نوع التعاقد: العقد المعتمد الساري في «عقود العاملين» (workerContractsStore).
 *  - الإجازة: الإجازات المعتمدة التي تغطي اليوم (leavesStore).
 * الكروت والعقود والإجازات تُقرأ مرة واحدة لكل التحميل (لا قراءة لكل صف) ليبقى الأداء جيداً مع الأعداد الكبيرة.
 */
import { listEmployees } from "./employeeDirectory";
import { readRawCards } from "./employeeCardStore";
import { listContracts } from "./workerContractsStore";
import { isApproved, listLeaves } from "./leavesStore";
import { listDepartments } from "../../settings/services/organizationStore";
import { listMaster } from "../../settings/services/masterDataStore";
import { todayIso } from "../components/ledgerStyles";
import {
  buildStaffRow, compareStaff, currentContractTypes, employeesOnLeave,
  type CardLike, type StaffRow,
} from "./staffListView";
import type { EmployeeCardData } from "../types/employeeCard";

export interface StaffListData {
  rows: StaffRow[];
  /** خيارات فلتر القسم: الأقسام المسجَّلة + أي قسم مكتوب في كارت موظف. */
  departments: string[];
  /** خيارات فلتر المسمى: المسميات المسجَّلة + أي مسمى مكتوب في كارت موظف. */
  jobTitles: string[];
  /** تاريخ اليوم (yyyy-mm-dd) الذي حُسبت عليه الحالات. */
  today: string;
}

const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");

/** الكارت الخام ← الحقول التي تحتاجها الشاشة، مع القيم الافتراضية نفسها لـ emptyCardData (فعال = true). */
function toCardLike(raw: Partial<EmployeeCardData>): CardLike {
  return {
    code: text(raw.code), section: text(raw.section), jobTitle: text(raw.jobTitle),
    workStart: text(raw.workStart), workEnd: text(raw.workEnd), active: raw.active !== false,
    insuranceStart: text(raw.insuranceStart), insuranceNumber: text(raw.insuranceNumber), salaryAmount: text(raw.salaryAmount),
  };
}

const arSort = (list: Iterable<string>): string[] => [...new Set([...list].map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));

export function loadStaffListData(): StaffListData {
  const today = todayIso();
  const employees = listEmployees();
  const cards = readRawCards();
  const contractTypes = currentContractTypes(listContracts(), today);
  const onLeave = employeesOnLeave(listLeaves().filter((l) => isApproved(l.status)), today);

  const rows = employees.map((e) => {
    const raw = Object.prototype.hasOwnProperty.call(cards, e.id) ? cards[e.id] : null;
    return buildStaffRow({
      id: e.id, name: e.name, zkCode: e.zkCode,
      card: raw && typeof raw === "object" ? toCardLike(raw) : null,
      contractType: contractTypes.get(e.id) ?? "",
      onLeaveToday: onLeave.has(e.id),
    }, today);
  }).sort(compareStaff);

  return {
    rows, today,
    departments: arSort([...listDepartments().map((d) => d.name), ...rows.map((r) => r.department)]),
    jobTitles: arSort([...listMaster("jobTitles").map((t) => t.name), ...rows.map((r) => r.jobTitle)]),
  };
}

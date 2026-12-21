/**
 * البيانات الإضافية لكارت الموظف. لا تغيّر HrEmployee ولا مخزن الموظفين:
 * الاسم وكود ZK والتصنيف وطبيب والشيفتات تبقى في employeeDirectory كما هي،
 * وكل ما عداها يُحفظ في مخزن منفصل مفتاحه معرّف الموظف (employeeProfileStore).
 */

export type EmploymentStatus = "active" | "leave" | "suspended" | "resigned" | "terminated";

export const STATUS_LABEL: Record<EmploymentStatus, string> = {
  active: "على رأس العمل",
  leave: "في إجازة",
  suspended: "موقوف",
  resigned: "مستقيل",
  terminated: "منتهي الخدمة",
};

export const STATUS_TONE: Record<EmploymentStatus, "emerald" | "sky" | "amber" | "slate" | "rose"> = {
  active: "emerald", leave: "sky", suspended: "amber", resigned: "slate", terminated: "rose",
};

export const GENDER_OPTIONS = [{ value: "male", label: "ذكر" }, { value: "female", label: "أنثى" }];
export const MARITAL_OPTIONS = [
  { value: "single", label: "أعزب" }, { value: "married", label: "متزوج" },
  { value: "divorced", label: "مطلق" }, { value: "widowed", label: "أرمل" },
];
export const CONTRACT_OPTIONS = [
  { value: "permanent", label: "دائم" }, { value: "fixed", label: "محدد المدة" },
  { value: "part-time", label: "جزئي" }, { value: "temporary", label: "مؤقت" },
];
export const PAY_METHOD_OPTIONS = [
  { value: "cash", label: "نقداً" }, { value: "bank", label: "تحويل بنكي" }, { value: "wallet", label: "محفظة إلكترونية" },
];
export const LEAVE_KIND_OPTIONS = [
  { value: "annual", label: "سنوية" }, { value: "sick", label: "مرضية" },
  { value: "unpaid", label: "بدون أجر" }, { value: "other", label: "أخرى" },
];
export const LATE_METHOD_OPTIONS = [
  { value: "minutes", label: "بالدقائق" }, { value: "hours", label: "بالساعات" }, { value: "day", label: "بنظام اليوم" },
];

export const optionLabel = (opts: { value: string; label: string }[], v: string): string =>
  opts.find((o) => o.value === v)?.label ?? "";

export type LeaveKind = "annual" | "sick" | "unpaid" | "other";

export interface LeaveRecord {
  id: string;
  kind: LeaveKind;
  /** yyyy-mm-dd */
  from: string;
  to: string;
  days: number;
  note: string;
}

export interface PenaltyRecord {
  id: string;
  type: string;
  /** yyyy-mm-dd */
  date: string;
  amount: number;
  reason: string;
}

export interface ShiftChangeLog {
  id: string;
  /** ISO */
  at: string;
  summary: string;
}

export interface EmployeeProfile {
  // البيانات الأساسية
  nationalId: string;
  birthDate: string;
  gender: string;
  maritalStatus: string;
  address: string;
  phone: string;
  email: string;
  /** صورة مصغّرة (data URL). */
  photo: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;

  // البيانات الوظيفية
  employeeCode: string;
  fileNumber: string;
  hireDate: string;
  startDate: string;
  department: string;
  jobTitle: string;
  grade: string;
  /** معرّف موظف آخر من نفس الدليل. */
  managerId: string;
  contractType: string;
  contractDuration: string;
  contractStart: string;
  contractEnd: string;
  status: EmploymentStatus;

  // الراتب والاستحقاقات
  baseSalary: number;
  allowances: number;
  incentives: number;
  bonuses: number;
  fixedDeductions: number;
  payMethod: string;
  bankName: string;
  bankAccount: string;

  // الحضور والإجازات
  annualLeaveTotal: number;
  sickLeaveTotal: number;
  leaves: LeaveRecord[];
  lateSystem: string;
  graceMinutes: number;
  lateMethod: string;
  lateFactor1: number;
  lateFactor2: number;

  // الجزاءات
  penalties: PenaltyRecord[];

  // الشيفتات (الإسناد نفسه يبقى في HrEmployee.shiftAssignments)
  primaryShiftId: string;
  shiftAssignStart: string;
  shiftAssignEnd: string;
  breakStart: string;
  breakEnd: string;
  shiftLog: ShiftChangeLog[];

  // البصمة والصلاحيات (كود ZK نفسه يبقى في HrEmployee.zkCode)
  biometricActive: boolean;
  username: string;
  userRole: string;

  updatedAt: string;
}

export function emptyProfile(): EmployeeProfile {
  return {
    nationalId: "", birthDate: "", gender: "", maritalStatus: "", address: "", phone: "", email: "", photo: "",
    emergencyName: "", emergencyPhone: "", emergencyRelation: "",
    employeeCode: "", fileNumber: "", hireDate: "", startDate: "", department: "", jobTitle: "", grade: "",
    managerId: "", contractType: "", contractDuration: "", contractStart: "", contractEnd: "", status: "active",
    baseSalary: 0, allowances: 0, incentives: 0, bonuses: 0, fixedDeductions: 0, payMethod: "", bankName: "", bankAccount: "",
    annualLeaveTotal: 0, sickLeaveTotal: 0, leaves: [], lateSystem: "", graceMinutes: 0, lateMethod: "", lateFactor1: 1, lateFactor2: 1,
    penalties: [],
    primaryShiftId: "", shiftAssignStart: "", shiftAssignEnd: "", breakStart: "", breakEnd: "", shiftLog: [],
    biometricActive: true, username: "", userRole: "",
    updatedAt: "",
  };
}

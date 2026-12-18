import type { CalcStatus, EmployeePayroll, LineCategory } from "../../services/payrollCalc";

export const STATUS_TONE: Record<CalcStatus, "emerald" | "amber" | "rose"> = { eligible: "emerald", review: "amber", ineligible: "rose" };

export const catSum = (e: EmployeePayroll, cat: LineCategory): number => e.lines.filter((l) => l.category === cat).reduce((a, l) => a + l.amount, 0);
export const catIssue = (e: EmployeePayroll, cat: LineCategory) => e.issues.find((i) => i.category === cat);

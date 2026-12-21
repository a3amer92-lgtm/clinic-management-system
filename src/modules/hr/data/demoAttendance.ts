import type { AttendanceRecord } from "../types";

/**
 * بيانات تجريبية للعرض فقط (سجلان) — ليست مسحوبة من جهاز فعلي، وأسماؤها وهمية،
 * ومعزولة تماماً عن بيانات التشغيل: isDemo=true ولا يمكن ترحيلها.
 */
export const DEMO_ATTENDANCE: AttendanceRecord[] = [
  {
    key: "demo|900001|2026-12-01T08:02:00", zkCode: "900001", recordTime: "2026-12-01T08:02:00",
    readAt: "2026-12-02T09:00:00", punch: "in", deviceLabel: "جهاز تجريبي",
    employeeId: null, employeeName: "موظف تجريبي (أ)", note: "", isDemo: true,
  },
  {
    key: "demo|900002|2026-12-01T16:31:00", zkCode: "900002", recordTime: "2026-12-01T16:31:00",
    readAt: "2026-12-02T09:00:00", punch: "out", deviceLabel: "جهاز تجريبي",
    employeeId: null, employeeName: "موظف تجريبي (ب)", note: "", isDemo: true,
  },
];

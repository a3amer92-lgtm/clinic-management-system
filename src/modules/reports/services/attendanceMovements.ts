import type { AttendanceRecord, HrEmployee, HrShiftSystem, PunchKind } from "../../hr/types";
import { matchShift } from "../../hr/services/punchDirection";
import { employeeSchedule } from "../../hr/services/employeeSchedule";
import type { ScheduledDay } from "../../hr/types";

export type MovementFilter = "all" | "in" | "out";

export interface MovementReportParams {
  /** yyyy-mm-dd */
  fromDate: string;
  /** HH:mm */
  fromTime: string;
  toDate: string;
  toTime: string;
  /** تصنيف الموظف ("" = الكل). */
  classification: string;
  /** معرّف الموظف ("" = جميع الموظفين). */
  employeeId: string;
  /** تضمين حركات الأطباء. */
  includeDoctors: boolean;
  movement: MovementFilter;
}

export type MovementSource = "device" | "file";

export interface MovementRow {
  key: string;
  employeeId: string;
  name: string;
  classification: string;
  /** yyyy-mm-dd */
  date: string;
  /** HH:mm:ss */
  time: string;
  /** yyyy-mm-ddTHH:mm:ss (للترتيب). */
  recordTime: string;
  shiftName: string;
  punch: PunchKind;
  /** هل نوع الحركة محسوب من شيفت الموظف (وليس من الجهاز). */
  punchFromShift: boolean;
  source: MovementSource;
  /** تفاصيل المصدر (اسم الجهاز أو الملف). */
  sourceDetail: string;
  /** المستخدم الذي سجّل الحركة — غير مخزَّن حالياً مع سجلات البصمة. */
  user: string;
}

export interface MovementReportResult {
  rows: MovementRow[];
  /** حركات داخل الفترة لأكواد غير مرتبطة بموظف (لا تظهر في التقرير). */
  unlinkedInPeriod: number;
}

export const SOURCE_LABEL: Record<MovementSource, string> = {
  device: "البصمة",
  file: "ملف استيراد",
};

export { normalizeArabic } from "../../../shared/utils/normalizeArabic";

/** بناء صفوف التقرير من السجلات المخزنة وفق الفلاتر. دالة نقية (لا تقرأ التخزين). */
export function buildMovementReport(
  records: AttendanceRecord[], employees: HrEmployee[], shifts: HrShiftSystem[], p: MovementReportParams,
): MovementReportResult {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const scheduleOf = new Map<string, ScheduledDay[]>();
  const fromIso = `${p.fromDate}T${p.fromTime || "00:00"}:00`;
  const toIso = `${p.toDate}T${p.toTime || "23:59"}:59`;

  const rows: MovementRow[] = [];
  let unlinkedInPeriod = 0;
  for (const r of records) {
    if (r.recordTime < fromIso || r.recordTime > toIso) continue;
    const emp = r.employeeId ? empById.get(r.employeeId) : undefined;
    if (!emp) { unlinkedInPeriod++; continue; }

    const classification = emp.classification?.trim() ?? "";
    if (p.classification && classification !== p.classification) continue;
    if (p.employeeId && emp.id !== p.employeeId) continue;
    if (!p.includeDoctors && emp.isDoctor) continue;

    let schedule = scheduleOf.get(emp.id);
    if (!schedule) { schedule = employeeSchedule(emp, shifts); scheduleOf.set(emp.id, schedule); }
    const m = matchShift(r.recordTime, schedule);
    const punch: PunchKind = m ? m.kind : r.punch;
    if (p.movement === "in" && punch !== "in") continue;
    if (p.movement === "out" && punch !== "out") continue;

    const isFile = r.key.startsWith("file:");
    rows.push({
      key: r.key,
      employeeId: emp.id,
      name: emp.name,
      classification,
      date: r.recordTime.slice(0, 10),
      time: r.recordTime.slice(11, 19),
      recordTime: r.recordTime,
      shiftName: m?.day.shiftName ?? "",
      punch,
      punchFromShift: !!m,
      source: isFile ? "file" : "device",
      sourceDetail: r.deviceLabel,
      user: "",
    });
  }
  rows.sort((a, b) => a.recordTime.localeCompare(b.recordTime) || a.name.localeCompare(b.name, "ar"));
  return { rows, unlinkedInPeriod };
}

/** عرض فقط: yyyy-mm-dd → d-m-yyyy (مثل 1-3-2026). القيمة المخزنة وترتيب الفرز لا يتغيران. */
export function formatDateDMY(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${Number(d)}-${Number(m)}-${y}` : iso;
}

/** عرض فقط: HH:mm:ss → HH:mm (24 ساعة، بدون ثوانٍ). */
export function formatTimeHM(t: string): string {
  return t.slice(0, 5);
}

export const PUNCH_LABEL: Record<PunchKind, string> = { in: "حضور", out: "انصراف", unknown: "غير محدد" };

/** يمنع تفسير الخلية كمعادلة عند فتح الملف في Excel. */
function csvCell(v: string, guardFormula = false): string {
  let s = v;
  if (guardFormula && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** يحافظ على شكل النص كما هو في Excel (وإلا يحوّل 1-3-2026 و07:30 لتاريخ/وقت بتنسيق الجهاز). */
function csvText(v: string): string {
  return csvCell(`="${v}"`);
}

/** CSV بترميز UTF-8 مع BOM ليفتحه Excel بالعربية صحيحاً. الأعمدة بنفس ترتيب الجدول. */
export function movementsToCsv(rows: MovementRow[]): string {
  const head = ["الاسم", "التاريخ", "الشيفت", "نوع الحركة", "وقت الحركة", "مصدر الحركة", "التصنيف"];
  const lines = [head.map((h) => csvCell(h)).join(",")];
  for (const r of rows) {
    lines.push([
      csvCell(r.name, true), csvText(formatDateDMY(r.date)), csvCell(r.shiftName, true),
      PUNCH_LABEL[r.punch], csvText(formatTimeHM(r.time)), SOURCE_LABEL[r.source], csvCell(r.classification, true),
    ].join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

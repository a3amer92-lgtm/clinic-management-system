import type { AttendanceRecord, MergeSummary, PunchKind, ZkRawRecord } from "../types";
import { findEmployeeByZkCode } from "./employeeDirectory";

/** يحوّل نوع الحركة من الجهاز دون تخمين: القيمة غير المعروفة تبقى كما هي. */
function mapPunch(raw?: string): { punch: PunchKind; punchRaw?: string } {
  if (raw === undefined || raw === "") return { punch: "unknown" };
  const v = raw.trim().toLowerCase();
  if (v === "in" || v === "checkin" || v === "0") return { punch: "in" };
  if (v === "out" || v === "checkout" || v === "1") return { punch: "out" };
  return { punch: "unknown", punchRaw: raw };
}

/**
 * مفتاح منع التكرار: معرّف الحركة من الجهاز إن توفر، وإلا تركيبة
 * (معرّف الجهاز + كود ZK + تاريخ ووقت الحركة).
 */
export function recordKey(deviceId: string, r: ZkRawRecord): string {
  return r.deviceRecordId
    ? `${deviceId}|id:${r.deviceRecordId}`
    : `${deviceId}|${r.zkCode}|${r.recordTime}`;
}

export function toAttendanceRecord(
  raw: ZkRawRecord, deviceId: string, deviceLabel: string, readAt: string,
): AttendanceRecord {
  const emp = findEmployeeByZkCode(raw.zkCode);
  const { punch, punchRaw } = mapPunch(raw.punchType);
  return {
    key: recordKey(deviceId, raw),
    zkCode: raw.zkCode,
    recordTime: raw.recordTime,
    readAt,
    punch,
    punchRaw,
    deviceLabel,
    employeeId: emp?.id ?? null,
    employeeName: emp?.name ?? null,
    note: "",
    isDemo: false,
  };
}

/** يدمج السجلات الجديدة مع الموجودة دون تكرار ودون حذف/استبدال أي سجل موجود (بما فيها ملاحظاته). */
export function mergeRecords(
  existing: AttendanceRecord[], incoming: AttendanceRecord[],
): { merged: AttendanceRecord[]; summary: MergeSummary } {
  const seen = new Set(existing.map((r) => r.key));
  const fresh: AttendanceRecord[] = [];
  let duplicates = 0;
  for (const r of incoming) {
    if (seen.has(r.key)) { duplicates++; continue; }
    seen.add(r.key);
    fresh.push(r);
  }
  return { merged: [...existing, ...fresh], summary: { added: fresh.length, duplicates } };
}

export function formatRecordTime(iso: string): string {
  // yyyy-mm-ddTHH:mm:ss → yyyy/mm/dd HH:mm (كما هو في الجهاز، دون تحويل منطقة زمنية)
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}` : iso;
}

/**
 * يقرأ نص ملف لوجات بصمة (txt/dat/csv) ويستخرج (كود ZK، وقت الحركة) من كل سطر.
 * الصيغة المدعومة: سطر لكل حركة، الكود أول رقم قبل التاريخ، والتاريخ بصيغة
 * yyyy-mm-dd أو yyyy/mm/dd يليه الوقت HH:mm[:ss] — بأي فاصل (Tab/فاصلة/مسافة).
 * هذه هي صيغة ملف attlog.dat المصدَّر من أجهزة ZKTeco. نوع الحركة لا يُخمَّن (يُترك غير محدد).
 */
export function parseAttendanceText(text: string): { records: ZkRawRecord[]; skipped: number } {
  const re = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})[\s|,;T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/;
  const p2 = (v: string) => v.padStart(2, "0");
  const records: ZkRawRecord[] = [];
  let skipped = 0;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = re.exec(line);
    const code = m ? line.slice(0, m.index).split(/[\s,;|]+/).find((t) => /^\d+$/.test(t)) : undefined;
    const month = m ? Number(m[2]) : 0;
    const day = m ? Number(m[3]) : 0;
    if (!m || !code || month < 1 || month > 12 || day < 1 || day > 31 || Number(m[4]) > 23 || Number(m[5]) > 59) {
      skipped++;
      continue;
    }
    records.push({
      zkCode: code,
      recordTime: `${m[1]}-${p2(m[2])}-${p2(m[3])}T${p2(m[4])}:${m[5]}:${p2(m[6] ?? "0")}`,
    });
  }
  return { records, skipped };
}

/** مفتاح تخزين سجلات حضور الموظفين (يبدأ بـ clinic. ليدخل في النسخ الاحتياطي). */
export const ATTENDANCE_STORAGE_KEY = "clinic.hr.attendance.v1";

/** السجلات المحفوظة (الحقيقية فقط) معاد ربطها بدليل الموظفين الحالي — للتقارير. */
export function loadStoredAttendance(): AttendanceRecord[] {
  try {
    const p = JSON.parse(localStorage.getItem(ATTENDANCE_STORAGE_KEY) ?? "null") as { records?: AttendanceRecord[] } | null;
    if (!Array.isArray(p?.records)) return [];
    return p.records.filter((r) => r && !r.isDemo).map((r) => {
      const emp = findEmployeeByZkCode(r.zkCode);
      return { ...r, employeeId: emp?.id ?? null, employeeName: emp?.name ?? null };
    });
  } catch {
    return [];
  }
}

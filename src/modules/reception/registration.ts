import type { ClinicReceptionRecord } from "./types";

/** بيانات تسجيل الاستقبال المعروضة في شريط الشرائح: تاريخ/وقت الدخول والمستخدم المسجِّل. */
type RegLike = Pick<ClinicReceptionRecord, "enteredAt" | "receptionDate" | "receptionTime" | "registeredBy">;

const pad = (n: number) => String(n).padStart(2, "0");

/** «2026/11/22 - 10:35 PM» بتوقيت جهاز العيادة المحلي. يرجع "" لو القيمة غير صالحة. */
export function formatEntryDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} - ${pad(h12)}:${pad(d.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

/** تاريخ الدخول المحفوظ؛ والسجلات القديمة (بلا enteredAt) تُعرض من تاريخ ووقت الاستقبال المسجلين فيها. */
export function entryDateOf(r: RegLike): string {
  return formatEntryDateTime(r.enteredAt ?? `${r.receptionDate}T${r.receptionTime}`) || "—";
}

/** المستخدم الذي سجّل الاستقبال في الأصل؛ والسجلات القديمة التي لم يُحفظ لها مستخدم تُعرض «—». */
export function registeredByOf(r: Pick<RegLike, "registeredBy">): string {
  return r.registeredBy?.trim() || "—";
}

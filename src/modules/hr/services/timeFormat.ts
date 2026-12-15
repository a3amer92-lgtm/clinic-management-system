/**
 * عرض وإدخال الوقت بصيغة 12 ساعة (06:00 PM) مع بقاء المخزَّن «HH:mm» 24 ساعة كما هو.
 * دوال نقية قابلة للاختبار.
 */
export type Period = "AM" | "PM";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const p2 = (n: number) => String(n).padStart(2, "0");

/** «18:00» ← «06:00 PM». فارغ أو غير صالح ← «». */
export function formatTime12(hhmm: string | undefined | null): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m) return "";
  const h = +m[1];
  const min = +m[2];
  if (h > 23 || min > 59) return "";
  return `${p2(h % 12 === 0 ? 12 : h % 12)}:${p2(min)} ${h >= 12 ? "PM" : "AM"}`;
}

/** الفترة (ص/م) لقيمة مخزنة؛ تُستعمل عند كتابة وقت بلا AM/PM. */
export const periodOf = (hhmm: string | undefined | null): Period => {
  const m = /^(\d{1,2}):/.exec(hhmm ?? "");
  return m && +m[1] >= 12 ? "PM" : "AM";
};

/** يحذف أي حرف غير مسموح أثناء الكتابة (أرقام، «:»، مسافة، A/P/M، ص/م) ويوحّد الأرقام العربية. */
export function sanitizeTimeTyping(raw: string): string {
  let s = "";
  for (const ch of raw) {
    const di = ARABIC_DIGITS.indexOf(ch);
    if (di >= 0) s += String(di);
    else if (/[0-9:\s]/.test(ch)) s += ch;
    else if (/[aApPmM]/.test(ch)) s += ch.toUpperCase();
    else if (ch === "ص") s += "AM";
    else if (ch === "م") s += "PM";
  }
  return s.slice(0, 9);
}

/**
 * يحوّل نص المستخدم إلى «HH:mm».
 *  - «06:00 PM» / «6:00pm» / «6 م» / «0600 PM» / «18:00» / «00:30».
 *  - بلا AM/PM: 13–23 و00 تُقبل كـ24 ساعة، و1–12 تأخذ الفترة الحالية للحقل (fallback).
 *  - null = غير صالح (ساعة/دقيقة خارج المدى، أو AM/PM مع ساعة 0 أو أكبر من 12).
 *  - «» = حقل فارغ (يوم بلا شيفت، كما كان سلوك الحقل السابق).
 */
export function parseTimeInput(text: string, fallback: Period = "AM"): string | null {
  const s = sanitizeTimeTyping(text).replace(/\s+/g, " ").trim();
  if (s === "") return "";
  const mer = /\s*(AM|PM|A|P)$/.exec(s);
  const meridiem: Period | null = mer ? (mer[1].startsWith("A") ? "AM" : "PM") : null;
  const body = (mer ? s.slice(0, mer.index) : s).trim();

  let h: number;
  let min: number;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):(\d{2})$/.exec(body))) { h = +m[1]; min = +m[2]; }
  else if ((m = /^(\d{1,2})$/.exec(body))) { h = +m[1]; min = 0; }
  else if ((m = /^(\d{1,2})(\d{2})$/.exec(body)) && body.length >= 3) { h = +m[1]; min = +m[2]; }
  else return null;

  if (min > 59 || h > 23) return null;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    return `${p2(meridiem === "AM" ? h % 12 : (h % 12) + 12)}:${p2(min)}`;
  }
  if (h === 0 || h >= 13) return `${p2(h)}:${p2(min)}`;
  return `${p2(fallback === "AM" ? h % 12 : (h % 12) + 12)}:${p2(min)}`;
}

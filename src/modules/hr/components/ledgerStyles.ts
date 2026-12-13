/**
 * أنماط وأدوات مشتركة بين شاشات الموارد البشرية ذات الجدول والفلاتر
 * (الخصومات والإضافات، الإجازات) لتتطابق الهوية البصرية بينها.
 * أنماط Tailwind فقط — لا CSS عام ولا يتأثر بها أي شاشة أخرى.
 */

export const fieldClass =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 tabular-nums " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
  "dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600";
export const labelClass = "text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap";
export const stepBtn =
  "h-9 w-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-primary-700 " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-slate-400 dark:hover:bg-slate-800";
export const clearBtn =
  "h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 " +
  "hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 " +
  "dark:bg-slate-800 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700";
export const thClass =
  "px-3 py-3 text-sm font-bold text-center text-white bg-blue-900 dark:bg-blue-950 border-x border-blue-800/60 whitespace-nowrap";
export const tdClass = "px-3 py-2.5 text-sm border-x border-slate-200/70 dark:border-slate-700/70 align-middle";

export interface StatusTone { row: string; badge: string; swatch: string }

/** ألوان الحالات المشتركة بين الشاشتين (رفض / إلغاء / طلب). */
export const TONE_REJECT: StatusTone = {
  row: "bg-rose-50 hover:bg-rose-100/70 dark:bg-rose-950/30 dark:hover:bg-rose-950/50",
  badge: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
  swatch: "bg-rose-200 border-rose-400 dark:bg-rose-900 dark:border-rose-700",
};
export const TONE_CANCEL: StatusTone = {
  row: "bg-slate-100 hover:bg-slate-200/70 dark:bg-slate-800/70 dark:hover:bg-slate-800",
  badge: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600",
  swatch: "bg-slate-300 border-slate-400 dark:bg-slate-600 dark:border-slate-500",
};
export const TONE_REQUEST: StatusTone = {
  row: "bg-amber-50 hover:bg-amber-100/70 dark:bg-amber-950/25 dark:hover:bg-amber-950/45",
  badge: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  swatch: "bg-amber-100 border-amber-400 dark:bg-amber-900 dark:border-amber-700",
};

/* ---------- تواريخ ---------- */
export const pad = (n: number) => String(n).padStart(2, "0");
export const dateIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => dateIso(new Date());
export function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return dateIso(new Date(y, m - 1, d + delta));
}

export const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** طباعة محتوى HTML كامل عبر iframe مخفي (نفس أسلوب بقية شاشات HR). */
export function printHtml(html: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  frame.srcdoc = html;
  frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); window.setTimeout(() => frame.remove(), 2000); };
  document.body.appendChild(frame);
}

/** مربع اختيار بلون النظام. */
export const checkClass = "h-[18px] w-[18px] rounded accent-primary-700 cursor-pointer disabled:cursor-default disabled:opacity-40";
/** حقل داخل خلية جدول قابل للتعديل: يبدو كنص عادي ويظهر إطاره عند المرور أو التركيز. */
export const cellInput =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 " +
  "hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 " +
  "disabled:opacity-60 disabled:cursor-not-allowed dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800";

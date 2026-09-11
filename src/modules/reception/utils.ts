export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" });
}

export function genderLabel(gender?: "male" | "female"): string {
  if (!gender) return "—";
  return gender === "male" ? "ذكر" : "أنثى";
}

/** Minutes elapsed between an ISO datetime and now, formatted as "منذ N دقيقة/ساعة". */
export function elapsedSince(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  return `منذ ${hours} ساعة`;
}

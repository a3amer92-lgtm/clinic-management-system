import type { ClinicReceptionRecord, Patient } from "./types";

/**
 * الترقيم التلقائي لشاشة الاستقبال.
 *  - رقم الملف: يبدأ من 1 ويُمنح مرة واحدة فقط عند تسجيل المريض، ثم يبقى ثابتًا.
 *  - كود الزيارة: تسلسل عام لكل الزيارات يبدأ من 1 ولا يتكرر بين أي مريضين.
 * دوال بحتة (بدون حالة) حتى يمكن اختبارها وإعادة استخدامها بأمان.
 */

/** رقم الملف التالي: أصغر رقم موجب غير مستخدم. لا يغيّر ولا يعيد استخدام أي رقم قائم (الأرقام القديمة مثل 10001 تبقى كما هي). */
export function nextFileNumber(patients: ReadonlyArray<Pick<Patient, "fileNumber">>): string {
  const used = new Set<number>();
  for (const p of patients) {
    const n = Number(p.fileNumber);
    if (Number.isInteger(n) && n > 0) used.add(n);
  }
  let n = 1;
  while (used.has(n)) n++;
  return String(n);
}

type VisitLike = Pick<ClinicReceptionRecord, "id" | "visitCode" | "createdAt">;

/**
 * رقم زيارة سجل موجود: المحفوظ كما هو (لا يتغير أبدًا)،
 * أما السجلات القديمة بلا كود فيُحسب ترتيبها بين السجلات القديمة فقط بحسب وقت الإنشاء (1، 2، 3...).
 */
export function visitNoOf(r: VisitLike, all: ReadonlyArray<VisitLike>): string {
  if (r.visitCode) return r.visitCode;
  const legacy = all
    .filter((x) => !x.visitCode)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return String(legacy.findIndex((x) => x.id === r.id) + 1);
}

/** كود الزيارة التالية: تسلسل عام لكل الزيارات (أكبر رقم مستخدم + 1) — لا يتكرر بين أي مريضين. */
export function nextVisitNo(all: ReadonlyArray<VisitLike>): string {
  let max = 0;
  for (const x of all) {
    const n = Number(visitNoOf(x, all));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return String(max + 1);
}

/** الزيارات التي يطابق كودها (تمامًا) الكود المُدخل، الأحدث أولًا. «05» تُعامل كـ «5». */
export function findVisitsByCode<T extends VisitLike>(code: string, all: ReadonlyArray<T>): T[] {
  const raw = code.trim();
  if (!raw) return [];
  const norm = /^\d+$/.test(raw) ? String(Number(raw)) : raw;
  return all
    .filter((x) => { const v = visitNoOf(x, all); return v === raw || v === norm; })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

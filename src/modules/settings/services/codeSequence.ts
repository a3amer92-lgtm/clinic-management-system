/**
 * الترقيم التلقائي لأكواد شاشات الإعدادات: عدّاد مستقل لكل جدول لا يرجع للخلف، فلا يُعاد استخدام كود محذوف.
 * التوليد والحفظ داخل قفل واحد (Web Locks) حتى لا تتكرر الأكواد بين تبويبين.
 */
const counterKey = (table: string) => `clinic.seq.${table}.v1`;

export function withLock<T>(fn: () => T): Promise<T> {
  // navigator.locks متاح على https وlocalhost فقط.
  return navigator.locks ? (navigator.locks.request("clinic.codes", fn) as Promise<T>) : Promise.resolve(fn());
}

const toNumber = (code: string) => {
  const s = code.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
  return /^\d+$/.test(s) ? Number(s) : 0;
};

/** آخر رقم صُرف: الأكبر بين العدّاد المحفوظ وأكواد السجلات الحالية. */
const lastNumber = (table: string, records: { code: string }[]) =>
  records.reduce((max, r) => Math.max(max, toNumber(r.code)), toNumber(localStorage.getItem(counterKey(table)) ?? ""));

/** يُستدعى قبل الحذف حتى يظل كود المحذوف محجوزاً. */
export function reserveCodes(table: string, records: { code: string }[]): void {
  localStorage.setItem(counterKey(table), String(lastNumber(table, records)));
}

export type CommitResult<T, E> = { ok: true; list: T[] } | { ok: false; errors?: E };

/**
 * يدمج الصفوف الجديدة والمعدَّلة فقط مع المحفوظ حالياً (فلا يمسح ما أضيف من تبويب آخر)،
 * ويولّد كوداً لكل سجل بلا كود. كود السجل المحفوظ لا يتغير أبداً.
 */
export function commitWithCodes<T extends { id: string; code: string }, E extends object>(
  table: string,
  changes: { record: T; isNew: boolean }[],
  io: { read: () => T[]; validate: (list: T[]) => E; write: (list: T[]) => boolean },
): Promise<CommitResult<T, E>> {
  return withLock((): CommitResult<T, E> => {
    const stored = io.read();
    const byId = new Map(stored.map((r) => [r.id, r]));
    for (const { record, isNew } of changes) {
      const old = byId.get(record.id);
      if (old || isNew) byId.set(record.id, { ...record, code: old?.code ?? "" });
    }
    let last = lastNumber(table, stored);
    const list = [...byId.values()].map((r) => (r.code.trim() ? r : { ...r, code: String(++last) }));
    const errors = io.validate(list);
    if (Object.keys(errors).length) return { ok: false, errors };
    try { localStorage.setItem(counterKey(table), String(last)); } catch { return { ok: false }; }
    return io.write(list) ? { ok: true, list } : { ok: false };
  });
}

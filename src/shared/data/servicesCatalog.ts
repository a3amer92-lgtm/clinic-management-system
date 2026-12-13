/**
 * دليل الخدمات والأسعار (يُدار من الإعدادات ويُستخدم لاحقًا في اختيار الخدمات بالاستقبال).
 * دوال بحتة بلا حالة حتى يمكن اختبارها وإعادة استخدامها.
 */

export type PriceNature = "fixed" | "open";
export const PRICE_NATURE_LABELS: Record<PriceNature, string> = { fixed: "ثابت", open: "مفتوح" };

/** فئة سعرية (مثل: عميل عادي) — لكل خدمة سعر اختياري لكل فئة. */
export interface PriceCategory { id: string; name: string }

export interface CatalogService {
  id: string;
  /** كود الخدمة (فريد). */
  code: string;
  name: string;
  specialty: string;
  /** التصنيف (مثل: خدمات عيادة، معمل تحاليل). */
  category: string;
  /** السعر الأساسي. */
  basePrice: number;
  vatPct: number;
  priceNature: PriceNature;
  /** كشف / استشارة. */
  isConsultation: boolean;
  egsCode: string;
  /** متاحة / فعالة — غير الفعالة لا تظهر عند اختيار الخدمات. */
  active: boolean;
  /** سعر الخدمة لكل فئة سعرية (غيابه = يُستخدم السعر الأساسي). */
  categoryPrices: Record<string, number>;
  createdAt: string;
}

export type ServiceDraft = Omit<CatalogService, "id" | "createdAt" | "categoryPrices">;

export const EMPTY_DRAFT: ServiceDraft = {
  code: "", name: "", specialty: "", category: "", basePrice: 0, vatPct: 0,
  priceNature: "fixed", isConsultation: false, egsCode: "", active: true,
};

export type ServiceErrors = Partial<Record<"code" | "name" | "basePrice" | "vatPct", string>>;

export function validateService(d: ServiceDraft, all: ReadonlyArray<CatalogService>, editingId?: string): ServiceErrors {
  const e: ServiceErrors = {};
  const code = d.code.trim().toLowerCase();
  if (!d.name.trim()) e.name = "اسم الخدمة مطلوب";
  if (!code) e.code = "كود الخدمة مطلوب";
  else if (all.some((s) => s.id !== editingId && s.code.trim().toLowerCase() === code)) e.code = "كود الخدمة مستخدم من قبل";
  if (!Number.isFinite(d.basePrice) || d.basePrice < 0) e.basePrice = "السعر غير صالح";
  if (!Number.isFinite(d.vatPct) || d.vatPct < 0 || d.vatPct > 100) e.vatPct = "النسبة بين 0 و100";
  return e;
}

/** الكود التالي المقترح: أكبر كود رقمي موجود + 1 (يبدأ من 1). */
export function nextServiceCode(all: ReadonlyArray<Pick<CatalogService, "code">>): string {
  let max = 0;
  for (const s of all) { const n = Number(s.code); if (Number.isInteger(n) && n > max) max = n; }
  return String(max + 1);
}

/** سعر الخدمة لفئة سعرية: سعر الفئة إن وُجد وإلا السعر الأساسي. */
export function priceFor(s: Pick<CatalogService, "basePrice" | "categoryPrices">, categoryId?: string): number {
  const p = categoryId ? s.categoryPrices[categoryId] : undefined;
  return p !== undefined && Number.isFinite(p) ? p : s.basePrice;
}

export function averagePrice(list: ReadonlyArray<Pick<CatalogService, "basePrice">>): number {
  return list.length ? list.reduce((a, s) => a + s.basePrice, 0) / list.length : 0;
}

export const formatMoney = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

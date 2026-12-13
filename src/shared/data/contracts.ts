/**
 * التعاقدات (جهات التعاقد) وقواعد تقسيم المستحق بين المريض وجهة التعاقد.
 * حصة المريض تُحدَّد لكل تعاقد إما بنسبة (%) من المستحق أو بقيمة ثابتة لكل خدمة؛
 * وحصة التعاقد هي الباقي دائمًا (فلا تُحتسب حصة مرتين).
 */
export type ShareType = "percent" | "value";
export const SHARE_TYPE_LABELS: Record<ShareType, string> = { percent: "نسبة %", value: "قيمة" };

export interface Contract {
  id: string;
  name: string;
  active: boolean;
  patientShareType: ShareType;
  /** نسبة (0–100) أو قيمة (≥ 0) حسب النوع. */
  patientShareValue: number;
  createdAt: string;
}

/** لقطة من شروط التعاقد تُحفظ مع الزيارة، فلا تتغير حساباتها لو عُدّل التعاقد لاحقًا. */
export interface ContractTerms {
  id: string;
  name: string;
  patientShareType: ShareType;
  patientShareValue: number;
}

export const termsOf = (c: Pick<Contract, "id" | "name" | "patientShareType" | "patientShareValue">): ContractTerms =>
  ({ id: c.id, name: c.name, patientShareType: c.patientShareType, patientShareValue: c.patientShareValue });

export type ContractErrors = Partial<Record<"name" | "patientShareValue", string>>;

export function validateContract(
  d: Pick<Contract, "name" | "patientShareType" | "patientShareValue">,
  all: ReadonlyArray<Pick<Contract, "id" | "name">>, editingId?: string,
): ContractErrors {
  const e: ContractErrors = {};
  const name = d.name.trim().toLowerCase();
  if (!name) e.name = "اسم التعاقد مطلوب";
  else if (all.some((c) => c.id !== editingId && c.name.trim().toLowerCase() === name)) e.name = "اسم التعاقد مستخدم من قبل";
  const v = d.patientShareValue;
  if (!Number.isFinite(v) || v < 0) e.patientShareValue = "القيمة غير صالحة";
  else if (d.patientShareType === "percent" && v > 100) e.patientShareValue = "النسبة بين 0 و100";
  return e;
}

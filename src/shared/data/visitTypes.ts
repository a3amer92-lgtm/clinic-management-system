export type VisitType = "new" | "followup" | "consultation" | "emergency";

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  new: "كشف جديد",
  followup: "متابعة",
  consultation: "استشارة",
  emergency: "طوارئ",
};

/** Ordered list form, used where Settings needs to render/manage the set. */
export const VISIT_TYPES: { id: VisitType; label: string }[] = (
  Object.entries(VISIT_TYPE_LABELS) as [VisitType, string][]
).map(([id, label]) => ({ id, label }));

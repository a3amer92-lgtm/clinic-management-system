/**
 * ربط شاشة «الخصومات والإضافات» ببنود «بنود إضافية للرواتب».
 *
 * المصدر الوحيد لتعريف البنود هو payrollItemsStore (PayrollItemDef). هذا الملف لا يخزّن شيئاً ولا يحتفظ بنسخة من البنود:
 * يقرأ التعريفات لحظة الاستخدام، فيظهر أي تعديل (الاسم/النوع/التفعيل/النطاق) فوراً دون مزامنة.
 *  - القسم (إضافة/خصم) يُشتق من خاصية النوع المحفوظة (earning → addition، deduction → deduction)، لا من الاسم.
 *  - البند يظهر فقط إن كان فعّالاً و«خصم وإضافة» مفعّلة في تعريفه.
 *  - الحركات القديمة (بلا itemId) لا تُرحَّل ولا تُربط بالاسم؛ تبقى كما سُجّلت.
 */
import type { PayrollItemDef, PayrollItemKind } from "./payrollItemsStore";
import type { HrMovement } from "./movementsStore";
import type { MovementKind } from "./movementTypesStore";

export const movementKindOfItem = (kind: PayrollItemKind): MovementKind => (kind === "deduction" ? "deduction" : "addition");

export interface MovementItemOption { item: PayrollItemDef; kind: MovementKind }

/** يصلح البند لحركة جديدة: فعّال و«خصم وإضافة» مفعّلة في تعريفه (الشرطان معاً، وتُقرآن من التعريف مباشرة). */
export const isMovementItem = (i: Pick<PayrollItemDef, "active" | "addAndDeduct">) => i.active && i.addAndDeduct;

/** البنود المعروضة عند تسجيل حركة جديدة، بلا تكرار. التصنيف تلقائي من نوع البند. */
export function itemsForNewMovement(items: PayrollItemDef[]): MovementItemOption[] {
  const seen = new Set<string>();
  const out: MovementItemOption[] = [];
  for (const item of items) {
    if (!isMovementItem(item) || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({ item, kind: movementKindOfItem(item.kind) });
  }
  return out;
}

export type ItemCheck = { ok: true; item: PayrollItemDef } | { ok: false; error: string };

/** التحقق عند حفظ حركة جديدة (أو تغيير بندها): معرَّف في بنود المرتبات، فعّال، ومحدد للخصم والإضافة. */
export function checkItemForMovement(items: PayrollItemDef[], itemId: string | undefined): ItemCheck {
  if (!itemId) return { ok: false, error: "اختر بنداً معرَّفاً في شاشة «بنود المرتبات»." };
  const item = items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "هذا البند غير معرَّف في شاشة «بنود المرتبات»." };
  if (!item.active) return { ok: false, error: `البند «${item.name}» غير فعال.` };
  if (!item.addAndDeduct) return { ok: false, error: `البند «${item.name}» غير محدد للاستخدام في الخصومات والإضافات.` };
  return { ok: true, item };
}

/** الحقول التي تُحفظ في الحركة من البند: لقطة الاسم والتصنيف مع مرجع ثابت لمعرّفه وكوده. */
export const movementFieldsFromItem = (item: PayrollItemDef): Pick<HrMovement, "type" | "kind" | "itemId" | "itemCode"> =>
  ({ type: item.name, kind: movementKindOfItem(item.kind), itemId: item.id, itemCode: item.code });

/**
 * فحص قراءة فقط لسلامة الربط التاريخي (لا يكتب ولا يغيّر شيئاً):
 *  - linked: حركات لها itemId يطابق بنداً موجوداً.
 *  - orphaned: لها itemId لكن البند لم يعد موجوداً (تبقى الحركة كما هي).
 *  - historical: حركات قديمة بلا itemId (لا تُرحَّل).
 *  - nameMatchable: من القديمة، ما يطابق اسمها بنداً واحداً بالضبط بنفس التصنيف (مرشّحة لترحيل يدوي موثَّق، لا آلي).
 *  - nameAmbiguous: من القديمة، ما يطابق اسمها أكثر من بند (لا يُرحَّل أبداً بالاسم).
 */
export function auditMovementLinks(movements: HrMovement[], items: PayrollItemDef[]) {
  const ids = new Set(items.map((i) => i.id));
  const r = { linked: 0, orphaned: 0, historical: 0, nameMatchable: 0, nameAmbiguous: 0 };
  for (const m of movements) {
    if (m.itemId) { if (ids.has(m.itemId)) r.linked++; else r.orphaned++; continue; }
    r.historical++;
    const hits = items.filter((i) => i.name === m.type && (!m.kind || movementKindOfItem(i.kind) === m.kind));
    if (hits.length === 1) r.nameMatchable++; else if (hits.length > 1) r.nameAmbiguous++;
  }
  return r;
}

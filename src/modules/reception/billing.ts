import type { CatalogService } from "../../shared/data/servicesCatalog";
import { priceFor } from "../../shared/data/servicesCatalog";
import type { ContractTerms } from "../../shared/data/contracts";
import type { VisitPayment, VisitServiceLine } from "./types";

/**
 * الحساب المالي للزيارة — دوال بحتة (بلا حالة).
 *  إجمالي الخدمات = Σ سعر × كمية        الخصم = Σ خصم السطر (لا يزيد عن إجمالي السطر)
 *  الصافي = الإجمالي − الخصم            الضريبة = الصافي × VAT%
 *  المستحق = الصافي + الضريبة           حصة المريض/التعاقد = تقسيم المستحق حسب شروط التعاقد
 *  المسدد = Σ الدفعات                   المتبقي على المريض = حصة المريض − المسدد
 * حصة التعاقد = المستحق − حصة المريض دائمًا، فلا تُحتسب مرتين ولا تدخل في متبقي المريض.
 */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineCalc {
  gross: number; discount: number; net: number; vat: number; due: number;
  patientShare: number; contractShare: number;
}

export function calcLine(l: Pick<VisitServiceLine, "price" | "qty" | "discount" | "vatPct">, terms: ContractTerms | null | undefined): LineCalc {
  const gross = round2(Math.max(0, l.price) * Math.max(0, l.qty));
  const discount = round2(Math.min(Math.max(0, l.discount), gross));
  const net = round2(gross - discount);
  const vat = round2(net * Math.max(0, l.vatPct) / 100);
  const due = round2(net + vat);
  let patientShare = due;
  if (terms) {
    patientShare = terms.patientShareType === "percent"
      ? round2(due * Math.min(100, Math.max(0, terms.patientShareValue)) / 100)
      : Math.min(due, round2(Math.max(0, terms.patientShareValue)));
  }
  return { gross, discount, net, vat, due, patientShare, contractShare: round2(due - patientShare) };
}

export interface Totals {
  gross: number; discount: number; net: number; vat: number; due: number;
  patientShare: number; contractShare: number; paid: number; remaining: number;
}

export function calcTotals(lines: ReadonlyArray<VisitServiceLine>, payments: ReadonlyArray<VisitPayment>, terms: ContractTerms | null | undefined): Totals {
  const t = { gross: 0, discount: 0, net: 0, vat: 0, due: 0, patientShare: 0, contractShare: 0 };
  for (const l of lines) {
    const c = calcLine(l, terms);
    t.gross += c.gross; t.discount += c.discount; t.net += c.net; t.vat += c.vat; t.due += c.due;
    t.patientShare += c.patientShare; t.contractShare += c.contractShare;
  }
  const paid = round2(payments.reduce((a, p) => a + p.amount, 0));
  const patientShare = round2(t.patientShare);
  return {
    gross: round2(t.gross), discount: round2(t.discount), net: round2(t.net), vat: round2(t.vat), due: round2(t.due),
    patientShare, contractShare: round2(t.contractShare), paid, remaining: round2(Math.max(0, patientShare - paid)),
  };
}

/** توزيع المسدد على أسطر الخدمات بالترتيب (لعمود «المسدد» في الجدول). */
export function allocatePaid(lines: ReadonlyArray<VisitServiceLine>, terms: ContractTerms | null | undefined, paid: number): number[] {
  let left = paid;
  return lines.map((l) => {
    const share = calcLine(l, terms).patientShare;
    const part = round2(Math.min(share, Math.max(0, left)));
    left = round2(left - part);
    return part;
  });
}

/** سطر جديد من الدليل (لقطة): السعر حسب الفئة السعرية للزيارة. */
export function lineFromService(s: CatalogService, priceCategoryId?: string): VisitServiceLine {
  return {
    id: `ln_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    serviceId: s.id, code: s.code, name: s.name,
    price: priceFor(s, priceCategoryId), qty: 1, discount: 0, vatPct: s.vatPct, priceNature: s.priceNature,
  };
}

/** إضافة خدمة: لو موجودة بالفعل تزيد كميتها بدل تكرار السطر. */
export function addService(lines: ReadonlyArray<VisitServiceLine>, s: CatalogService, priceCategoryId?: string): VisitServiceLine[] {
  const i = lines.findIndex((l) => l.serviceId === s.id);
  if (i < 0) return [...lines, lineFromService(s, priceCategoryId)];
  return lines.map((l, k) => (k === i ? { ...l, qty: l.qty + 1 } : l));
}

/** هل الدفعات المسجلة ما زالت ≤ حصة المريض بعد التغيير؟ (لا يُسمح بتغيير يجعل المسدد أكبر من المستحق). */
export function paymentsStillCovered(lines: ReadonlyArray<VisitServiceLine>, payments: ReadonlyArray<VisitPayment>, terms: ContractTerms | null | undefined): boolean {
  const t = calcTotals(lines, payments, terms);
  return t.paid <= t.patientShare + 0.001;
}

/** رسالة خطأ لو مبلغ السداد غير صالح (أكبر من المتبقي أو غير موجب)، وإلا null. */
export function validatePayment(amount: number, totals: Pick<Totals, "remaining">): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return "أدخل مبلغًا صحيحًا أكبر من صفر";
  if (amount > totals.remaining + 0.001) return "المبلغ أكبر من المتبقي على المريض";
  return null;
}

/** الزيارة مسددة بالكامل (لها مستحق على المريض وتم سداده). */
export const isSettled = (t: Pick<Totals, "patientShare" | "remaining">) => t.patientShare > 0 && t.remaining === 0;

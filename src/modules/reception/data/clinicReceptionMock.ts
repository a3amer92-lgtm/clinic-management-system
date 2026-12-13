/**
 * بيانات تجريبية لعرض تصميم شاشة استقبال العيادات فقط (الخدمات، السدادات،
 * الحركة). لا توجد لها بعد جداول أو API — استبدلها بالبيانات الفعلية عند الربط.
 */

export interface ServiceLine {
  code: string;
  name: string;
  price: string;
  qty: string;
  total: string;
  deferredAmount: string;
  deferredPct: string;
  cash: string;
  cashDiscount: string;
  vat: string;
  paid: string;
  approval: string;
  icd10: string;
}

export interface PaymentLine {
  date: string;
  user: string;
  clinicNo: string;
  internalNo: string;
  serial: string;
  cashier: string;
  movement: string;
  paymentMethod: string;
  amount: string;
  collectionDate: string;
  visaType: string;
  documentNo: string;
  patientStatus: string;
}

export interface TimelineEntry {
  time: string;
  text: string;
  tone?: "paid" | "sent" | "last";
}

export const MOCK_SERVICES: ServiceLine[] = [
  {
    code: "154", name: "كشف اخصائي", price: "385.00", qty: "1", total: "385.00",
    deferredAmount: "0.00", deferredPct: "0.00", cash: "385.00", cashDiscount: "0.00",
    vat: "0.00", paid: "385.00", approval: "", icd10: "",
  },
];

export const MOCK_PAYMENTS: PaymentLine[] = [
  {
    date: "2026/09/01 01:09", user: "esraa m", clinicNo: "810659", internalNo: "-", serial: "24369",
    cashier: "اسراء مصطفى", movement: "قبض", paymentMethod: "نقدي", amount: "385.00",
    collectionDate: "-", visaType: "-", documentNo: "-", patientStatus: "-",
  },
];

export const MOCK_TIMELINE: TimelineEntry[] = [
  { time: "10:30", text: "تم تسجيل الخدمة" },
  { time: "10:35", text: "تم السداد", tone: "paid" },
  { time: "10:40", text: "تم إرسال الخدمة", tone: "sent" },
  { time: "10:45", text: "مكتمل", tone: "last" },
];

import {
  Users, Stethoscope, CalendarCheck, Syringe, FlaskConical, DollarSign,
  TrendingDown, Boxes, AlertTriangle, type LucideIcon,
} from "lucide-react";

export interface StatCard {
  label: string;
  value: string;
  delta: string;
  up: boolean;
  icon: LucideIcon;
}

export const STAT_CARDS: StatCard[] = [
  { label: "إجمالي المرضى", value: "12,480", delta: "+3.2%", up: true, icon: Users },
  { label: "زيارات اليوم", value: "186", delta: "+8 عن أمس", up: true, icon: Stethoscope },
  { label: "المواعيد اليوم", value: "42", delta: "6 متبقية", up: true, icon: CalendarCheck },
  { label: "العمليات", value: "5", delta: "اليوم", up: true, icon: Syringe },
  { label: "التحاليل", value: "63", delta: "قيد المعالجة", up: true, icon: FlaskConical },
  { label: "الإيرادات", value: "184,200 ج.م", delta: "+5.1%", up: true, icon: DollarSign },
  { label: "المصروفات", value: "52,900 ج.م", delta: "-1.4%", up: false, icon: TrendingDown },
  { label: "المخزون", value: "1,204 صنف", delta: "18 وشيك النفاد", up: false, icon: Boxes },
  { label: "التنبيهات", value: "7", delta: "تحتاج مراجعة", up: false, icon: AlertTriangle },
];

export const APPOINTMENTS_DATA = [
  { day: "السبت", value: 32 }, { day: "الأحد", value: 41 }, { day: "الاثنين", value: 38 },
  { day: "الثلاثاء", value: 45 }, { day: "الأربعاء", value: 39 }, { day: "الخميس", value: 50 },
  { day: "الجمعة", value: 27 },
];

export const REVENUE_DATA = [
  { month: "أبريل", value: 132 }, { month: "مايو", value: 148 }, { month: "يونيو", value: 141 },
  { month: "يوليو", value: 165 }, { month: "أغسطس", value: 172 }, { month: "سبتمبر", value: 184 },
];

export const PATIENT_MIX = [
  { name: "عيادات خارجية", value: 58 },
  { name: "حجوزات عمليات", value: 14 },
  { name: "متابعة دورية", value: 20 },
  { name: "طوارئ", value: 8 },
];

export const PIE_COLORS = ["#2554C7", "#0ea5e9", "#86A6F0", "#94a3b8"];

export const ACTIVITIES = [
  { text: "تم تسجيل مريض جديد — أحمد سامي", time: "منذ 6 دقائق" },
  { text: "تم إصدار فاتورة رقم 20481", time: "منذ 22 دقيقة" },
  { text: "نتيجة تحليل جاهزة للمراجعة — عينة #7742", time: "منذ 40 دقيقة" },
  { text: "تم حجز عملية جديدة في غرفة 2", time: "منذ ساعة" },
  { text: "تحديث بيانات موظف — قسم التمريض", time: "منذ ساعتين" },
];

export const NOTIFICATIONS = [
  { text: "18 صنفًا اقتربوا من الحد الأدنى للمخزون", tone: "warning" as const },
  { text: "3 فواتير متأخرة السداد", tone: "warning" as const },
  { text: "تم استكمال جدول عمليات الغد", tone: "info" as const },
];

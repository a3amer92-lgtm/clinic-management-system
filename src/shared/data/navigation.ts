import {
  LayoutDashboard, Settings, ClipboardList, FlaskConical, Syringe, Package,
  Users2, UserCog, Wallet, BarChart3,
} from "lucide-react";
import type { NavModule } from "../types/navigation";

/**
 * Single source of truth for the sidebar navigation AND the generated routes.
 * Add a screen here and it automatically appears in the sidebar and gets a
 * working route rendering the shared UnderDevelopment placeholder, until the
 * module owner replaces it with a real page.
 */
export const MODULES: NavModule[] = [
  { id: "dashboard", label: "لوحة التحكم", icon: LayoutDashboard, screens: [] },
  {
    id: "settings", label: "الإعدادات", icon: Settings,
    screens: [
      { id: "general", label: "الإعدادات العامة" },
      {
        id: "users", label: "المستخدمون", children: [
          { id: "list", label: "قائمة المستخدمين" },
          { id: "add", label: "إضافة مستخدم" },
          { id: "edit", label: "تعديل مستخدم" },
          { id: "details", label: "تفاصيل المستخدم" },
        ]
      },
      {
        id: "roles", label: "الأدوار والصلاحيات", children: [
          { id: "roles", label: "الأدوار" },
          { id: "permissions", label: "الصلاحيات" },
        ]
      },
      {
        id: "system", label: "إعدادات النظام", children: [
          { id: "general", label: "الإعدادات العامة" },
          { id: "language", label: "اللغة" },
          { id: "theme", label: "المظهر" },
          { id: "notifications", label: "الإشعارات" },
        ]
      },
      { id: "appointments", label: "إعدادات المواعيد" },
      { id: "invoices", label: "إعدادات الفواتير" },
      { id: "printing", label: "إعدادات الطباعة" },
    ]
  },
  {
    id: "reception", label: "الاستقبال", icon: ClipboardList,
    screens: [
      { id: "home", label: "لوحة تحكم الاستقبال" },
      {
        id: "patients", label: "المرضى", children: [
          { id: "list", label: "قائمة المرضى" },
          { id: "add", label: "إضافة مريض" },
          { id: "file", label: "ملف المريض" },
        ]
      },
      { id: "visit", label: "تسجيل زيارة" },
      {
        id: "appointments", label: "المواعيد", children: [
          { id: "book", label: "حجز موعد" },
          { id: "schedule", label: "جدول المواعيد" },
        ]
      },
      { id: "checkin", label: "تسجيل الوصول" },
      { id: "queue", label: "قائمة الانتظار" },
      { id: "referrals", label: "الإحالات" },
      { id: "insurance", label: "التأمين" },
      { id: "invoices", label: "الفواتير" },
      { id: "payments", label: "المدفوعات" },
    ]
  },
  {
    id: "laboratory", label: "المعمل", icon: FlaskConical,
    screens: [
      { id: "home", label: "لوحة تحكم المعمل" },
      {
        id: "requests", label: "طلبات التحاليل", children: [
          { id: "new", label: "طلب تحليل جديد" },
          { id: "list", label: "قائمة التحاليل" },
        ]
      },
      { id: "types", label: "أنواع التحاليل" },
      {
        id: "samples", label: "عينات المرضى", children: [
          { id: "register", label: "تسجيل العينة" },
        ]
      },
      {
        id: "results", label: "نتائج التحاليل", children: [
          { id: "enter", label: "إدخال نتيجة" },
          { id: "review", label: "مراجعة النتائج" },
          { id: "print", label: "طباعة النتائج" },
        ]
      },
      { id: "reports", label: "تقارير المعمل" },
    ]
  },
  {
    id: "operations", label: "العمليات", icon: Syringe,
    screens: [
      { id: "home", label: "لوحة تحكم العمليات" },
      { id: "list", label: "قائمة العمليات" },
      { id: "book", label: "حجز عملية" },
      { id: "schedule", label: "جدول العمليات" },
      { id: "rooms", label: "غرف العمليات" },
      { id: "surgeons", label: "الأطباء والجراحون" },
      { id: "team", label: "طاقم العملية" },
      { id: "details", label: "بيانات العملية" },
      { id: "supplies", label: "المستلزمات المستخدمة" },
      { id: "status", label: "حالة العملية" },
      { id: "followup", label: "متابعة ما بعد العملية" },
      { id: "reports", label: "تقارير العمليات" },
    ]
  },
  {
    id: "inventory", label: "المخازن", icon: Package,
    screens: [
      { id: "home", label: "لوحة تحكم المخازن" },
      {
        id: "items", label: "الأصناف", children: [
          { id: "categories", label: "تصنيفات الأصناف" },
          { id: "units", label: "الوحدات" },
        ]
      },
      { id: "suppliers", label: "الموردون" },
      { id: "balances", label: "أرصدة المخزون" },
      {
        id: "purchasing", label: "المشتريات", children: [
          { id: "receipt", label: "إذن استلام" },
          { id: "issue", label: "إذن صرف" },
          { id: "transfer", label: "التحويل بين المخازن" },
        ]
      },
      { id: "stocktake", label: "الجرد" },
      { id: "minlevel", label: "الحد الأدنى للمخزون" },
      { id: "expired", label: "الأصناف المنتهية" },
      { id: "movement", label: "حركة صنف" },
      { id: "reports", label: "تقارير المخزون" },
    ]
  },
  {
    id: "crm", label: "CRM", icon: Users2,
    screens: [
      { id: "home", label: "لوحة تحكم CRM" },
      { id: "customers", label: "العملاء / المرضى" },
      { id: "leads", label: "العملاء المحتملون" },
      { id: "followups", label: "المتابعات" },
      { id: "calls", label: "المكالمات" },
      { id: "tasks", label: "المهام" },
      { id: "campaigns", label: "الحملات" },
      { id: "messages", label: "الرسائل" },
      { id: "complaints", label: "الشكاوى" },
      { id: "feedback", label: "آراء العملاء" },
      { id: "history", label: "سجل العميل" },
    ]
  },
  {
    id: "hr", label: "الموارد البشرية", icon: UserCog,
    screens: [
      { id: "home", label: "لوحة تحكم الموارد البشرية" },
      {
        id: "employees", label: "الموظفون", children: [
          { id: "add", label: "إضافة موظف" },
          { id: "file", label: "ملف الموظف" },
        ]
      },
      { id: "departments", label: "الأقسام" },
      { id: "jobs", label: "الوظائف" },
      { id: "attendance", label: "الحضور والانصراف" },
      {
        id: "leaves", label: "الإجازات", children: [
          { id: "requests", label: "طلبات الإجازات" },
        ]
      },
      {
        id: "payroll", label: "الرواتب", children: [
          { id: "allowances", label: "البدلات" },
          { id: "deductions", label: "الخصومات" },
        ]
      },
      { id: "contracts", label: "العقود" },
      { id: "evaluation", label: "تقييم الموظفين" },
      { id: "documents", label: "المستندات" },
      { id: "reports", label: "تقارير الموارد البشرية" },
    ]
  },
  {
    id: "cashier", label: "النقدية", icon: Wallet,
    screens: [
      { id: "home", label: "لوحة تحكم النقدية" },
      {
        id: "vaults", label: "الخزائن", children: [
          { id: "open", label: "فتح الخزينة" },
          { id: "close", label: "إغلاق الخزينة" },
        ]
      },
      { id: "receipts", label: "المقبوضات" },
      { id: "payments", label: "المدفوعات" },
      { id: "expenses", label: "المصروفات" },
      { id: "revenues", label: "الإيرادات" },
      { id: "transfers", label: "التحويلات" },
      { id: "entries", label: "القيود النقدية" },
      { id: "movement", label: "حركة الخزينة" },
      { id: "reconciliation", label: "تسوية الخزينة" },
    ]
  },
  {
    id: "reports", label: "التقارير", icon: BarChart3,
    screens: [
      { id: "home", label: "لوحة تحكم التقارير" },
      { id: "patients", label: "تقارير المرضى" },
      {
        id: "reception", label: "تقارير الاستقبال", children: [
          { id: "visits", label: "تقارير الزيارات" },
          { id: "appointments", label: "تقارير المواعيد" },
        ]
      },
      { id: "laboratory", label: "تقارير المعمل" },
      { id: "operations", label: "تقارير العمليات" },
      { id: "inventory", label: "تقارير المخزون" },
      { id: "crm", label: "تقارير CRM" },
      { id: "hr", label: "تقارير الموارد البشرية" },
      {
        id: "financial", label: "التقارير المالية", children: [
          { id: "revenue", label: "تقارير الإيرادات" },
          { id: "expense", label: "تقارير المصروفات" },
          { id: "cash", label: "تقارير الخزينة" },
        ]
      },
    ]
  },
];

export function findModule(moduleId: string) {
  return MODULES.find((m) => m.id === moduleId);
}

import {
  FlaskConical, Boxes, TrendingUp, TrendingDown, UserPlus, PhoneCall,
  Megaphone, MessageSquareWarning, Users, CalendarCheck2, ClipboardList,
  FileWarning, Banknote, Receipt, Wallet as WalletIcon, FileBarChart,
  type LucideIcon,
} from "lucide-react";

export interface ModuleSummaryCard {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: "teal" | "sky" | "amber" | "rose";
}

/**
 * Static/illustrative mock numbers for modules that don't have a built-out
 * data layer yet (Laboratory, Inventory, CRM, HR, Cashier, Reports) — same
 * spirit as the dashboard's original global STAT_CARDS. Reception and
 * Operations sections are computed live from ReceptionDataContext instead
 * (see DashboardPage), since that module's mock data already exists.
 */
export const LABORATORY_CARDS: ModuleSummaryCard[] = [
  { label: "طلبات التحاليل", value: 24, icon: FlaskConical, tone: "sky" },
  { label: "التحاليل قيد التنفيذ", value: 11, icon: FlaskConical, tone: "amber" },
  { label: "التحاليل المكتملة", value: 63, icon: FlaskConical, tone: "teal" },
  { label: "نتائج تحتاج مراجعة", value: 5, icon: FileWarning, tone: "rose" },
];

export const INVENTORY_CARDS: ModuleSummaryCard[] = [
  { label: "إجمالي الأصناف", value: "1,204", icon: Boxes, tone: "teal" },
  { label: "أصناف منخفضة المخزون", value: 18, icon: TrendingDown, tone: "amber" },
  { label: "أصناف نافدة", value: 4, icon: FileWarning, tone: "rose" },
  { label: "مشتريات هذا الأسبوع", value: 9, icon: Boxes, tone: "sky" },
];

export const CRM_CARDS: ModuleSummaryCard[] = [
  { label: "عملاء جدد هذا الشهر", value: 32, icon: UserPlus, tone: "teal" },
  { label: "متابعات اليوم", value: 14, icon: PhoneCall, tone: "sky" },
  { label: "حملات نشطة", value: 3, icon: Megaphone, tone: "amber" },
  { label: "شكاوى مفتوحة", value: 2, icon: MessageSquareWarning, tone: "rose" },
];

export const HR_CARDS: ModuleSummaryCard[] = [
  { label: "إجمالي الموظفين", value: 86, icon: Users, tone: "teal" },
  { label: "حضور اليوم", value: "79", icon: CalendarCheck2, tone: "sky" },
  { label: "طلبات إجازة", value: 6, icon: ClipboardList, tone: "amber" },
  { label: "تقييمات مستحقة", value: 3, icon: FileWarning, tone: "rose" },
];

export const CASHIER_CARDS: ModuleSummaryCard[] = [
  { label: "إيرادات اليوم", value: "18,400 ج.م", icon: Banknote, tone: "teal" },
  { label: "مصروفات اليوم", value: "4,250 ج.م", icon: Receipt, tone: "amber" },
  { label: "صافي اليوم", value: "14,150 ج.م", icon: TrendingUp, tone: "sky" },
  { label: "معاملات اليوم", value: 47, icon: WalletIcon, tone: "teal" },
];

export const REPORTS_CARDS: ModuleSummaryCard[] = [
  { label: "تقارير هذا الشهر", value: 12, icon: FileBarChart, tone: "sky" },
  { label: "آخر تحديث للتقارير المالية", value: "اليوم", icon: FileBarChart, tone: "teal" },
];

export const SETTINGS_QUICK_LINKS: { label: string; path: string }[] = [
  { label: "الإعدادات العامة", path: "/settings/general" },
  { label: "الأطباء والتخصصات", path: "/settings/doctors" },
  { label: "إدارة المواعيد", path: "/settings/appointments" },
  { label: "أنواع الزيارات", path: "/settings/visit-types" },
  { label: "أوقات العمل", path: "/settings/working-hours" },
];

import {
  ArrowLeftRight, BadgeCheck, BedDouble, BookOpen, Briefcase, Building2, CalendarCheck, CalendarClock,
  CalendarDays, CalendarPlus, CalendarRange, ClipboardList, Clock, Coins, Contact, DatabaseBackup,
  DoorOpen, FileBarChart, Fingerprint, Globe, HandCoins, IdCard, KeyRound, Map, MapPin, Network, Palette,
  Bell, Printer, Receipt, Search, ShieldCheck, Stethoscope, Tags, Umbrella, UserPlus, Users, Wallet, type LucideIcon,
} from "lucide-react";
import { createElement } from "react";
import { findModule } from "../data/navigation";

/** أيقونة كل شاشة حسب مسارها؛ أي شاشة غير مذكورة تأخذ أيقونة الموديول الخاص بها. */
const SCREEN_ICONS: Record<string, LucideIcon> = {
  "/settings/users": Users,
  "/settings/users/permissions": ShieldCheck,
  "/settings/roles": ShieldCheck,
  "/settings/doctors": Stethoscope,
  "/settings/appointments/list": CalendarDays,
  "/settings/appointments/settings": CalendarClock,
  "/settings/visit-types": ClipboardList,
  "/settings/services": Tags,
  "/settings/contracts": BookOpen,
  "/settings/working-hours": Clock,
  "/settings/hr/shifts": CalendarClock,
  "/settings/hr/employees": CalendarRange,
  "/settings/hr/add-employee": UserPlus,
  "/settings/hr/employee-card": IdCard,
  "/settings/hr/salary-items": ClipboardList,
  "/settings/hr/salary-systems": Coins,
  "/settings/hr/payroll-settings": Wallet,
  "/settings/hr/leave-systems": Umbrella,
  "/settings/hr/leave-types": Umbrella,
  "/settings/hr/leaves": Umbrella,
  "/settings/hr/late-systems": Clock,
  "/settings/hr/permission-systems": KeyRound,
  "/settings/org-structure/departments": Network,
  "/settings/org-structure/units": Building2,
  "/settings/org-structure/job-titles": Briefcase,
  "/settings/org-structure/branches": Building2,
  "/settings/org-structure/rooms": DoorOpen,
  "/settings/master-data/governorates": Map,
  "/settings/master-data/areas": MapPin,
  "/settings/master-data/nationalities": Globe,
  "/settings/system/language": Globe,
  "/settings/system/theme": Palette,
  "/settings/system/notifications": Bell,
  "/settings/invoices": Receipt,
  "/settings/printing": Printer,
  "/settings/backup": DatabaseBackup,
  "/reception/clinic-reception": Contact,
  "/reception/surgery-reception": BedDouble,
  "/reception/book-appointment": CalendarPlus,
  "/reception/search": Search,
  "/hr/employee-attendance": Fingerprint,
  "/hr/attendance/details": CalendarCheck,
  "/hr/deductions-additions": HandCoins,
  "/cashier/transfers": ArrowLeftRight,
  "/reports/hr/attendance-movements": FileBarChart,
};

function screenIcon(pathname: string): LucideIcon {
  const path = pathname.replace(/\/+$/, "");
  return SCREEN_ICONS[path] ?? findModule(path.split("/")[1])?.icon ?? BadgeCheck;
}

/** عنوان الشاشة المفتوحة في الشريط العلوي (الشكل الموحّد لكل الشاشات). */
export default function ScreenTitle({ title, pathname }: { title: string; pathname: string }) {
  return (
    <div className="inline-flex min-w-0 max-w-full min-h-8 items-center justify-center gap-2 rounded-full bg-primary-100/70 dark:bg-primary-950/50 ps-1 pe-4 py-0.5 shadow-[0_1px_4px_rgba(37,84,199,0.08)]">
      {/* بين 1024 و1279px المساحة ضيقة، فتُخفى الأيقونة حتى لا يُقص الاسم */}
      <span className="flex w-[22px] h-[22px] shrink-0 items-center justify-center rounded-full bg-white/70 dark:bg-primary-900 lg:max-xl:hidden">
        {createElement(screenIcon(pathname), { "aria-hidden": true, className: "w-3.5 h-3.5 text-primary-700 dark:text-primary-300" })}
      </span>
      <h1
        data-testid="screen-title"
        dir="auto"
        aria-live="polite"
        className="min-w-0 text-center text-[15px] lg:max-xl:text-sm font-bold leading-tight line-clamp-2 text-[#14307a] dark:text-primary-200"
      >
        {title}
      </h1>
    </div>
  );
}

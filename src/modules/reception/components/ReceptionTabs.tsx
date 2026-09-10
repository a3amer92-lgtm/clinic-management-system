import { NavLink, useLocation } from "react-router-dom";
import { LayoutGrid, Users, CalendarClock, ListOrdered } from "lucide-react";

const TABS = [
  { to: "/reception/home", label: "نظرة عامة", icon: LayoutGrid, match: "home" },
  { to: "/reception/patients/list", label: "المرضى", icon: Users, match: "patients" },
  { to: "/reception/appointments/schedule", label: "المواعيد", icon: CalendarClock, match: "appointments" },
  { to: "/reception/queue", label: "قائمة الانتظار", icon: ListOrdered, match: "queue" },
];

/**
 * Secondary, in-page navigation scoped to the Reception module only. Visually
 * distinct from the app's main TopNav (pill tabs inside the content area,
 * not a bar spanning the header) so it never competes with it.
 */
export default function ReceptionTabs() {
  const { pathname } = useLocation();

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mb-1">
      {TABS.map((tab) => {
        const isActive = pathname.includes(`/reception/${tab.match}`);
        const Icon = tab.icon;
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition-colors
              ${isActive ? "bg-teal-700 text-white font-medium" : "bg-white border border-slate-200 text-slate-600 font-medium hover:border-teal-200 hover:text-teal-700"}`}
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            {tab.label}
          </NavLink>
        );
      })}
    </div>
  );
}

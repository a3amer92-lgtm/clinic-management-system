import { UserPlus, CalendarPlus, Search, UserCheck, ListPlus } from "lucide-react";

interface QuickActionsProps {
  onAddPatient: () => void;
  onBookAppointment: () => void;
  onSearchPatient: () => void;
  onCheckIn: () => void;
  onAddToQueue: () => void;
}

const ACTION_STYLE = "flex flex-col items-center justify-center gap-2 bg-white border border-slate-200 rounded-2xl py-4 px-3 text-center hover:border-primary-300 hover:bg-primary-50/40 transition-colors";
const ICON_STYLE = "w-10 h-10 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center";

export default function QuickActions({
  onAddPatient, onBookAppointment, onSearchPatient, onCheckIn, onAddToQueue,
}: QuickActionsProps) {
  const actions = [
    { label: "تسجيل مريض جديد", icon: UserPlus, onClick: onAddPatient },
    { label: "حجز موعد", icon: CalendarPlus, onClick: onBookAppointment },
    { label: "البحث عن مريض", icon: Search, onClick: onSearchPatient },
    { label: "تسجيل وصول", icon: UserCheck, onClick: onCheckIn },
    { label: "إضافة لقائمة الانتظار", icon: ListPlus, onClick: onAddToQueue },
  ];

  return (
    <div>
      <h2 className="font-semibold text-slate-800 mb-3">إجراءات سريعة</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {actions.map((a) => (
          <button key={a.label} onClick={a.onClick} className={ACTION_STYLE}>
            <span className={ICON_STYLE}>
              <a.icon className="w-5 h-5" strokeWidth={1.75} />
            </span>
            <span className="text-xs font-medium text-slate-700 leading-tight">{a.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
} from "recharts";
import { useNavigate } from "react-router-dom";
import {
  Users, CalendarCheck, Clock3, UserCheck2, CalendarPlus, CalendarClock,
  Syringe, CheckCircle2,
} from "lucide-react";
import { useAuth } from "../../../auth/AuthContext";
import { useReceptionData } from "../../reception/context/ReceptionDataContext";
import { findModule } from "../../../shared/data/navigation";
import ModuleSection from "../components/ModuleSection";
import MiniStatCard from "../components/MiniStatCard";
import { Button, Card } from "../../../shared/ui";
import {
  LABORATORY_CARDS, INVENTORY_CARDS, CRM_CARDS, HR_CARDS, CASHIER_CARDS,
  REPORTS_CARDS, SETTINGS_QUICK_LINKS,
} from "../data/moduleSections";
import { APPOINTMENTS_DATA, REVENUE_DATA, PATIENT_MIX, PIE_COLORS, ACTIVITIES, NOTIFICATIONS } from "../data/mockData";

const TODAY = new Date().toISOString().slice(0, 10);

function moduleIcon(id: string) {
  return findModule(id)!.icon;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { appointments, clinicReceptions, surgeryReceptions } = useReceptionData();

  const todaysAppointments = appointments.filter((a) => a.date === TODAY);
  const bookingsMadeToday = appointments.filter((a) => a.createdAt.startsWith(TODAY));
  const todaysClinicReceptions = clinicReceptions.filter((r) => r.receptionDate === TODAY);
  const receptionCards = [
    { label: "مرضى اليوم", value: todaysClinicReceptions.length, icon: Users, tone: "teal" as const },
    { label: "المواعيد اليوم", value: todaysAppointments.length, icon: CalendarCheck, tone: "sky" as const },
    { label: "المرضى المنتظرون", value: todaysClinicReceptions.filter((r) => r.status === "waiting").length, icon: Clock3, tone: "amber" as const },
    { label: "حالات الوصول", value: todaysClinicReceptions.filter((r) => r.status !== "new").length, icon: UserCheck2, tone: "teal" as const },
    { label: "حجوزات اليوم", value: bookingsMadeToday.length, icon: CalendarPlus, tone: "sky" as const },
  ];

  const todaysSurgeries = surgeryReceptions.filter((r) => r.surgeryDate === TODAY);
  const operationsCards = [
    { label: "العمليات المجدولة", value: surgeryReceptions.filter((r) => r.status === "scheduled").length, icon: CalendarClock, tone: "sky" as const },
    { label: "عمليات اليوم", value: todaysSurgeries.length, icon: Syringe, tone: "teal" as const },
    {
      label: "المرضى المنتظرون للعملية",
      value: surgeryReceptions.filter((r) => ["arrived", "preparing", "readyForSurgery"].includes(r.status)).length,
      icon: Clock3, tone: "amber" as const,
    },
    { label: "العمليات المكتملة", value: surgeryReceptions.filter((r) => r.status === "completed").length, icon: CheckCircle2, tone: "teal" as const },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page-title text-slate-800 dark:text-slate-100">مرحبًا، {user?.name}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">لوحة التحكم الرئيسية — نظرة شاملة على كل أقسام النظام في مكان واحد</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">آخر الأنشطة</h2>
          <ul className="flex flex-col gap-3">
            {ACTIVITIES.map((a, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-primary-600 mt-2 shrink-0" />
                <span className="flex-1 text-slate-600 dark:text-slate-300">
                  {a.text}
                  <span className="block text-xs text-slate-400 dark:text-slate-500 mt-0.5">{a.time}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">التنبيهات</h2>
          <ul className="flex flex-col gap-2">
            {NOTIFICATIONS.map((n, i) => (
              <li
                key={i}
                className={`text-xs rounded-lg px-3 py-2 ${
                  n.tone === "warning"
                    ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400"
                    : "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400"
                }`}
              >
                {n.text}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ModuleSection title="الاستقبال" icon={moduleIcon("reception")} viewAllPath="/reception">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {receptionCards.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">المواعيد خلال الأسبوع</h3>
              <span className="text-xs text-slate-400 dark:text-slate-500">آخر 7 أيام</span>
            </div>
            <div className="h-52" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={APPOINTMENTS_DATA}>
                  <CartesianGrid strokeDasharray="3 3" className="text-slate-200 dark:text-slate-700" stroke="currentColor" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(148, 163, 184, 0.1)" }}
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid var(--color-slate-700)",
                      fontSize: 12,
                      background: "var(--color-slate-900)",
                      color: "var(--color-slate-100)",
                    }}
                  />
                  <Bar dataKey="value" fill="#2554C7" radius={[6, 6, 0, 0]} barSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">توزيع المرضى</h3>
            <div className="h-40" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={PATIENT_MIX} dataKey="value" nameKey="name" innerRadius={38} outerRadius={60} paddingAngle={3}>
                    {PATIENT_MIX.map((entry, i) => <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid var(--color-slate-700)",
                      fontSize: 12,
                      background: "var(--color-slate-900)",
                      color: "var(--color-slate-100)",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2">
              {PATIENT_MIX.map((p, i) => (
                <span key={p.name} className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="w-2 h-2 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      </ModuleSection>

      <ModuleSection title="المعمل" icon={moduleIcon("laboratory")} viewAllPath="/laboratory">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {LABORATORY_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="العمليات" icon={moduleIcon("operations")} viewAllPath="/operations">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {operationsCards.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="المخازن" icon={moduleIcon("inventory")} viewAllPath="/inventory">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {INVENTORY_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="CRM" icon={moduleIcon("crm")} viewAllPath="/crm">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {CRM_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="الموارد البشرية" icon={moduleIcon("hr")} viewAllPath="/hr">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {HR_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="النقدية" icon={moduleIcon("cashier")} viewAllPath="/cashier">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {CASHIER_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">الإيرادات الشهرية</h3>
            <span className="text-xs text-slate-400 dark:text-slate-500">آخر 6 أشهر — بالآلاف</span>
          </div>
          <div className="h-48" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={REVENUE_DATA}>
                <CartesianGrid strokeDasharray="3 3" className="text-slate-200 dark:text-slate-700" stroke="currentColor" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid var(--color-slate-700)",
                    fontSize: 12,
                    background: "var(--color-slate-900)",
                    color: "var(--color-slate-100)",
                  }}
                />
                <Line type="monotone" dataKey="value" stroke="#0369a1" strokeWidth={2.5} dot={{ r: 4, fill: "#0369a1" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </ModuleSection>

      <ModuleSection title="التقارير" icon={moduleIcon("reports")} viewAllPath="/reports">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {REPORTS_CARDS.map((c) => <MiniStatCard key={c.label} {...c} />)}
        </div>
      </ModuleSection>

      <ModuleSection title="الإعدادات" icon={moduleIcon("settings")} viewAllPath="/settings" defaultOpen={false}>
        <div className="flex flex-wrap gap-2">
          {SETTINGS_QUICK_LINKS.map((l) => (
            <Button
              key={l.path}
              variant="outline"
              size="sm"
              onClick={() => navigate(l.path)}
            >
              {l.label}
            </Button>
          ))}
        </div>
      </ModuleSection>
    </div>
  );
}
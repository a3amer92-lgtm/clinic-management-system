import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
} from "recharts";
import { useAuth } from "../../../auth/AuthContext";
import StatCard from "../components/StatCard";
import {
  STAT_CARDS, APPOINTMENTS_DATA, REVENUE_DATA, PATIENT_MIX, PIE_COLORS,
  ACTIVITIES, NOTIFICATIONS,
} from "../data/mockData";

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">مرحبًا، {user?.name}</h1>
        <p className="text-sm text-slate-500 mt-1">نظرة عامة على أداء المنشأة اليوم — بيانات تجريبية للعرض فقط</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {STAT_CARDS.map((c) => <StatCard key={c.label} item={c} />)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-800">المواعيد خلال الأسبوع</h2>
            <span className="text-xs text-slate-400">آخر 7 أيام</span>
          </div>
          <div className="h-64" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={APPOINTMENTS_DATA}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                <Bar dataKey="value" fill="#0f766e" radius={[6, 6, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="font-semibold text-slate-800 mb-4">توزيع المرضى</h2>
          <div className="h-48" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={PATIENT_MIX} dataKey="value" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={3}>
                  {PATIENT_MIX.map((entry, i) => <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            {PATIENT_MIX.map((p, i) => (
              <div key={p.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {p.name}
                </span>
                <span className="text-slate-500 font-medium">{p.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-800">الإيرادات الشهرية</h2>
            <span className="text-xs text-slate-400">آخر 6 أشهر — بالآلاف</span>
          </div>
          <div className="h-56" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={REVENUE_DATA}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} />
                <Line type="monotone" dataKey="value" stroke="#0369a1" strokeWidth={2.5} dot={{ r: 4, fill: "#0369a1" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
          <div>
            <h2 className="font-semibold text-slate-800 mb-3">آخر الأنشطة</h2>
            <ul className="flex flex-col gap-3">
              {ACTIVITIES.map((a, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 mt-2 shrink-0" />
                  <span className="flex-1 text-slate-600">
                    {a.text}
                    <span className="block text-xs text-slate-400 mt-0.5">{a.time}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="pt-3 border-t border-slate-100">
            <h2 className="font-semibold text-slate-800 mb-3">التنبيهات</h2>
            <ul className="flex flex-col gap-2">
              {NOTIFICATIONS.map((n, i) => (
                <li
                  key={i}
                  className={`text-xs rounded-lg px-3 py-2 ${n.tone === "warning" ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}`}
                >
                  {n.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

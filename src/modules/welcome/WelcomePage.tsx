import { useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Bell, CalendarDays, ChevronLeft, History, Users, Zap, type LucideIcon } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { useWindowManager } from "../../shared/windows/WindowManagerContext";
import { resolveScreen } from "../../shared/windows/resolveScreen";
import { listLeaves } from "../hr/services/leavesStore";
import { readRecent } from "./recentScreens";
import building from "./assets/building.png";
import team from "./assets/team.png";
import reception from "./assets/reception.png";
import hr from "./assets/hr.png";
import laboratory from "./assets/laboratory.png";
import inventory from "./assets/inventory.png";
import cashier from "./assets/cashier.png";
import reports from "./assets/reports.png";

/** البطاقات الست بترتيب التصميم المرجعي (من اليمين). */
const CARDS = [
  { label: "الاستقبال", hint: "المرضى والزيارات", icon: reception, path: "/reception/clinic-reception" },
  { label: "الموارد البشرية", hint: "الموظفون والحضور", icon: hr, path: "/hr/employee-attendance" },
  { label: "المعمل", hint: "التحاليل والنتائج", icon: laboratory, path: "/laboratory/requests/new" },
  { label: "المخازن", hint: "الأصناف والمخزون", icon: inventory, path: "/inventory/items/categories" },
  { label: "النقدية", hint: "المقبوضات والمدفوعات", icon: cashier, path: "/cashier/vaults/open" },
  { label: "التقارير", hint: "التقارير والإحصائيات", icon: reports, path: "/reports/hr/attendance-movements" },
];

const PANEL = "rounded-2xl bg-white/90 border border-white shadow-[0_2px_12px_rgba(37,84,199,0.10)] dark:bg-slate-900 dark:border-slate-800 dark:shadow-none";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";
const ROW = `w-full flex items-center gap-3 px-3 py-2.5 text-sm text-right text-[#1d3270] dark:text-slate-200 border-b border-primary-50 dark:border-slate-800 last:border-0 hover:bg-primary-50 dark:hover:bg-slate-800 ${FOCUS}`;

const relative = new Intl.RelativeTimeFormat("ar-u-nu-latn", { numeric: "auto" });
function ago(at: number, now: number) {
  const min = Math.round((at - now) / 60000);
  if (Math.abs(min) < 60) return relative.format(min, "minute");
  if (Math.abs(min) < 1440) return relative.format(Math.round(min / 60), "hour");
  return relative.format(Math.round(min / 1440), "day");
}

function Panel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className={`${PANEL} p-3`}>
      <h2 className="flex items-center gap-2 px-3 pb-2 border-b border-primary-100 dark:border-slate-800 font-bold text-lg text-[#14307a] dark:text-primary-200">
        <Icon className="w-5 h-5 text-primary-600 dark:text-primary-300" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function WelcomePage() {
  const { user } = useAuth();
  const { windows, openScreen } = useWindowManager();
  const [now] = useState(() => Date.now());
  const [recent] = useState(() => readRecent(user?.username ?? "").slice(0, 4));
  const [pendingLeaves] = useState(() => listLeaves().filter((l) => l.status === "طلب").length);

  // شاشة الترحيب لا تظهر طالما توجد نوافذ مفتوحة (مثلًا عند الرجوع بزر المتصفح).
  if (windows.length) return <Navigate to={windows[windows.length - 1].key} replace />;

  return (
    <div className="-mx-4 lg:-mx-6 -mt-2 lg:-mt-3 -mb-4 lg:-mb-6 min-h-[calc(100vh-100px)] px-4 lg:px-10 pb-4 bg-[#edf4fe] text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-4">
        {/* في RTL: العنوان يمينًا والمبنى يسارًا كما في التصميم */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex-1 flex items-center justify-center gap-4 pt-4">
            <img src={team} alt="" className="hidden sm:block w-20 xl:w-28" />
            <div className="text-center">
              {user?.name && <p className="text-sm text-slate-500 dark:text-slate-400">أهلًا، {user.name}</p>}
              <h1 className="text-2xl xl:text-4xl font-extrabold leading-normal xl:whitespace-nowrap text-[#14307a] dark:text-primary-200">مرحباً بك في نظام العيادات</h1>
              <p className="text-base xl:text-2xl text-slate-500 dark:text-slate-400">نتمنى لك يوماً مثمراً وعملاً ناجحاً</p>
              <span className="block mx-auto mt-3 w-48 h-1 rounded-full bg-gradient-to-l from-transparent via-primary-300 to-transparent" />
            </div>
          </div>
          <img src={building} alt="مبنى العيادة" className="hidden md:block w-[54%] h-auto max-h-[44vh] object-contain object-left [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent),linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)] [mask-composite:intersect] dark:brightness-[.7] dark:saturate-[.85]" />
        </header>

        <div className="flex">
          <h2 className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-100 dark:bg-primary-950 font-bold text-lg text-[#14307a] dark:text-primary-200">
            <Zap className="w-5 h-5 fill-primary-600 text-primary-600 dark:text-primary-300" aria-hidden="true" />
            الوصول السريع
          </h2>
        </div>

        <nav aria-label="الأقسام الرئيسية" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {CARDS.map((c) => (
            <button key={c.path} type="button" onClick={() => openScreen(c.path)}
              className={`${PANEL} ${FOCUS} flex flex-col items-center gap-1 px-2 py-4 hover:shadow-lg transition-shadow`}>
              <img src={c.icon} alt="" className="h-14 object-contain" />
              <span className="font-bold text-lg text-[#14307a] dark:text-primary-200">{c.label}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{c.hint}</span>
              <span className="mt-2 grid place-items-center w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-950">
                <ChevronLeft className="w-4 h-4 rotate-180 text-primary-700 dark:text-primary-300" aria-hidden="true" />
              </span>
            </button>
          ))}
        </nav>

        <div className="grid md:grid-cols-2 gap-4 items-stretch">
          <Panel title="تنبيهات هامة" icon={Bell}>
            {pendingLeaves ? (
              <button type="button" className={ROW} onClick={() => openScreen("/hr/leaves/requests")}>
                <span className="flex-1">طلبات إجازة معلقة: {pendingLeaves}</span>
                <ChevronLeft className="w-4 h-4 text-primary-600 dark:text-primary-300" aria-hidden="true" />
              </button>
            ) : (
              <p className="mt-3 rounded-xl bg-primary-50 dark:bg-slate-800/60 py-5 text-center text-sm text-slate-500 dark:text-slate-400">لا توجد تنبيهات حالياً</p>
            )}
          </Panel>

          <Panel title="آخر الشاشات المستخدمة" icon={History}>
            {!recent.length && <p className="py-5 text-center text-sm text-slate-500 dark:text-slate-400">ستظهر هنا الشاشات التي تفتحها</p>}
            {recent.map(({ path, at }) => {
              const Icon = path.includes("leaves") ? CalendarDays : Users;
              return (
                <button key={path} type="button" className={ROW} onClick={() => openScreen(path)}>
                  <Icon className="w-5 h-5 text-primary-600 dark:text-primary-300" aria-hidden="true" />
                  <span className="flex-1 truncate">{resolveScreen(path)!.title}</span>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{ago(at, now)}</span>
                  <ChevronLeft className="w-4 h-4 text-primary-600 dark:text-primary-300" aria-hidden="true" />
                </button>
              );
            })}
          </Panel>
        </div>

        <p className="flex items-center justify-center gap-3 text-sm font-bold text-primary-700 dark:text-primary-300 before:w-12 before:h-px before:bg-primary-300 after:w-12 after:h-px after:bg-primary-300">
          مع تمنياتنا لك بيوم موفق
        </p>
      </div>
    </div>
  );
}

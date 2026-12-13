import { useState } from "react";
import { Button } from "../../../shared/ui";
import { fieldClass, tdClass, thClass } from "../components/ledgerStyles";
import {
  listLeaveSystems, newLeaveSystem, newLeaveSystemId, saveLeaveSystems,
  type HrLeaveSystem, type LeaveBalanceSettings,
} from "../services/leaveSystemsStore";

const checkClass = "h-[18px] w-[18px] rounded accent-primary-700 cursor-pointer disabled:cursor-default disabled:opacity-40";
/** حقل داخل خلية الجدول: يبدو كنص عادي ويظهر إطاره عند المرور أو التركيز. */
const cellInput =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-800 placeholder:text-slate-400 " +
  "hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 " +
  "group-data-[inactive]:text-slate-400 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800 dark:group-data-[inactive]:text-slate-500";
const panelClass = "min-w-0 min-h-[60vh] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 2);
const decimal = (v: string) => v.replace(/[^\d.]/g, "");

export default function LeaveSystemsPage() {
  const [systems, setSystems] = useState<HrLeaveSystem[]>(listLeaveSystems);
  const [selectedId, setSelectedId] = useState<string | null>(() => listLeaveSystems()[0]?.id ?? null);
  /** معرّف الصف الفارغ الأخير: يصبح نظاماً فعلياً عند أول إدخال فيه (بنفس العنصر فلا يضيع التركيز). */
  const [pendingId, setPendingId] = useState(newLeaveSystemId);
  const [saveFailed, setSaveFailed] = useState(false);

  const selected = systems.find((s) => s.id === selectedId) ?? null;

  function commit(next: HrLeaveSystem[]) {
    setSystems(next);
    setSaveFailed(!saveLeaveSystems(next));
  }
  const patch = (id: string, p: Partial<HrLeaveSystem>) => commit(systems.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const patchBalance = (id: string, p: Partial<LeaveBalanceSettings>) =>
    commit(systems.map((s) => (s.id === id ? { ...s, balance: { ...s.balance, ...p } } : s)));

  /** الإدخال في الصف الفارغ الأخير ينشئ نظاماً جديداً (لا يُنشأ بقيمة فارغة). */
  function patchGhost(p: Partial<Pick<HrLeaveSystem, "code" | "name" | "notes">>) {
    if (!Object.values(p).some((v) => (v ?? "").trim() !== "")) return;
    commit([...systems, { ...newLeaveSystem(pendingId), ...p }]);
    setSelectedId(pendingId);
    setPendingId(newLeaveSystemId());
  }

  const nameOf = (s: HrLeaveSystem) => s.name || s.code || "نظام جديد";

  /** صف نظام فعلي. */
  const renderRow = (s: HrLeaveSystem) => {
                const isSel = s.id === selectedId;
                return (
                  <tr key={s.id} data-inactive={!s.active || undefined} aria-selected={isSel}
                    onClick={() => setSelectedId(s.id)} onFocusCapture={() => setSelectedId(s.id)}
                    className={`group border-y border-slate-200/80 transition-colors dark:border-slate-700/70 ${isSel
                      ? "bg-blue-50 dark:bg-blue-950/40"
                      : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60"}`}>
                    <td className={`${tdClass} text-center ${isSel ? "shadow-[inset_-3px_0_0_#1e40af] dark:shadow-[inset_-3px_0_0_#60a5fa]" : ""}`}>
                      <input type="checkbox" className={checkClass} checked={s.active} aria-label={`فعال — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { active: e.target.checked })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="numeric" value={s.code}
                        aria-label={`كود — ${nameOf(s)}`} onChange={(e) => patch(s.id, { code: e.target.value })} />
                    </td>
                    <td className={`${tdClass} text-center`}>
                      <input type="checkbox" className={checkClass} checked={s.renewable} aria-label={`المجدد — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { renewable: e.target.checked })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input className={`${cellInput} font-semibold`} value={s.name} aria-label={`اسم نظام الإجازات — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { name: e.target.value })} />
                    </td>
                    <td className={`${tdClass} p-1`}>
                      <input className={cellInput} value={s.notes} aria-label={`ملاحظات — ${nameOf(s)}`}
                        onChange={(e) => patch(s.id, { notes: e.target.value })} />
                    </td>
                  </tr>
                );
  };

  /**
   * الصف الفارغ الأخير (للإدخال الجديد) كما في الشاشة المرجعية.
   * يُرسم داخل نفس المصفوفة وبنفس المفتاح الذي سيحمله النظام بعد إنشائه،
   * فيحتفظ React بنفس عناصر الإدخال ولا يضيع التركيز أثناء الكتابة.
   */
  const renderGhost = () => (
              <tr key={pendingId} className="group border-y border-slate-200/80 bg-white dark:border-slate-700/70 dark:bg-slate-900">
                <td className={`${tdClass} text-center`}><input type="checkbox" className={checkClass} checked disabled aria-label="فعال — صف جديد" readOnly /></td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${cellInput} text-center font-semibold tabular-nums`} dir="ltr" inputMode="numeric" value="" aria-label="كود — صف جديد"
                    onChange={(e) => patchGhost({ code: e.target.value })} />
                </td>
                <td className={`${tdClass} text-center`}><input type="checkbox" className={checkClass} checked={false} disabled aria-label="المجدد — صف جديد" readOnly /></td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${cellInput} font-semibold`} value="" aria-label="اسم نظام الإجازات — صف جديد"
                    onChange={(e) => patchGhost({ name: e.target.value })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={cellInput} value="" aria-label="ملاحظات — صف جديد" onChange={(e) => patchGhost({ notes: e.target.value })} />
                </td>
              </tr>
  );

  return (
    <div className="flex flex-col gap-3">
      {saveFailed && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          تعذّر الحفظ (مساحة التخزين غير متاحة). آخر تعديل لم يُحفظ.
        </div>
      )}

      {/* المنطقتان متجاورتان على الشاشات المكتبية: الأنظمة يميناً (أول عنصر في RTL) وإعدادات الرصيد يساراً */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start">
        {/* ===== جدول أنظمة الإجازات ===== */}
        <section aria-label="أنظمة الإجازات" className={`${panelClass} md:flex-[3]`}>
          <table className="w-full min-w-[640px] border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th scope="col" className={`${thClass} w-16`}>فعال</th>
                <th scope="col" className={`${thClass} w-24`}>كود</th>
                <th scope="col" className={`${thClass} w-20`}>المجدد</th>
                <th scope="col" className={`${thClass} min-w-48`}>اسم نظام الإجازات</th>
                <th scope="col" className={`${thClass} min-w-52`}>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {[...systems.map(renderRow), renderGhost()]}
            </tbody>
          </table>
        </section>

        {/* ===== إعدادات رصيد الإجازات (للنظام المحدد) ===== */}
        <section aria-label="إعدادات رصيد الإجازات" className={`${panelClass} md:flex-[2]`}>
          <table className="w-full min-w-[500px] border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th scope="col" className={`${thClass} w-14 px-1`}>فعال</th>
                <th scope="col" className={`${thClass} w-14 px-1`}>يوم</th>
                <th scope="col" className={`${thClass} w-14 px-1`}>شهر</th>
                <th scope="col" className={`${thClass} w-40 px-1`}>تاريخ آخر تشغيل</th>
                <th scope="col" className={`${thClass} w-24 px-1`}>أيام رصيد</th>
                <th scope="col" className={`${thClass} w-24 px-1`}>إضافة رصيد</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-y border-slate-200/80 bg-white dark:border-slate-700/70 dark:bg-slate-900">
                <td className={`${tdClass} text-center`}>
                  <input type="checkbox" className={checkClass} disabled={!selected} checked={selected?.balance.active ?? false}
                    aria-label="فعال — إعدادات الرصيد" onChange={(e) => selected && patchBalance(selected.id, { active: e.target.checked })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${fieldClass} w-full text-center`} dir="ltr" inputMode="numeric" disabled={!selected} value={selected?.balance.day ?? ""}
                    aria-label="يوم" onChange={(e) => selected && patchBalance(selected.id, { day: digits(e.target.value) })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${fieldClass} w-full text-center`} dir="ltr" inputMode="numeric" disabled={!selected} value={selected?.balance.month ?? ""}
                    aria-label="شهر" onChange={(e) => selected && patchBalance(selected.id, { month: digits(e.target.value) })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input type="date" className={`${fieldClass} w-full`} dir="ltr" disabled={!selected} value={selected?.balance.lastRun ?? ""}
                    aria-label="تاريخ آخر تشغيل" onChange={(e) => selected && patchBalance(selected.id, { lastRun: e.target.value })} />
                </td>
                <td className={`${tdClass} p-1`}>
                  <input className={`${fieldClass} w-full text-center font-bold`} dir="ltr" inputMode="decimal" disabled={!selected} value={selected?.balance.balanceDays ?? ""}
                    aria-label="أيام رصيد" onChange={(e) => selected && patchBalance(selected.id, { balanceDays: decimal(e.target.value) })} />
                </td>
                <td className={`${tdClass} text-center`}>
                  {/* لا يوجد في المشروع حساب أرصدة ليرتبط به هذا الزر، لذلك يظهر معطّلاً ولا ينفّذ شيئاً. */}
                  <Button variant="outline" size="sm" disabled aria-label="إضافة رصيد" title="غير مفعّل: لا يوجد ربط بحساب الأرصدة في هذا الإصدار">
                    <span dir="ltr">&gt;&gt;</span>
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

import { useCallback, useMemo, useState } from "react";
import { Building2, Search } from "lucide-react";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { checkClass, tdClass, thClass } from "../../hr/components/ledgerStyles";
import {
  filterUsers, listBranchesForUsers, listUsers, setBranchActive, setUserLoginAllowed,
  type UserRow,
} from "../services/usersListStore";

/** dd/mm/yyyy — نفس تنسيق التاريخ المستخدم في شاشات الموارد البشرية. */
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const DASH = "—";
/** مجموعة واحدة: اسمها. أكثر: الأولى + عدد الباقي (الأسماء كاملة في tooltip). */
const groupsLabel = (g: string[] | null) => (g === null ? DASH : g.length === 0 ? "بدون مجموعة" : g.length === 1 ? g[0] : `${g[0]} +${g.length - 1}`);

/**
 * الإعدادات ← إدارة المستخدمين ← قائمة المستخدمين.
 * عرض وبحث وتحكم في «دخول للنظام» وتفعيل الفروع فقط؛ بلا أزرار إضافة/تعديل/حذف/تحديث ولا ترقيم صفحات.
 */
export default function UsersListPage() {
  const [users, setUsers] = useState<UserRow[]>(listUsers);
  const [branches, setBranches] = useState(listBranchesForUsers);
  const [query, setQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [error, setError] = useState("");

  // الشاشة للعرض فقط: لا أزرار عمليات في شريط الأدوات.
  useToolbarActions([], []);

  const rows = useMemo(() => filterUsers(users, query), [users, query]);

  const toggleLogin = useCallback((u: UserRow, allowed: boolean) => {
    const failure = setUserLoginAllowed(u.employeeId, allowed);
    if (failure) { setError(failure); return; }
    setError("");
    setUsers((prev) => prev.map((x) => (x.employeeId === u.employeeId ? { ...x, loginAllowed: allowed } : x)));
  }, []);

  const toggleBranch = useCallback((id: string, active: boolean) => {
    if (!setBranchActive(id, active)) { setError("تعذّر حفظ حالة تفعيل الفرع. راجع بيانات الفروع في الهيكل التنظيمي."); return; }
    setError("");
    setBranches(listBranchesForUsers());
  }, []);

  return (
    <div className="flex flex-col gap-2.5">
      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
      )}

      <div className="flex flex-col lg:flex-row items-stretch gap-3">
        {/* الجدول (يمين في RTL) */}
        <section className="flex-1 min-w-0 flex flex-col gap-2.5">
          <div className="relative w-full max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              className="w-full h-9 bg-white border border-slate-200 rounded-lg pr-9 pl-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300"
              placeholder="بحث في قائمة المستخدمين ..." aria-label="بحث في قائمة المستخدمين"
              value={query} onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-250px)] min-h-[240px]">
            <table className="w-full min-w-[980px] border-collapse text-slate-700" dir="rtl">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className={thClass}>التاريخ</th>
                  <th className={thClass}>الاسم الثلاثي</th>
                  <th className={thClass}>كلمة الدخول</th>
                  <th className={thClass}>كلمة السر</th>
                  <th className={thClass}>صلاحيات الشاشات</th>
                  <th className={thClass}>الصلاحية الوظيفية</th>
                  <th className={thClass}>أكبر نسبة خصم</th>
                  <th className={thClass}>تاريخ آخر دخول</th>
                  <th className={thClass}>دخول للنظام</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => {
                  const sel = selectedUser === u.employeeId;
                  return (
                    <tr key={u.employeeId} onClick={() => setSelectedUser(u.employeeId)}
                      className={`border-b border-slate-200/80 cursor-pointer ${sel ? "bg-primary-50" : "bg-white hover:bg-slate-50"}`}>
                      <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}>{fmtDate(u.createdAt)}</td>
                      <td className={`${tdClass} text-start whitespace-nowrap`}>{u.name}</td>
                      <td className={`${tdClass} text-center`} dir="ltr">{u.username}</td>
                      <td className={`${tdClass} text-center tracking-wider`} dir="ltr">{u.hasPassword ? "********" : DASH}</td>
                      <td className={`${tdClass} text-center whitespace-nowrap`}><span title={u.groupNames?.join("، ") ?? ""}>{groupsLabel(u.groupNames)}</span></td>
                      <td className={`${tdClass} text-center whitespace-nowrap`}>{u.role || DASH}</td>
                      <td className={`${tdClass} text-center tabular-nums`}>{u.maxDiscount === "" ? DASH : `${Number(u.maxDiscount).toFixed(2)}%`}</td>
                      <td className={`${tdClass} text-center tabular-nums whitespace-nowrap`}>{fmtDate(u.lastLoginAt)}</td>
                      <td className={`${tdClass} text-center`}>
                        <input type="checkbox" className={checkClass} checked={u.loginAllowed}
                          aria-label={`دخول للنظام: ${u.name}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => toggleLogin(u, e.target.checked)} />
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center text-sm text-slate-500">
                      {users.length === 0
                        ? "لا يوجد مستخدمون. يظهر هنا كل موظف له «مستخدم دخول» في كارت الموظف."
                        : "لا توجد نتائج مطابقة للبحث."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* بيانات الفروع (يسار في RTL) */}
        <aside className="lg:w-60 shrink-0 flex flex-col gap-2" aria-label="بيانات الفروع">
          <div className="hidden lg:flex justify-center"><Building2 className="w-9 h-9 text-primary-300" strokeWidth={1.5} /></div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[calc(100vh-250px)] min-h-[240px]">
            <h2 className="bg-blue-900 text-white text-sm font-bold text-center py-2">بيانات الفروع</h2>
            <div className="flex items-center justify-between px-3 py-1.5 text-xs font-bold text-slate-600 border-b border-slate-200">
              <span>اسم الفرع</span><span>تفعيل</span>
            </div>
            <ul className="overflow-y-auto flex-1 p-1.5 flex flex-col gap-1">
              {branches.map((b) => {
                const sel = selectedBranch === b.id;
                return (
                  <li key={b.id}>
                    <div onClick={() => setSelectedBranch(b.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm cursor-pointer ${sel ? "bg-primary-50 border border-primary-200" : "border border-transparent hover:bg-slate-50"}`}>
                      <span className="font-medium text-slate-700">{b.name}</span>
                      <input type="checkbox" className={checkClass} checked={b.active}
                        aria-label={`تفعيل ${b.name}`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => toggleBranch(b.id, e.target.checked)} />
                    </div>
                  </li>
                );
              })}
              {branches.length === 0 && <li className="px-2 py-6 text-center text-xs text-slate-500">لا توجد فروع مسجلة. أضفها من الإعدادات ← الهيكل التنظيمي ← الفروع.</li>}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

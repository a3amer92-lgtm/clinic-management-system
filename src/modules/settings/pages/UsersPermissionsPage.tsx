import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, Layers, Monitor, Pencil, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useAuth } from "../../../auth/AuthContext";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { checkClass, tdClass, thClass } from "../../hr/components/ledgerStyles";
import {
  addUserToGroup, createGroup, deleteGroup, groupMembers, listAccountHolders, listGroups, memberCounts,
  removeUserFromGroup, renameGroup, setGroupScreens,
} from "../services/permissionGroupsStore";
import { listScreenGroups } from "../services/screenCatalog";

const norm = (s: string) => s.replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase().trim();
const inputCls = "h-8 bg-white border border-slate-200 rounded-lg px-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const panel = "bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col";
const head = "bg-blue-900 text-white flex items-center justify-between gap-2 px-3 py-2";

/**
 * الإعدادات ← إدارة المستخدمين ← صلاحيات المستخدمين.
 * يمين: مجموعات الصلاحيات ومستخدمو المجموعة. يسار: شجرة شاشات النظام (من ملف التنقل) للمجموعة المحددة.
 * تغيير الشاشات يُحفظ فوراً، وصلاحيات المستخدمين تُحسب ديناميكياً من المجموعات.
 */
export default function UsersPermissionsPage() {
  useToolbarActions([], []);
  const { user } = useAuth();
  const actor = user?.username ?? "admin";
  const catalog = useMemo(listScreenGroups, []);

  const [groups, setGroups] = useState(listGroups);
  const [counts, setCounts] = useState(memberCounts);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [treeQuery, setTreeQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set(catalog.slice(0, 1).map((g) => g.id)));
  const [memberQuery, setMemberQuery] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState("");

  const reload = () => { setGroups(listGroups()); setCounts(memberCounts()); };
  const fail = (e: string | null) => { setError(e ?? ""); reload(); return !e; };

  const selected = groups.find((g) => g.id === selectedId);
  const shown = groups.filter((g) => !query.trim() || norm(g.name).includes(norm(query)));
  const members = useMemo(() => (selected ? groupMembers(selected.id) : []), [selected, counts]);
  const shownMembers = members.filter((m) => !memberQuery.trim() || [m.name, m.username].some((v) => norm(v).includes(norm(memberQuery))));
  const candidates = selected ? listAccountHolders().filter((c) => !members.some((m) => m.employeeId === c.employeeId)) : [];
  const chosen = new Set(selected?.screens ?? []);

  function saveScreens(next: Set<string>) { if (selected) fail(setGroupScreens(selected.id, [...next], actor)); }
  const toggleScreen = (p: string, on: boolean) => { const n = new Set(chosen); if (on) n.add(p); else n.delete(p); saveScreens(n); };
  const toggleModule = (paths: string[], on: boolean) => { const n = new Set(chosen); for (const p of paths) { if (on) n.add(p); else n.delete(p); } saveScreens(n); };
  const toggleOpen = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function submitCreate() {
    const r = createGroup(creating ?? "", actor);
    if (!r.ok) { setError(r.error); return; }
    setError(""); setCreating(null); setSelectedId(r.group.id); reload();
  }
  function submitRename() {
    if (!selected) return;
    if (fail(renameGroup(selected.id, renaming ?? "", actor))) setRenaming(null);
  }
  function submitDelete() {
    if (!selected) return;
    if (fail(deleteGroup(selected.id, { detachUsers: true }, actor))) { setConfirmDel(false); setSelectedId(""); }
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
          <input className={`${inputCls} w-full h-9 pr-9`} placeholder="بحث عن مجموعة صلاحيات…" aria-label="بحث عن مجموعة صلاحيات" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="flex-1" />
        {[{ n: groups.length, l: "مجموعات الصلاحيات", I: Users }, { n: selected?.screens.length ?? 0, l: "شاشة ضمن المجموعة", I: Users }].map((c) => (
          <div key={c.l} className="flex items-center gap-3 bg-primary-50 border border-primary-100 rounded-xl px-4 py-1.5 min-w-40">
            <c.I className="w-7 h-7 text-primary-600" />
            <div className="flex flex-col leading-tight"><span className="text-xl font-bold text-primary-800 tabular-nums">{c.n}</span><span className="text-xs text-slate-600">{c.l}</span></div>
          </div>
        ))}
      </div>

      <div className="flex flex-col lg:flex-row items-stretch gap-3">
        {/* يمين (RTL): المجموعات + مستخدمو المجموعة */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          <section className={panel} aria-label="مجموعات الصلاحيات">
            <div className={head}>
              <h2 className="text-sm font-bold flex items-center gap-2"><Layers className="w-4 h-4" />مجموعات الصلاحيات</h2>
              <button type="button" onClick={() => { setCreating(""); setError(""); }} aria-label="إنشاء مجموعة"
                className="w-7 h-7 rounded-full bg-primary-500 hover:bg-primary-400 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
            </div>
            {confirmDel && selected && (
              <div role="alert" className="bg-amber-50 border-b border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-center gap-3 flex-wrap">
                <span>حذف «{selected.name}»{(counts[selected.id] ?? 0) > 0 ? ` سيفصل ${counts[selected.id]} مستخدم عنها (لا تُحذف حساباتهم)` : ""}. متأكد؟</span>
                <button type="button" onClick={submitDelete} className="px-2 py-0.5 rounded bg-rose-600 text-white">تأكيد الحذف</button>
                <button type="button" onClick={() => setConfirmDel(false)} className="px-2 py-0.5 rounded border border-slate-300 bg-white">إلغاء</button>
              </div>
            )}
            <div className="overflow-auto max-h-56 min-h-28">
              <table className="w-full border-collapse text-slate-700" dir="rtl">
                <thead className="sticky top-0 z-10"><tr><th className={`${thClass} text-start`}>اسم المجموعة</th><th className={thClass}>عدد المستخدمين</th><th className={`${thClass} w-20`}><span className="sr-only">إجراءات</span></th></tr></thead>
                <tbody>
                  {creating !== null && (
                    <tr className="bg-primary-50/50"><td className={tdClass} colSpan={3}>
                      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submitCreate(); }}>
                        <input autoFocus className={`${inputCls} flex-1`} placeholder="اسم المجموعة الجديدة" aria-label="اسم المجموعة الجديدة" value={creating} onChange={(e) => setCreating(e.target.value)} />
                        <button className="px-3 rounded-lg bg-primary-700 text-white text-sm">حفظ</button>
                        <button type="button" className="px-3 rounded-lg border border-slate-300 text-sm" onClick={() => setCreating(null)}>إلغاء</button>
                      </form>
                    </td></tr>
                  )}
                  {shown.map((g) => {
                    const sel = g.id === selectedId;
                    return (
                      <tr key={g.id} onClick={() => { setSelectedId(g.id); setConfirmDel(false); setRenaming(null); setAdding(null); setMemberQuery(""); }}
                        className={`border-b border-slate-200/80 cursor-pointer ${sel ? "bg-primary-100" : "hover:bg-slate-50"}`}>
                        <td className={`${tdClass} text-start ${sel ? "border-r-4 border-r-primary-600 font-semibold" : ""}`}>
                          {renaming !== null && sel ? (
                            <form className="flex gap-2" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); submitRename(); }}>
                              <input autoFocus className={`${inputCls} flex-1`} aria-label="اسم المجموعة" value={renaming} onChange={(e) => setRenaming(e.target.value)} />
                              <button className="px-2 rounded-lg bg-primary-700 text-white text-xs">حفظ</button>
                              <button type="button" className="px-2 rounded-lg border border-slate-300 text-xs" onClick={() => setRenaming(null)}>إلغاء</button>
                            </form>
                          ) : g.name}
                        </td>
                        <td className={`${tdClass} text-center tabular-nums`}>{counts[g.id] ?? 0}</td>
                        <td className={`${tdClass} text-center`}>
                          {sel ? (
                            <span className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button type="button" aria-label="تعديل اسم المجموعة" className="text-slate-500 hover:text-primary-700" onClick={() => setRenaming(g.name)}><Pencil className="w-4 h-4" /></button>
                              <button type="button" aria-label="حذف المجموعة" className="text-rose-500 hover:text-rose-700" onClick={() => setConfirmDel(true)}><Trash2 className="w-4 h-4" /></button>
                            </span>
                          ) : <ChevronLeft className="w-4 h-4 text-slate-300 inline" />}
                        </td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-center text-sm text-slate-500">{groups.length ? "لا توجد نتائج." : "لا توجد مجموعات. أنشئ أول مجموعة بزر +."}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${panel} flex-1`} aria-label="المستخدمون في المجموعة">
            <div className={head}>
              <h2 className="text-sm font-bold flex items-center gap-2"><Users className="w-4 h-4" />المستخدمون في المجموعة{selected ? ` — ${selected.name}` : ""}</h2>
              <div className="flex items-center gap-2">
                <input className={`${inputCls} w-36 h-7 text-xs text-slate-700`} placeholder="بحث عن مستخدم" aria-label="بحث عن مستخدم" value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)} />
                <button type="button" disabled={!selected} onClick={() => setAdding("")}
                  className="h-7 px-2.5 rounded-lg bg-white text-primary-800 text-xs font-medium flex items-center gap-1 disabled:opacity-50"><UserPlus className="w-3.5 h-3.5" />إضافة مستخدم</button>
              </div>
            </div>
            {adding !== null && selected && (
              <div className="flex gap-2 p-2 border-b border-slate-200 bg-primary-50/50">
                <select className={`${inputCls} flex-1`} aria-label="المستخدم" value={adding} onChange={(e) => setAdding(e.target.value)}>
                  <option value="">{candidates.length ? "اختر مستخدمًا…" : "لا يوجد مستخدمون آخرون لهم حساب دخول"}</option>
                  {candidates.map((c) => <option key={c.employeeId} value={c.employeeId}>{c.name} ({c.username})</option>)}
                </select>
                <button type="button" disabled={!adding} className="px-3 rounded-lg bg-primary-700 text-white text-sm disabled:opacity-50"
                  onClick={() => { if (fail(addUserToGroup(adding, selected.id, actor))) setAdding(null); }}>إضافة</button>
                <button type="button" className="px-3 rounded-lg border border-slate-300 text-sm" onClick={() => setAdding(null)}>إلغاء</button>
              </div>
            )}
            <div className="overflow-auto max-h-64 min-h-28">
              <table className="w-full border-collapse text-slate-700" dir="rtl">
                <thead className="sticky top-0 z-10"><tr><th className={`${thClass} text-start`}>اسم المستخدم</th><th className={thClass}>كلمة الدخول</th><th className={thClass}>مجموعة الصلاحية</th><th className={`${thClass} w-10`}><span className="sr-only">إزالة</span></th></tr></thead>
                <tbody>
                  {shownMembers.map((m) => (
                    <tr key={m.employeeId} className="border-b border-slate-200/80 bg-white">
                      <td className={`${tdClass} text-start`}>{m.name}</td>
                      <td className={`${tdClass} text-center`} dir="ltr">{m.username}</td>
                      <td className={`${tdClass} text-center`}>{m.groupNames.join("، ")}</td>
                      <td className={`${tdClass} text-center`}>
                        <button type="button" aria-label={`إزالة ${m.name} من المجموعة`} className="text-rose-500 hover:text-rose-700"
                          onClick={() => selected && fail(removeUserFromGroup(m.employeeId, selected.id, actor))}><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                  {shownMembers.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-slate-500">{selected ? "لا يوجد مستخدمون في هذه المجموعة." : "اختر مجموعة لعرض مستخدميها."}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* يسار (RTL): شجرة شاشات النظام */}
        <aside className={`${panel} lg:w-[38%] shrink-0 lg:max-h-[calc(100vh-190px)]`} aria-label="شاشات النظام">
          <div className={head}>
            <h2 className="text-sm font-bold flex items-center gap-2"><Monitor className="w-4 h-4" />شاشات النظام</h2>
            <input className={`${inputCls} w-36 h-7 text-xs`} placeholder="بحث عن شاشة" aria-label="بحث عن شاشة" value={treeQuery} onChange={(e) => setTreeQuery(e.target.value)} />
          </div>
          {!selected && <p className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-b border-slate-200">اختر مجموعة لتحديد شاشاتها.</p>}
          <ul className="overflow-y-auto flex-1 min-h-48">
            {catalog.map((g) => {
              const screens = g.screens.filter((s) => !treeQuery.trim() || norm(s.label).includes(norm(treeQuery)));
              if (!screens.length) return null;
              const paths = g.screens.map((s) => s.path);
              const count = paths.filter((p) => chosen.has(p)).length;
              const expanded = open.has(g.id) || !!treeQuery.trim();
              return (
                <li key={g.id} className="border-b border-slate-100">
                  <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50">
                    <button type="button" aria-label={expanded ? "إغلاق" : "فتح"} aria-expanded={expanded} onClick={() => toggleOpen(g.id)} className="text-slate-500">
                      {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    </button>
                    <span className="flex-1 text-sm font-semibold text-slate-800">{g.label}</span>
                    <input type="checkbox" className={checkClass} disabled={!selected} aria-label={`كل شاشات ${g.label}`}
                      checked={count === paths.length && paths.length > 0}
                      ref={(el) => { if (el) el.indeterminate = count > 0 && count < paths.length; }}
                      onChange={(e) => toggleModule(paths, e.target.checked)} />
                  </div>
                  {expanded && (
                    <ul className="ps-8 pe-3 py-1 border-s border-slate-200 ms-4">
                      {screens.map((s) => (
                        <li key={s.path}><label className={`flex items-center gap-2 py-1 text-sm ${chosen.has(s.path) ? "text-slate-900" : "text-slate-500"}`}>
                          <span className="flex-1">{s.label}</span>
                          <input type="checkbox" className={checkClass} disabled={!selected} checked={chosen.has(s.path)} onChange={(e) => toggleScreen(s.path, e.target.checked)} />
                        </label></li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}

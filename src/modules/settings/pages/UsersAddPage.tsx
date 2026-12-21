import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { checkClass, fieldClass, labelClass } from "../../hr/components/ledgerStyles";
import { listMaster } from "../services/masterDataStore";
import { listDepartments } from "../services/organizationStore";
import { listGroups } from "../services/permissionGroupsStore";
import { createUserAccount, listEmployeesWithoutAccount, type CreateUserInput } from "../services/userAccountsStore";

type Mode = "existing" | "new";
const card = "bg-white border border-slate-200 rounded-xl p-3";
const h = "text-sm font-bold text-slate-800 mb-2";
const full = `${fieldClass} w-full`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 min-w-0"><span className={labelClass}>{label}</span>{children}</label>;
}

/** الإعدادات ← إدارة المستخدمين ← إضافة مستخدم (موظف موجود، أو موظف جديد بكارت مرتبط). */
export default function UsersAddPage() {
  useToolbarActions([], []);
  const employees = useMemo(listEmployeesWithoutAccount, []);
  const departments = useMemo(() => listDepartments().filter((d) => d.active), []);
  const titles = useMemo(() => listMaster("jobTitles").filter((t) => t.active), []);
  const branches = useMemo(() => listMaster("branches"), []);
  const groups = useMemo(listGroups, []);

  const [mode, setMode] = useState<Mode>("existing");
  const [employeeId, setEmployeeId] = useState("");
  const [name, setName] = useState({ first: "", second: "", third: "" });
  const [zkCode, setZkCode] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [jobTitleId, setJobTitleId] = useState("");
  const [hireDate, setHireDate] = useState("");
  const [acct, setAcct] = useState({ username: "", password: "", confirm: "", role: "", maxDiscount: "0" });
  const [groupIds, setGroupIds] = useState<Set<string>>(new Set());
  const [branchIds, setBranchIds] = useState<Set<string>>(new Set());
  const [mainBranchId, setMainBranchId] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const fullName = [name.first, name.second, name.third].map((n) => n.trim()).filter(Boolean).join(" ");
  const toggle = (set: Set<string>, v: string, on: boolean) => { const n = new Set(set); if (on) n.add(v); else n.delete(v); return n; };

  async function submit() {
    setError(""); setDone("");
    const base = { ...acct, groupIds: [...groupIds], branchIds: [...branchIds], mainBranchId };
    const input: CreateUserInput = mode === "existing"
      ? { ...base, mode, employeeId }
      : { ...base, mode, ...name, zkCode, departmentId, jobTitleId, hireDate };
    const r = await createUserAccount(input);
    if (!r.ok) { setError(r.error); return; }
    setDone(r.note);
    setAcct({ username: "", password: "", confirm: "", role: "", maxDiscount: "0" });
    setGroupIds(new Set()); setBranchIds(new Set()); setMainBranchId(""); setEmployeeId("");
    setName({ first: "", second: "", third: "" }); setZkCode(""); setHireDate("");
  }

  return (
    <div className="flex flex-col gap-2.5 max-w-5xl">
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      {done && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {done} <Link to="/settings/users/list" className="underline font-medium">عرض قائمة المستخدمين</Link>
        </div>
      )}

      <section className={card}>
        <div className="flex gap-4 mb-3 text-sm">
          {([["existing", "موظف موجود"], ["new", "موظف جديد (يُنشأ له كارت تلقائيًا)"]] as const).map(([m, l]) => (
            <label key={m} className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="mode" className="accent-primary-700" checked={mode === m} onChange={() => setMode(m)} />{l}
            </label>
          ))}
        </div>
        {mode === "existing" ? (
          <Field label="الموظف">
            <select className={full} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">اختر موظفًا بلا حساب دخول…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Field label="الاسم الأول"><input className={full} value={name.first} onChange={(e) => setName({ ...name, first: e.target.value })} /></Field>
            <Field label="الاسم الثاني"><input className={full} value={name.second} onChange={(e) => setName({ ...name, second: e.target.value })} /></Field>
            <Field label="الاسم الثالث"><input className={full} value={name.third} onChange={(e) => setName({ ...name, third: e.target.value })} /></Field>
            <Field label="الاسم الثلاثي"><input className={`${full} bg-slate-50`} readOnly value={fullName} /></Field>
            <Field label="القسم">
              <select className={full} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">اختر…</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="المسمى الوظيفي">
              <select className={full} value={jobTitleId} onChange={(e) => setJobTitleId(e.target.value)}>
                <option value="">اختر…</option>{titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="تاريخ التعيين"><input type="date" className={full} value={hireDate} onChange={(e) => setHireDate(e.target.value)} /></Field>
            <Field label="كود البصمة (ZK)"><input className={full} dir="ltr" value={zkCode} onChange={(e) => setZkCode(e.target.value)} /></Field>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className={h}>بيانات الدخول</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Field label="كلمة الدخول (Username)"><input className={full} dir="ltr" autoComplete="off" value={acct.username} onChange={(e) => setAcct({ ...acct, username: e.target.value })} /></Field>
          <Field label="كلمة السر"><input type="password" className={full} dir="ltr" autoComplete="new-password" value={acct.password} onChange={(e) => setAcct({ ...acct, password: e.target.value })} /></Field>
          <Field label="تأكيد كلمة السر"><input type="password" className={full} dir="ltr" autoComplete="new-password" value={acct.confirm} onChange={(e) => setAcct({ ...acct, confirm: e.target.value })} /></Field>
          <Field label="الصلاحية الوظيفية"><input className={full} value={acct.role} onChange={(e) => setAcct({ ...acct, role: e.target.value })} /></Field>
          <Field label="أكبر نسبة خصم %"><input type="number" min={0} max={100} step="0.01" className={full} dir="ltr" value={acct.maxDiscount} onChange={(e) => setAcct({ ...acct, maxDiscount: e.target.value })} /></Field>
        </div>
      </section>

      <section className={card}>
        <h2 className={h}>الفروع</h2>
        {branches.length === 0 && <p className="text-xs text-slate-500">لا توجد فروع. أضفها من الإعدادات ← الهيكل التنظيمي ← الفروع.</p>}
        <ul className="flex flex-col gap-1">
          {branches.map((b) => (
            <li key={b.id} className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5 w-56">
                <input type="checkbox" className={checkClass} checked={branchIds.has(b.id)}
                  onChange={(e) => { setBranchIds(toggle(branchIds, b.id, e.target.checked)); if (!e.target.checked && mainBranchId === b.id) setMainBranchId(""); }} />
                {b.name}{!b.active && <span className="text-xs text-slate-400">(غير مفعّل)</span>}
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="radio" name="main" className="accent-primary-700" disabled={!branchIds.has(b.id)} checked={mainBranchId === b.id} onChange={() => setMainBranchId(b.id)} />فرع رئيسي
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className={h}>مجموعات الصلاحيات <span className="font-normal text-xs text-slate-500">(الصلاحيات = اتحاد شاشات المجموعات المحددة)</span></h2>
        {groups.length === 0 && (
          <p className="text-xs text-slate-500">لا توجد مجموعات. أنشئها من <Link to="/settings/users/permissions" className="underline">صلاحيات المستخدمين</Link>؛ بدونها لا يحصل المستخدم على أي شاشة.</p>
        )}
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1">
          {groups.map((g) => (
            <li key={g.id}><label className="flex items-center gap-1.5 text-sm text-slate-700">
              <input type="checkbox" className={checkClass} checked={groupIds.has(g.id)} onChange={(e) => setGroupIds(toggle(groupIds, g.id, e.target.checked))} />{g.name}
              <span className="text-xs text-slate-400">({g.screens.length} شاشة)</span>
            </label></li>
          ))}
        </ul>
      </section>

      <div>
        <button type="button" onClick={() => void submit()}
          className="h-9 px-5 rounded-lg bg-primary-700 text-white text-sm font-medium hover:bg-primary-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          إنشاء المستخدم
        </button>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, ArrowRight, Briefcase, CalendarClock, CheckCircle2, Clock, Coins, FileSpreadsheet, Fingerprint,
  LayoutGrid, Phone, Printer, Save, Search, ShieldAlert, ShieldCheck, UserRound, Undo2, CalendarDays, IdCard, FolderOpen, Wallet, TimerReset,
} from "lucide-react";
import { Badge, Button, Modal } from "../../../shared/ui";
import { useWindowDirty, useWindowManager } from "../../../shared/windows/WindowManagerContext";
import type { HrEmployee, HrShiftAssignment } from "../types";
import { STATUS_LABEL, STATUS_TONE, GENDER_OPTIONS, MARITAL_OPTIONS, CONTRACT_OPTIONS, PAY_METHOD_OPTIONS, LEAVE_KIND_OPTIONS, LATE_METHOD_OPTIONS, optionLabel, type EmployeeProfile } from "../types/employeeProfile";
import { listClassifications, listEmployees, updateEmployee } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import { loadStoredAttendance } from "../services/attendanceRecords";
import { employeeSchedule, assignmentsLabel } from "../services/employeeSchedule";
import { ARABIC_MONTHS, DAY_STATUS_LABEL, formatTime12, isoLocal } from "../services/attendanceDetails";
import {
  fmtDate, grossSalary, lastPenalty, leaveUsed, loadAllProfiles, loadProfile, money, netSalary, newId, penaltiesTotal, saveProfile,
} from "../services/employeeProfileStore";
import { downloadText, printHtml, reportToCsv, reportToHtml, type ReportDoc } from "../services/employeeProfileExport";
import { StatCard } from "../components/employeeProfile/ProfileUi";
import {
  AttendanceTab, BasicTab, BiometricTab, JobTab, OverviewTab, PenaltiesTab, SalaryTab, ShiftsTab, monthDetailsFor,
  type CardCtx, type EmpDraft, type TabId,
} from "../components/employeeProfile/ProfileTabs";

const TABS: { id: TabId; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "ملخص الملف", icon: <LayoutGrid className="w-4 h-4" /> },
  { id: "basic", label: "البيانات الأساسية", icon: <UserRound className="w-4 h-4" /> },
  { id: "job", label: "البيانات الوظيفية", icon: <Briefcase className="w-4 h-4" /> },
  { id: "salary", label: "الراتب والاستحقاقات", icon: <Coins className="w-4 h-4" /> },
  { id: "attendance", label: "الحضور والإجازات", icon: <Clock className="w-4 h-4" /> },
  { id: "penalties", label: "الجزاءات والاستقطاعات", icon: <ShieldAlert className="w-4 h-4" /> },
  { id: "shifts", label: "الشيفتات ومواعيد العمل", icon: <CalendarClock className="w-4 h-4" /> },
  { id: "biometric", label: "البصمة والصلاحيات", icon: <Fingerprint className="w-4 h-4" /> },
];

const toDraft = (e: HrEmployee): EmpDraft => ({
  name: e.name, zkCode: e.zkCode, classification: e.classification ?? "", isDoctor: !!e.isDoctor,
  shiftAssignments: (e.shiftAssignments ?? []).map((a) => ({ shiftId: a.shiftId, days: [...a.days] })),
});

const normAssign = (a: HrShiftAssignment[]): string =>
  JSON.stringify([...a].map((x) => ({ s: x.shiftId, d: [...x.days].sort((p, q) => p - q) })).sort((p, q) => p.s.localeCompare(q.s)));

// ───────────────────────────── الصفحة: اختيار الموظف
export default function EmployeeProfilePage() {
  const [params] = useSearchParams();
  const [employees] = useState(() => listEmployees());
  // الموظف المطلوب من الرابط (?id=) أو أول موظف؛ التبديل داخل الشاشة بحالة محلية.
  const [selectedId, setSelectedId] = useState(() => {
    const fromUrl = params.get("id");
    return employees.find((e) => e.id === fromUrl)?.id ?? employees[0]?.id ?? "";
  });

  if (employees.length === 0 || !selectedId) {
    return (
      <div className="max-w-xl mx-auto mt-16 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
        <UserRound className="w-10 h-10 mx-auto text-slate-300 mb-3" />
        <h1 className="text-page-title text-slate-800 dark:text-slate-100">كارت الموظف</h1>
        <p className="text-sm text-slate-500 mt-2">لا يوجد موظفون مسجلون بعد. أضف موظفاً أولاً ليظهر ملفه هنا.</p>
        <Link to="/settings/hr/add-employee" className="inline-flex items-center mt-4 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium h-9 px-4 rounded-lg">إضافة موظف</Link>
      </div>
    );
  }
  return <EmployeeCard key={selectedId} employeeId={selectedId} onSelect={setSelectedId} />;
}

interface ConfirmState { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }

// ───────────────────────────── كارت الموظف
function EmployeeCard({ employeeId, onSelect }: { employeeId: string; onSelect: (id: string) => void }) {
  const { openScreen } = useWindowManager();
  const [employees, setEmployees] = useState<HrEmployee[]>(() => listEmployees());
  const shifts = useMemo(() => listShifts(), []);
  const records = useMemo(() => loadStoredAttendance(), []);
  const classifications = useMemo(() => listClassifications(), []);
  const stored = employees.find((e) => e.id === employeeId) as HrEmployee;

  const [base, setBase] = useState(() => ({ emp: toDraft(stored), profile: loadProfile(employeeId) }));
  const [emp, setEmpState] = useState<EmpDraft>(base.emp);
  const [profile, setProfileState] = useState<EmployeeProfile>(base.profile);
  const [tab, setTab] = useState<TabId>("overview");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [profilesVersion, setProfilesVersion] = useState(0);

  const dirty = JSON.stringify({ emp, profile }) !== JSON.stringify(base);
  useWindowDirty(dirty);

  const setEmp = (patch: Partial<EmpDraft>) => { setEmpState((c) => ({ ...c, ...patch })); setMsg(null); };
  const setProfile = (patch: Partial<EmployeeProfile>) => { setProfileState((c) => ({ ...c, ...patch })); setMsg(null); };

  const schedule = useMemo(
    () => employeeSchedule({ ...stored, shiftAssignments: emp.shiftAssignments }, shifts),
    [stored, emp.shiftAssignments, shifts],
  );
  const ctx: CardCtx = { employeeId, emp, setEmp, profile, setProfile, employees, shifts, classifications, records, schedule };

  const now = new Date();
  const month = useMemo(
    () => monthDetailsFor(ctx, now.getFullYear(), now.getMonth() + 1),
    [records, schedule, employeeId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ── الإجراءات
  function validate(): string | null {
    if (profile.nationalId && !/^\d{14}$/.test(profile.nationalId)) return "الرقم القومي يجب أن يكون 14 رقماً.";
    if (profile.email && !/^\S+@\S+\.\S+$/.test(profile.email)) return "صيغة البريد الإلكتروني غير صحيحة.";
    if (profile.contractStart && profile.contractEnd && profile.contractEnd < profile.contractStart) return "نهاية العقد قبل بدايته.";
    if (profile.shiftAssignStart && profile.shiftAssignEnd && profile.shiftAssignEnd < profile.shiftAssignStart) return "نهاية التكليف بالشيفت قبل بدايته.";
    return null;
  }

  function handleSave() {
    const invalid = validate();
    if (invalid) { setMsg({ ok: false, text: invalid }); return; }
    // 1) بيانات الموظف الحالية عبر الخدمة الحالية (تتحقق من تكرار الكود وسلامة الشيفتات).
    const r = updateEmployee(employeeId, {
      name: emp.name, zkCode: emp.zkCode, classification: emp.classification, isDoctor: emp.isDoctor, shiftAssignments: emp.shiftAssignments,
    });
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    // 2) البيانات الإضافية + سجل تغيير الشيفتات.
    const nowIso = isoLocal(new Date());
    const changed = normAssign(emp.shiftAssignments) !== normAssign(base.emp.shiftAssignments);
    const next: EmployeeProfile = {
      ...profile,
      shiftLog: changed
        ? [{ id: newId("sh"), at: nowIso, summary: `من: ${assignmentsLabel(base.emp.shiftAssignments, shifts) || "بدون شيفت"} ← إلى: ${assignmentsLabel(emp.shiftAssignments, shifts) || "بدون شيفت"}` }, ...profile.shiftLog]
        : profile.shiftLog,
      updatedAt: nowIso,
    };
    const fresh = listEmployees();
    setEmployees(fresh);
    const savedEmp = toDraft(fresh.find((e) => e.id === employeeId) ?? stored);
    if (!saveProfile(employeeId, next)) {
      setBase((b) => ({ ...b, emp: savedEmp }));
      setEmpState(savedEmp);
      setMsg({ ok: false, text: "حُفظت بيانات الموظف الأساسية، لكن تعذّر حفظ باقي بيانات الكارت (مساحة التخزين غير متاحة)." });
      return;
    }
    setBase({ emp: savedEmp, profile: next });
    setEmpState(savedEmp);
    setProfileState(next);
    setProfilesVersion((v) => v + 1);
    setMsg({ ok: true, text: "تم حفظ التعديلات بنجاح." });
  }

  function handleCancel() {
    if (!dirty) return;
    setConfirm({
      title: "إلغاء التعديلات", message: "سيتم التراجع عن كل التعديلات غير المحفوظة والعودة لآخر نسخة محفوظة.",
      confirmLabel: "إلغاء التعديلات", danger: true,
      onConfirm: () => { setEmpState(base.emp); setProfileState(base.profile); setMsg({ ok: true, text: "تم التراجع عن التعديلات." }); },
    });
  }

  const guard = (go: () => void, what: string) => {
    if (!dirty) { go(); return; }
    setConfirm({ title: "تغييرات غير محفوظة", message: `يوجد تعديلات لم تُحفظ بعد وستُفقد عند ${what}.`, confirmLabel: "متابعة بدون حفظ", danger: true, onConfirm: go });
  };

  function buildDoc(full: boolean): ReportDoc {
    const p = profile;
    const manager = employees.find((e) => e.id === p.managerId)?.name ?? "";
    const monthLabel = `${ARABIC_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    const sections: ReportDoc["sections"] = [
      { title: "البيانات الأساسية", rows: [
        ["الاسم بالكامل", emp.name], ["الرقم القومي", p.nationalId], ["تاريخ الميلاد", p.birthDate ? fmtDate(p.birthDate) : ""],
        ["النوع", optionLabel(GENDER_OPTIONS, p.gender)], ["الحالة الاجتماعية", optionLabel(MARITAL_OPTIONS, p.maritalStatus)],
        ["رقم الهاتف", p.phone], ["البريد الإلكتروني", p.email], ["العنوان", p.address],
        ["جهة اتصال الطوارئ", [p.emergencyName, p.emergencyRelation, p.emergencyPhone].filter(Boolean).join(" - ")],
      ] },
      { title: "البيانات الوظيفية", rows: [
        ["كود الموظف", p.employeeCode], ["رقم الملف", p.fileNumber], ["الحالة الوظيفية", STATUS_LABEL[p.status]],
        ["تاريخ التعيين", p.hireDate ? fmtDate(p.hireDate) : ""], ["تاريخ استلام العمل", p.startDate ? fmtDate(p.startDate) : ""],
        ["القسم", p.department], ["الوظيفة", p.jobTitle], ["الدرجة الوظيفية", p.grade], ["المدير المباشر", manager],
        ["التصنيف", emp.classification], ["طبيب", emp.isDoctor ? "نعم" : "لا"],
        ["نوع التعاقد", optionLabel(CONTRACT_OPTIONS, p.contractType)], ["مدة العقد", p.contractDuration],
        ["بداية العقد", p.contractStart ? fmtDate(p.contractStart) : ""], ["نهاية العقد", p.contractEnd ? fmtDate(p.contractEnd) : ""],
      ] },
      { title: "الراتب والاستحقاقات", rows: [
        ["الراتب الأساسي", money(p.baseSalary)], ["البدلات", money(p.allowances)], ["الحوافز", money(p.incentives)], ["المكافآت", money(p.bonuses)],
        ["إجمالي الراتب", money(grossSalary(p))], ["الاستقطاعات الثابتة", money(p.fixedDeductions)], ["الصافي بعد الاستقطاعات الثابتة", money(netSalary(p))],
        ["طريقة الصرف", optionLabel(PAY_METHOD_OPTIONS, p.payMethod)], ...(p.payMethod === "bank" ? [["البنك", p.bankName], ["رقم الحساب", p.bankAccount]] as [string, string][] : []),
      ] },
      { title: "الإجازات والأرصدة", rows: [
        ["الرصيد السنوي", String(p.annualLeaveTotal)], ["المستخدم هذا العام", String(leaveUsed(p, "annual", now.getFullYear()))],
        ["الرصيد المرضي", String(p.sickLeaveTotal)], ["المستخدم هذا العام", String(leaveUsed(p, "sick", now.getFullYear()))],
        ["نظام التأخير", p.lateSystem], ["فترة السماح (دقيقة)", String(p.graceMinutes)], ["طريقة الحساب", optionLabel(LATE_METHOD_OPTIONS, p.lateMethod)],
      ], table: { head: ["النوع", "من", "إلى", "الأيام", "ملاحظة"], body: p.leaves.map((l) => [optionLabel(LEAVE_KIND_OPTIONS, l.kind), fmtDate(l.from), fmtDate(l.to), String(l.days), l.note]) } },
      { title: "الجزاءات والاستقطاعات", rows: [["إجمالي الاستقطاعات", money(penaltiesTotal(p))]],
        table: { head: ["النوع", "التاريخ", "القيمة", "السبب"], body: p.penalties.map((x) => [x.type, fmtDate(x.date), x.amount ? money(x.amount) : "", x.reason]) } },
      { title: "الشيفتات ومواعيد العمل", rows: [["الشيفتات المسندة", assignmentsLabel(emp.shiftAssignments, shifts)]],
        table: { head: ["الشيفت", "اليوم", "الحضور", "الانصراف"], body: schedule.map((d) => [d.systemName, ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"][d.day], d.checkIn, d.checkOut]) } },
      { title: "البصمة والصلاحيات", rows: [
        ["كود ZK", emp.zkCode], ["البصمة", p.biometricActive ? "مفعّلة" : "موقوفة"], ["اسم المستخدم", p.username], ["الدور", p.userRole],
      ] },
    ];
    if (full) {
      sections.push({
        title: `سجل الحضور — ${monthLabel}`,
        rows: [["أيام العمل", String(month.stats.workingDays)], ["أيام الحضور", String(month.stats.presentDays)], ["أيام التأخير", String(month.stats.lateDays)], ["أيام الغياب", String(month.stats.absentDays)]],
        table: { head: ["التاريخ", "اليوم", "الحالة", "الحضور", "الانصراف", "التأخير (د)"],
          body: month.days.map((d) => [fmtDate(d.date), d.weekday, DAY_STATUS_LABEL[d.status], formatTime12(d.shifts[0]?.actualIn ?? null), formatTime12(d.shifts[d.shifts.length - 1]?.actualOut ?? null), d.lateMinutes ? String(d.lateMinutes) : ""]) },
      });
    }
    return { title: full ? `تقرير الموظف — ${emp.name}` : `كارت الموظف — ${emp.name}`, subtitle: `${STATUS_LABEL[p.status]} · ${[p.jobTitle, p.department].filter(Boolean).join(" - ")} · ${fmtDate(isoLocal(new Date()))}`, sections };
  }

  const doPrint = () => printHtml(reportToHtml(buildDoc(false), profile.photo || undefined));
  const doReport = () => {
    downloadText(reportToCsv(buildDoc(true)), `employee-report_${emp.zkCode || employeeId}_${isoLocal(new Date()).slice(0, 10)}.csv`);
  };

  // ── البحث
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const allProfiles = useMemo(() => loadAllProfiles(), [profilesVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return employees.filter((e) => {
      const pr = allProfiles[e.id];
      return [e.name, e.zkCode, pr?.employeeCode ?? "", pr?.fileNumber ?? ""].some((v) => v.toLowerCase().includes(t));
    }).slice(0, 8);
  }, [q, employees, allProfiles]);
  useEffect(() => {
    function onDown(e: MouseEvent) { if (!searchRef.current?.contains(e.target as Node)) setSearchOpen(false); }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);
  function choose(id: string) {
    setSearchOpen(false); setQ("");
    if (id === employeeId) return;
    guard(() => onSelect(id), "الانتقال إلى موظف آخر");
  }

  const p = profile;
  const annualRemaining = p.annualLeaveTotal - leaveUsed(p, "annual", now.getFullYear());
  const lastPn = lastPenalty(p);
  const chips: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <IdCard className="w-4 h-4" />, label: "كود الموظف", value: p.employeeCode },
    { icon: <FolderOpen className="w-4 h-4" />, label: "رقم الملف", value: p.fileNumber },
    { icon: <CalendarDays className="w-4 h-4" />, label: "تاريخ التعيين", value: p.hireDate ? fmtDate(p.hireDate) : "" },
    { icon: <Phone className="w-4 h-4" />, label: "رقم الهاتف", value: p.phone },
  ];

  return (
    <div className="flex flex-col gap-4 w-full pb-2">
      {/* الهيدر */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="w-20 h-20 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
            {p.photo ? <img src={p.photo} alt="" className="w-full h-full object-cover" /> : <UserRound className="w-9 h-9 text-slate-400" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-page-title text-slate-800 dark:text-slate-100 truncate">{emp.name || "—"}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{[p.jobTitle, p.department].filter(Boolean).join(" – ") || "لم يُحدد المسمى الوظيفي والقسم"}</p>
            <div className="mt-1.5"><Badge tone={STATUS_TONE[p.status]} dot>{STATUS_LABEL[p.status]}</Badge></div>
          </div>
          <div ref={searchRef} className="relative w-full sm:w-72">
            <Search aria-hidden="true" className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)}
              aria-label="بحث عن موظف" placeholder="بحث بالاسم أو الكود أو رقم الملف…"
              className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 ps-9 pe-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400" />
            {searchOpen && q.trim() && (
              <ul role="listbox" className="absolute z-30 mt-1 w-full max-h-64 overflow-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-1">
                {results.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">لا توجد نتائج</li>}
                {results.map((e) => (
                  <li key={e.id}>
                    <button type="button" role="option" aria-selected={e.id === employeeId} onClick={() => choose(e.id)}
                      className="w-full text-start px-3 py-2 rounded-lg text-sm hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-between gap-2">
                      <span className="truncate">{e.name}</span>
                      <span className="text-xs text-slate-400 tabular-nums">{allProfiles[e.id]?.employeeCode || e.zkCode}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {chips.map((c) => (
            <div key={c.label} className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 px-3 py-2">
              <span className="w-8 h-8 rounded-lg bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-400 flex items-center justify-center shrink-0">{c.icon}</span>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{c.label}</div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums truncate" dir="ltr" style={{ textAlign: "right" }}>{c.value || "—"}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* التبويبات */}
      <nav aria-label="أقسام ملف الموظف" className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
            className={`inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-2 rounded-xl text-sm border transition-colors
              ${tab === t.id ? "bg-primary-700 border-primary-700 text-white font-semibold" : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
            {t.icon}{t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <section aria-label="ملخص إعدادات الموظف" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <StatCard tone="amber" icon={<Wallet className="w-5 h-5" />} label="الراتب الأساسي" value={money(p.baseSalary)} />
            <StatCard tone="teal" icon={<CalendarClock className="w-5 h-5" />} label="الشيفت الحالي" value={<span className="text-sm">{assignmentsLabel(emp.shiftAssignments, shifts) || "غير مسند"}</span>} />
            <StatCard tone="sky" icon={<ShieldCheck className="w-5 h-5" />} label="نظام التأخير المطبق" value={<span className="text-sm">{p.lateSystem || "—"}</span>} />
            <StatCard tone="emerald" icon={<TimerReset className="w-5 h-5" />} label="دقائق سماح التأخير" value={p.graceMinutes} />
            <StatCard tone="violet" icon={<CalendarDays className="w-5 h-5" />} label="رصيد الإجازات السنوي" value={annualRemaining} sub="يوم متبقٍ" />
            <StatCard tone="slate" icon={<Clock className="w-5 h-5" />} label={`التأخير في ${ARABIC_MONTHS[now.getMonth()]}`} value={month.stats.lateDays} sub="مرة" />
            <StatCard tone="rose" icon={<ShieldAlert className="w-5 h-5" />} label="الجزاءات والاستقطاعات" value={p.penalties.length} sub={lastPn ? money(penaltiesTotal(p)) : undefined} />
          </section>
          <OverviewTab ctx={ctx} month={month} onGoto={setTab} />
        </>
      )}
      {tab === "basic" && <BasicTab ctx={ctx} />}
      {tab === "job" && <JobTab ctx={ctx} />}
      {tab === "salary" && <SalaryTab ctx={ctx} />}
      {tab === "attendance" && <AttendanceTab ctx={ctx} />}
      {tab === "penalties" && <PenaltiesTab ctx={ctx} />}
      {tab === "shifts" && <ShiftsTab ctx={ctx} />}
      {tab === "biometric" && <BiometricTab ctx={ctx} />}

      {/* الإجراءات */}
      <div className="sticky bottom-0 z-20 -mx-1 px-1 py-2 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur border-t border-slate-200 dark:border-slate-800">
        {msg && (
          <p role="status" className={`mb-2 flex items-center gap-2 text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
            {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}{msg.text}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Save className="w-4 h-4" />} onClick={handleSave} disabled={!dirty}>حفظ التعديلات</Button>
          <Button variant="outline" icon={<Undo2 className="w-4 h-4" />} onClick={handleCancel} disabled={!dirty}>إلغاء</Button>
          <Button variant="outline" icon={<ArrowRight className="w-4 h-4" />} onClick={() => guard(() => openScreen("/settings/hr/employees"), "العودة لتوزيع شيفتات الموظفين")}>عودة لتوزيع شيفتات الموظفين</Button>
          <span className="flex-1" />
          <Button variant="outline" icon={<Printer className="w-4 h-4" />} onClick={doPrint}>طباعة الكارت</Button>
          <Button variant="outline" icon={<FileSpreadsheet className="w-4 h-4" />} onClick={doReport}>تقرير الموظف</Button>
        </div>
      </div>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title} icon={<AlertTriangle className="w-4 h-4" />} size="sm"
        footer={confirm && (
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirm(null)}>رجوع</Button>
            <Button variant={confirm.danger ? "danger" : "primary"} size="sm" onClick={() => { const run = confirm.onConfirm; setConfirm(null); run(); }}>{confirm.confirmLabel}</Button>
          </>
        )}>
        {confirm && <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{confirm.message}</p>}
      </Modal>
    </div>
  );
}

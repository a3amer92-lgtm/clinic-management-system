import { useMemo, useState, type ReactNode } from "react";
import { Camera, ChevronLeft, ChevronRight, Plus, Trash2, UserRound } from "lucide-react";
import { Badge, Button, Input, Select } from "../../../../shared/ui";
import type { AttendanceRecord, HrEmployee, HrShiftAssignment, HrShiftSystem, ScheduledDay } from "../../types";
import {
  CONTRACT_OPTIONS, GENDER_OPTIONS, LATE_METHOD_OPTIONS, LEAVE_KIND_OPTIONS, MARITAL_OPTIONS, PAY_METHOD_OPTIONS,
  STATUS_LABEL, optionLabel, type EmployeeProfile, type EmploymentStatus, type LeaveKind,
} from "../../types/employeeProfile";
import {
  daysBetween, fmtDate, grossSalary, lastLeave, lastPenalty, leaveUsed, money, netSalary, newId, penaltiesTotal,
} from "../../services/employeeProfileStore";
import {
  ARABIC_MONTHS, DAY_STATUS_LABEL, buildMonthDetails, computeCoverage, formatDuration, formatTime12, isoLocal,
  type DayStatus, type MonthDetails,
} from "../../services/attendanceDetails";
import { DAY_NAMES } from "../../services/shiftsStore";
import { officialHolidayMapFor } from "../../services/officialHolidaysStore";
import { endsNextDay } from "../../services/shiftTime";
import { assignmentsLabel } from "../../services/employeeSchedule";
import EmployeeShiftsField from "../EmployeeShiftsField";
import { resizeImage } from "../../services/employeeProfileExport";
import { FormGrid, KV, Section, tableCell, tableHead } from "./ProfileUi";

/** الجزء المحرَّر من بيانات HrEmployee (يُحفظ عبر updateEmployee الحالية). */
export interface EmpDraft {
  name: string;
  zkCode: string;
  classification: string;
  isDoctor: boolean;
  shiftAssignments: HrShiftAssignment[];
}

export interface CardCtx {
  employeeId: string;
  emp: EmpDraft;
  setEmp: (patch: Partial<EmpDraft>) => void;
  profile: EmployeeProfile;
  setProfile: (patch: Partial<EmployeeProfile>) => void;
  employees: HrEmployee[];
  shifts: HrShiftSystem[];
  classifications: string[];
  records: AttendanceRecord[];
  schedule: ScheduledDay[];
}

export type TabId = "overview" | "basic" | "job" | "salary" | "attendance" | "penalties" | "shifts" | "biometric";

/** تفاصيل شهر للموظف الحالي من نفس خدمة «تفاصيل الحضور والانصراف» (بدون أي منطق جديد). */
export function monthDetailsFor(ctx: CardCtx, year: number, month: number): MonthDetails {
  const punchTimes = ctx.records.filter((r) => r.employeeId === ctx.employeeId).map((r) => r.recordTime);
  const coverage = computeCoverage(ctx.records.map((r) => r.recordTime));
  return buildMonthDetails({
    year, month, schedule: ctx.schedule, punchTimes, coverage, now: isoLocal(new Date()),
    officialHolidays: officialHolidayMapFor(ctx.employeeId),
  });
}

const num = (v: string): number => (v === "" ? 0 : Number(v) || 0);
const today = (): string => new Date().toISOString().slice(0, 10);

function NumField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <Input label={suffix ? `${label} (${suffix})` : label} type="number" min={0} step="any" dir="ltr" className="text-right"
      value={value === 0 ? "" : value} placeholder="0" onChange={(e) => onChange(num(e.target.value))} />
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-center text-sm text-slate-400 py-6">{children}</p>;
}

// ───────────────────────────── البيانات الأساسية
export function BasicTab({ ctx }: { ctx: CardCtx }) {
  const { emp, setEmp, profile: p, setProfile } = ctx;
  const [photoError, setPhotoError] = useState("");

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError("");
    try { setProfile({ photo: await resizeImage(file) }); }
    catch (e) { setPhotoError(e instanceof Error ? e.message : "تعذّر رفع الصورة."); }
  }

  return (
    <div className="flex flex-col gap-4">
      <Section title="البيانات الشخصية" icon={<UserRound className="w-4 h-4" />}>
        <div className="flex flex-col sm:flex-row gap-5">
          <div className="flex flex-col items-center gap-2 shrink-0">
            <div className="w-28 h-28 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              {p.photo ? <img src={p.photo} alt="صورة الموظف" className="w-full h-full object-cover" /> : <UserRound className="w-12 h-12 text-slate-400" />}
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-primary-700 dark:text-primary-400 cursor-pointer hover:underline">
              <Camera className="w-3.5 h-3.5" /> {p.photo ? "تغيير الصورة" : "رفع صورة"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {p.photo && <button type="button" className="text-xs text-rose-600 hover:underline" onClick={() => setProfile({ photo: "" })}>إزالة الصورة</button>}
            {photoError && <span role="alert" className="text-xs text-rose-600">{photoError}</span>}
          </div>
          <div className="flex-1 min-w-0">
            <FormGrid>
              <Input label="الاسم بالكامل" required value={emp.name} onChange={(e) => setEmp({ name: e.target.value })} />
              <Input label="الرقم القومي" inputMode="numeric" maxLength={14} dir="ltr" className="text-right" value={p.nationalId}
                onChange={(e) => setProfile({ nationalId: e.target.value.replace(/\D/g, "") })} />
              <Input label="تاريخ الميلاد" type="date" value={p.birthDate} onChange={(e) => setProfile({ birthDate: e.target.value })} />
              <Select label="النوع" options={GENDER_OPTIONS} placeholder="— اختر —" value={p.gender} onChange={(e) => setProfile({ gender: e.target.value })} />
              <Select label="الحالة الاجتماعية" options={MARITAL_OPTIONS} placeholder="— اختر —" value={p.maritalStatus} onChange={(e) => setProfile({ maritalStatus: e.target.value })} />
              <Input label="رقم الهاتف" type="tel" dir="ltr" className="text-right" value={p.phone} onChange={(e) => setProfile({ phone: e.target.value })} />
              <Input label="البريد الإلكتروني" type="email" dir="ltr" className="text-right" value={p.email} onChange={(e) => setProfile({ email: e.target.value })} />
              <div className="sm:col-span-2">
                <Input label="العنوان" value={p.address} onChange={(e) => setProfile({ address: e.target.value })} />
              </div>
            </FormGrid>
          </div>
        </div>
      </Section>

      <Section title="بيانات التواصل في حالات الطوارئ">
        <FormGrid>
          <Input label="الاسم" value={p.emergencyName} onChange={(e) => setProfile({ emergencyName: e.target.value })} />
          <Input label="صلة القرابة" value={p.emergencyRelation} onChange={(e) => setProfile({ emergencyRelation: e.target.value })} />
          <Input label="رقم الهاتف" type="tel" dir="ltr" className="text-right" value={p.emergencyPhone} onChange={(e) => setProfile({ emergencyPhone: e.target.value })} />
        </FormGrid>
      </Section>
    </div>
  );
}

// ───────────────────────────── البيانات الوظيفية
export function JobTab({ ctx }: { ctx: CardCtx }) {
  const { emp, setEmp, profile: p, setProfile, employees, classifications } = ctx;
  const statusOptions = (Object.keys(STATUS_LABEL) as EmploymentStatus[]).map((k) => ({ value: k, label: STATUS_LABEL[k] }));
  const managers = employees.filter((e) => e.id !== ctx.employeeId).map((e) => ({ value: e.id, label: e.name }));
  return (
    <div className="flex flex-col gap-4">
      <Section title="بيانات الوظيفة">
        <FormGrid>
          <Input label="كود الموظف" dir="ltr" className="text-right" value={p.employeeCode} onChange={(e) => setProfile({ employeeCode: e.target.value })} />
          <Input label="رقم الملف" dir="ltr" className="text-right" value={p.fileNumber} onChange={(e) => setProfile({ fileNumber: e.target.value })} />
          <Select label="الحالة الوظيفية" options={statusOptions} value={p.status} onChange={(e) => setProfile({ status: e.target.value as EmploymentStatus })} />
          <Input label="تاريخ التعيين" type="date" value={p.hireDate} onChange={(e) => setProfile({ hireDate: e.target.value })} />
          <Input label="تاريخ استلام العمل" type="date" value={p.startDate} onChange={(e) => setProfile({ startDate: e.target.value })} />
          <Input label="الإدارة / القسم" value={p.department} onChange={(e) => setProfile({ department: e.target.value })} />
          <Input label="الوظيفة" value={p.jobTitle} onChange={(e) => setProfile({ jobTitle: e.target.value })} />
          <Input label="الدرجة الوظيفية" value={p.grade} onChange={(e) => setProfile({ grade: e.target.value })} />
          <Select label="المدير المباشر" options={managers} placeholder="— بدون —" value={p.managerId} onChange={(e) => setProfile({ managerId: e.target.value })} />
          <div>
            <Input label="التصنيف" list="card-classifications" placeholder="مثال: موظف اتصالات" value={emp.classification} onChange={(e) => setEmp({ classification: e.target.value })} />
            <datalist id="card-classifications">{classifications.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer sm:pt-7">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={emp.isDoctor} onChange={(e) => setEmp({ isDoctor: e.target.checked })} /> طبيب
          </label>
        </FormGrid>
      </Section>
      <Section title="العقد">
        <FormGrid cols={4}>
          <Select label="نوع التعاقد" options={CONTRACT_OPTIONS} placeholder="— اختر —" value={p.contractType} onChange={(e) => setProfile({ contractType: e.target.value })} />
          <Input label="مدة العقد" placeholder="مثال: سنة" value={p.contractDuration} onChange={(e) => setProfile({ contractDuration: e.target.value })} />
          <Input label="بداية العقد" type="date" value={p.contractStart} onChange={(e) => setProfile({ contractStart: e.target.value })} />
          <Input label="نهاية العقد" type="date" value={p.contractEnd} onChange={(e) => setProfile({ contractEnd: e.target.value })} />
        </FormGrid>
      </Section>
    </div>
  );
}

// ───────────────────────────── الراتب والاستحقاقات
export function SalaryTab({ ctx }: { ctx: CardCtx }) {
  const { profile: p, setProfile } = ctx;
  return (
    <div className="flex flex-col gap-4">
      <Section title="الراتب والاستحقاقات">
        <FormGrid>
          <NumField label="الراتب الأساسي" suffix="ج.م" value={p.baseSalary} onChange={(n) => setProfile({ baseSalary: n })} />
          <NumField label="البدلات" suffix="ج.م" value={p.allowances} onChange={(n) => setProfile({ allowances: n })} />
          <NumField label="الحوافز" suffix="ج.م" value={p.incentives} onChange={(n) => setProfile({ incentives: n })} />
          <NumField label="المكافآت" suffix="ج.م" value={p.bonuses} onChange={(n) => setProfile({ bonuses: n })} />
          <NumField label="الاستقطاعات الثابتة" suffix="ج.م" value={p.fixedDeductions} onChange={(n) => setProfile({ fixedDeductions: n })} />
        </FormGrid>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-primary-50 dark:bg-primary-950/30 border border-primary-200 dark:border-primary-900 px-4 py-2.5 flex items-center justify-between">
            <span className="text-sm text-slate-600 dark:text-slate-300">إجمالي الراتب</span>
            <span className="font-bold text-primary-800 dark:text-primary-300 tabular-nums">{money(grossSalary(p))}</span>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 flex items-center justify-between">
            <span className="text-sm text-slate-600 dark:text-slate-300">الصافي بعد الاستقطاعات الثابتة</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">{money(netSalary(p))}</span>
          </div>
        </div>
      </Section>
      <Section title="طريقة صرف الراتب">
        <FormGrid>
          <Select label="طريقة الصرف" options={PAY_METHOD_OPTIONS} placeholder="— اختر —" value={p.payMethod} onChange={(e) => setProfile({ payMethod: e.target.value })} />
          {p.payMethod === "bank" && (
            <>
              <Input label="اسم البنك" value={p.bankName} onChange={(e) => setProfile({ bankName: e.target.value })} />
              <Input label="رقم الحساب / IBAN" dir="ltr" className="text-right" value={p.bankAccount} onChange={(e) => setProfile({ bankAccount: e.target.value })} />
            </>
          )}
        </FormGrid>
      </Section>
    </div>
  );
}

// ───────────────────────────── الحضور والإجازات
const DAY_TONE: Partial<Record<DayStatus, "emerald" | "amber" | "rose" | "slate" | "sky">> = {
  present: "emerald", late: "amber", absent: "rose", leave: "sky", rest: "slate", holiday: "slate",
};

export function AttendanceTab({ ctx }: { ctx: CardCtx }) {
  const { profile: p, setProfile } = ctx;
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const details = useMemo(() => monthDetailsFor(ctx, ym.y, ym.m), [ctx.records, ctx.schedule, ctx.employeeId, ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const [leave, setLeave] = useState({ kind: "annual" as LeaveKind, from: today(), to: today(), note: "" });
  const [leaveError, setLeaveError] = useState("");
  const year = now.getFullYear();

  const shiftMonth = (d: number) => setYm((c) => {
    const t = new Date(c.y, c.m - 1 + d, 1);
    return { y: t.getFullYear(), m: t.getMonth() + 1 };
  });

  function addLeave() {
    const days = daysBetween(leave.from, leave.to);
    if (!days) { setLeaveError("تأكد من تواريخ الإجازة (النهاية بعد البداية)."); return; }
    setLeaveError("");
    setProfile({ leaves: [{ id: newId("lv"), kind: leave.kind, from: leave.from, to: leave.to, days, note: leave.note.trim() }, ...p.leaves] });
    setLeave({ ...leave, note: "" });
  }

  const s = details.stats;
  const annualUsed = leaveUsed(p, "annual", year), sickUsed = leaveUsed(p, "sick", year);
  return (
    <div className="flex flex-col gap-4">
      <Section title="نظام التأخير">
        <FormGrid cols={4}>
          <Input label="نظام التأخير المطبق" placeholder="مثال: النظام الإداري" value={p.lateSystem} onChange={(e) => setProfile({ lateSystem: e.target.value })} />
          <NumField label="فترة السماح" suffix="دقيقة" value={p.graceMinutes} onChange={(n) => setProfile({ graceMinutes: n })} />
          <Select label="طريقة الحساب" options={LATE_METHOD_OPTIONS} placeholder="— اختر —" value={p.lateMethod} onChange={(e) => setProfile({ lateMethod: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <NumField label="معامل الدرجة 1" value={p.lateFactor1} onChange={(n) => setProfile({ lateFactor1: n })} />
            <NumField label="معامل الدرجة 2" value={p.lateFactor2} onChange={(n) => setProfile({ lateFactor2: n })} />
          </div>
        </FormGrid>
      </Section>

      <Section title="أرصدة الإجازات">
        <FormGrid cols={4}>
          <NumField label="رصيد الإجازات السنوية" suffix="يوم" value={p.annualLeaveTotal} onChange={(n) => setProfile({ annualLeaveTotal: n })} />
          <NumField label="رصيد الإجازات المرضية" suffix="يوم" value={p.sickLeaveTotal} onChange={(n) => setProfile({ sickLeaveTotal: n })} />
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm self-end">
            <div className="text-xs text-slate-500">سنوية ({year})</div>
            <div className="font-semibold tabular-nums">مستخدم {annualUsed} · متبقٍ {p.annualLeaveTotal - annualUsed}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm self-end">
            <div className="text-xs text-slate-500">مرضية ({year})</div>
            <div className="font-semibold tabular-nums">مستخدم {sickUsed} · متبقٍ {p.sickLeaveTotal - sickUsed}</div>
          </div>
        </FormGrid>

        <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200 mt-5 mb-2">تسجيل إجازة</h4>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36"><Select label="النوع" options={LEAVE_KIND_OPTIONS} value={leave.kind} onChange={(e) => setLeave({ ...leave, kind: e.target.value as LeaveKind })} /></div>
          <div className="w-40"><Input label="من" type="date" value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} /></div>
          <div className="w-40"><Input label="إلى" type="date" value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} /></div>
          <div className="flex-1 min-w-40"><Input label="ملاحظة" value={leave.note} onChange={(e) => setLeave({ ...leave, note: e.target.value })} /></div>
          <Button size="md" icon={<Plus className="w-4 h-4" />} onClick={addLeave}>إضافة</Button>
        </div>
        {leaveError && <p role="alert" className="text-xs text-rose-600 mt-2">{leaveError}</p>}
        <div className="mt-3 overflow-auto max-h-56">
          <table className="w-full border-collapse">
            <thead><tr><th className={tableHead}>النوع</th><th className={tableHead}>من</th><th className={tableHead}>إلى</th><th className={tableHead}>الأيام</th><th className={tableHead}>ملاحظة</th><th className={`${tableHead} w-12`}></th></tr></thead>
            <tbody>
              {p.leaves.length === 0 && <tr><td colSpan={6} className={`${tableCell} text-slate-400`}>لا توجد إجازات مسجلة</td></tr>}
              {p.leaves.map((l) => (
                <tr key={l.id}>
                  <td className={tableCell}>{optionLabel(LEAVE_KIND_OPTIONS, l.kind)}</td>
                  <td className={`${tableCell} tabular-nums`}>{fmtDate(l.from)}</td>
                  <td className={`${tableCell} tabular-nums`}>{fmtDate(l.to)}</td>
                  <td className={`${tableCell} tabular-nums`}>{l.days}</td>
                  <td className={tableCell}>{l.note || "—"}</td>
                  <td className={tableCell}>
                    <button type="button" aria-label="حذف الإجازة" className="text-rose-600 hover:bg-rose-50 rounded-md p-1" onClick={() => setProfile({ leaves: p.leaves.filter((x) => x.id !== l.id) })}><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="جدول الحضور والانصراف"
        icon={undefined}>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div className="inline-flex items-center gap-1">
            <button type="button" aria-label="الشهر السابق" className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => shiftMonth(-1)}><ChevronRight className="w-4 h-4" /></button>
            <span className="min-w-32 text-center text-sm font-bold text-slate-700 dark:text-slate-200">{ARABIC_MONTHS[ym.m - 1]} {ym.y}</span>
            <button type="button" aria-label="الشهر التالي" className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => shiftMonth(1)}><ChevronLeft className="w-4 h-4" /></button>
          </div>
          <Badge tone="slate">أيام العمل {s.workingDays}</Badge>
          <Badge tone="emerald">حضور {s.presentDays}</Badge>
          <Badge tone="amber">تأخير {s.lateDays} يوم · {formatDuration(s.lateMinutes)}</Badge>
          <Badge tone="rose">غياب {s.absentDays}</Badge>
        </div>
        {ctx.schedule.length === 0 ? <Empty>لا يوجد شيفت مسند لهذا الموظف — أسنده من تبويب «الشيفتات ومواعيد العمل».</Empty> : (
          <div className="overflow-auto max-h-96">
            <table className="w-full border-collapse">
              <thead className="sticky top-0"><tr>
                <th className={tableHead}>التاريخ</th><th className={tableHead}>اليوم</th><th className={tableHead}>الحالة</th>
                <th className={tableHead}>الحضور</th><th className={tableHead}>الانصراف</th><th className={tableHead}>التأخير</th>
              </tr></thead>
              <tbody>
                {details.days.map((d) => (
                  <tr key={d.date}>
                    <td className={`${tableCell} tabular-nums`}>{fmtDate(d.date)}</td>
                    <td className={tableCell}>{d.weekday}</td>
                    <td className={tableCell}><Badge size="sm" tone={DAY_TONE[d.status] ?? "slate"}>{DAY_STATUS_LABEL[d.status]}</Badge></td>
                    <td className={tableCell}>{formatTime12(d.shifts[0]?.actualIn ?? null)}</td>
                    <td className={tableCell}>{formatTime12(d.shifts[d.shifts.length - 1]?.actualOut ?? null)}</td>
                    <td className={`${tableCell} tabular-nums`}>{d.lateMinutes ? formatDuration(d.lateMinutes) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

// ───────────────────────────── الجزاءات والاستقطاعات
const PENALTY_TYPES = ["لفت نظر", "إنذار أول", "إنذار ثاني", "إنذار نهائي", "خصم أيام", "خصم مبلغ"];

export function PenaltiesTab({ ctx }: { ctx: CardCtx }) {
  const { profile: p, setProfile } = ctx;
  const now = new Date();
  const month = useMemo(() => monthDetailsFor(ctx, now.getFullYear(), now.getMonth() + 1), [ctx.records, ctx.schedule, ctx.employeeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState({ type: "", date: today(), amount: 0, reason: "" });
  const [error, setError] = useState("");
  const last = lastPenalty(p);

  function add() {
    if (!f.type.trim()) { setError("حدد نوع الجزاء."); return; }
    if (!f.date) { setError("حدد تاريخ الجزاء."); return; }
    setError("");
    setProfile({ penalties: [{ id: newId("pn"), type: f.type.trim(), date: f.date, amount: f.amount, reason: f.reason.trim() }, ...p.penalties] });
    setF({ ...f, type: "", amount: 0, reason: "" });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {([
          ["مرات التأخير هذا الشهر", `${month.stats.lateDays} مرة`],
          ["عدد الجزاءات", String(p.penalties.length)],
          ["آخر جزاء", last ? `${last.type} · ${fmtDate(last.date)}` : "—"],
          ["إجمالي الاستقطاعات", money(penaltiesTotal(p))],
        ] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">{k}</div>
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">{v}</div>
          </div>
        ))}
      </div>

      <Section title="تسجيل جزاء">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Input label="نوع الجزاء" list="card-penalty-types" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} />
            <datalist id="card-penalty-types">{PENALTY_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
          <div className="w-40"><Input label="التاريخ" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="w-36"><NumField label="قيمة الاستقطاع" suffix="ج.م" value={f.amount} onChange={(n) => setF({ ...f, amount: n })} /></div>
          <div className="flex-1 min-w-48"><Input label="السبب" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
          <Button icon={<Plus className="w-4 h-4" />} onClick={add}>إضافة</Button>
        </div>
        {error && <p role="alert" className="text-xs text-rose-600 mt-2">{error}</p>}
      </Section>

      <Section title="سجل الجزاءات">
        <div className="overflow-auto max-h-80">
          <table className="w-full border-collapse">
            <thead><tr><th className={tableHead}>النوع</th><th className={tableHead}>التاريخ</th><th className={tableHead}>القيمة</th><th className={tableHead}>السبب</th><th className={`${tableHead} w-12`}></th></tr></thead>
            <tbody>
              {p.penalties.length === 0 && <tr><td colSpan={5} className={`${tableCell} text-slate-400`}>لا توجد جزاءات مسجلة</td></tr>}
              {p.penalties.map((x) => (
                <tr key={x.id}>
                  <td className={tableCell}><Badge size="sm" tone="amber">{x.type}</Badge></td>
                  <td className={`${tableCell} tabular-nums`}>{fmtDate(x.date)}</td>
                  <td className={`${tableCell} tabular-nums`}>{x.amount ? money(x.amount) : "—"}</td>
                  <td className={tableCell}>{x.reason || "—"}</td>
                  <td className={tableCell}>
                    <button type="button" aria-label="حذف الجزاء" className="text-rose-600 hover:bg-rose-50 rounded-md p-1" onClick={() => setProfile({ penalties: p.penalties.filter((y) => y.id !== x.id) })}><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

// ───────────────────────────── الشيفتات ومواعيد العمل
export function ShiftsTab({ ctx }: { ctx: CardCtx }) {
  const { emp, setEmp, profile: p, setProfile, shifts, schedule } = ctx;
  const assigned = emp.shiftAssignments.map((a) => shifts.find((s) => s.id === a.shiftId)).filter((s): s is HrShiftSystem => !!s);
  return (
    <div className="flex flex-col gap-4">
      <Section title="الشيفتات المسندة">
        <EmployeeShiftsField value={emp.shiftAssignments} onChange={(shiftAssignments) => setEmp({ shiftAssignments })} shifts={shifts} />
      </Section>

      <Section title="مواعيد العمل">
        <div className="overflow-auto max-h-64">
          <table className="w-full border-collapse">
            <thead><tr><th className={tableHead}>الشيفت</th><th className={tableHead}>اليوم</th><th className={tableHead}>الحضور</th><th className={tableHead}>الانصراف</th></tr></thead>
            <tbody>
              {schedule.length === 0 && <tr><td colSpan={4} className={`${tableCell} text-slate-400`}>لا توجد مواعيد (لا شيفت مسند)</td></tr>}
              {schedule.map((d) => (
                <tr key={`${d.systemId}-${d.day}-${d.checkIn}`}>
                  <td className={tableCell}>{d.systemName}{p.primaryShiftId === d.systemId && <span className="ms-1 text-[10px] text-primary-700">(أساسي)</span>}</td>
                  <td className={tableCell}>{DAY_NAMES[d.day]}</td>
                  <td className={`${tableCell} tabular-nums`}>{d.checkIn}</td>
                  <td className={`${tableCell} tabular-nums`}>{d.checkOut}{endsNextDay(d.checkIn, d.checkOut) ? " (اليوم التالي)" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="إعدادات التكليف">
        <FormGrid cols={4}>
          <Select label="الشيفت الأساسي" options={assigned.map((s) => ({ value: s.id, label: s.name }))} placeholder="— بدون —"
            value={assigned.some((s) => s.id === p.primaryShiftId) ? p.primaryShiftId : ""} onChange={(e) => setProfile({ primaryShiftId: e.target.value })} />
          <Input label="بداية التكليف" type="date" value={p.shiftAssignStart} onChange={(e) => setProfile({ shiftAssignStart: e.target.value })} />
          <Input label="نهاية التكليف" type="date" value={p.shiftAssignEnd} onChange={(e) => setProfile({ shiftAssignEnd: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="الراحة من" type="time" value={p.breakStart} onChange={(e) => setProfile({ breakStart: e.target.value })} />
            <Input label="الراحة إلى" type="time" value={p.breakEnd} onChange={(e) => setProfile({ breakEnd: e.target.value })} />
          </div>
        </FormGrid>
      </Section>

      <Section title="سجل تغييرات الشيفتات">
        {p.shiftLog.length === 0 ? <Empty>لا توجد تغييرات مسجلة بعد. تُسجَّل تلقائياً عند حفظ تعديل الشيفتات.</Empty> : (
          <ul className="flex flex-col gap-1.5">
            {p.shiftLog.map((l) => (
              <li key={l.id} className="text-sm flex flex-wrap gap-x-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                <span className="text-slate-500 tabular-nums shrink-0">{fmtDate(l.at)} {l.at.slice(11, 16)}</span>
                <span className="text-slate-800 dark:text-slate-100">{l.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

// ───────────────────────────── البصمة والصلاحيات
export function BiometricTab({ ctx }: { ctx: CardCtx }) {
  const { emp, setEmp, profile: p, setProfile, records, employeeId } = ctx;
  const mine = records.filter((r) => r.employeeId === employeeId);
  const devices = [...new Set(mine.map((r) => r.deviceLabel).filter(Boolean))];
  const lastPunch = mine.reduce<string>((a, r) => (r.recordTime > a ? r.recordTime : a), "");
  const linked = emp.zkCode.trim() !== "";
  return (
    <div className="flex flex-col gap-4">
      <Section title="بصمة الموظف">
        <FormGrid>
          <Input label="رقم الموظف على جهاز البصمة (كود ZK)" required dir="ltr" className="text-right" value={emp.zkCode} onChange={(e) => setEmp({ zkCode: e.target.value })} />
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer sm:pt-7">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={p.biometricActive} onChange={(e) => setProfile({ biometricActive: e.target.checked })} /> البصمة مفعّلة
          </label>
        </FormGrid>
        <div className="mt-4">
          <KV rows={[
            ["حالة الربط", <Badge key="l" size="sm" tone={linked ? "emerald" : "rose"}>{linked ? "مرتبط بكود على الجهاز" : "غير مرتبط"}</Badge>],
            ["حالة التفعيل", <Badge key="a" size="sm" tone={p.biometricActive ? "emerald" : "slate"}>{p.biometricActive ? "مفعّلة" : "موقوفة"}</Badge>],
            ["جهاز البصمة", devices.join("، ")],
            ["عدد الحركات المسجلة", String(mine.length)],
            ["آخر حركة", lastPunch ? `${fmtDate(lastPunch)} ${lastPunch.slice(11, 16)}` : ""],
          ]} />
        </div>
      </Section>
      <Section title="حساب المستخدم والصلاحيات">
        <FormGrid cols={2}>
          <Input label="اسم المستخدم المرتبط" dir="ltr" className="text-right" value={p.username} onChange={(e) => setProfile({ username: e.target.value })} />
          <Input label="الدور" value={p.userRole} onChange={(e) => setProfile({ userRole: e.target.value })} />
        </FormGrid>
        <p className="text-xs text-slate-400 mt-3">بيانات تعريفية للربط فقط؛ لا تمنح ولا تغيّر أي صلاحية في النظام.</p>
      </Section>
    </div>
  );
}

// ───────────────────────────── ملخص الملف (الشاشة الرئيسية)
export function OverviewTab({ ctx, month, onGoto }: { ctx: CardCtx; month: MonthDetails; onGoto: (t: TabId) => void }) {
  const { emp, profile: p, schedule, shifts } = ctx;
  const year = new Date().getFullYear();
  const last = lastLeave(p), lastPn = lastPenalty(p);
  const primary = schedule.find((d) => d.systemId === p.primaryShiftId) ?? schedule[0];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Section title="البيانات الأساسية" onEdit={() => onGoto("basic")}>
        <KV rows={[["الاسم بالكامل", emp.name], ["الرقم القومي", p.nationalId], ["رقم الهاتف", p.phone], ["العنوان", p.address]]} />
      </Section>
      <Section title="الإجازات والأرصدة" onEdit={() => onGoto("attendance")}>
        <KV rows={[
          ["رصيد الإجازات السنوي", `${p.annualLeaveTotal - leaveUsed(p, "annual", year)} يوم`],
          ["رصيد الإجازات المرضية", `${p.sickLeaveTotal - leaveUsed(p, "sick", year)} يوم`],
          ["آخر إجازة", last ? `${last.days} أيام · ${fmtDate(last.from)}` : ""],
        ]} />
      </Section>
      <Section title="معلومات إضافية" onEdit={() => onGoto("job")}>
        <KV rows={[["الدرجة الوظيفية", p.grade], ["القسم", p.department], ["التصنيف", emp.classification], ["تاريخ آخر تحديث", p.updatedAt ? `${fmtDate(p.updatedAt)} ${p.updatedAt.slice(11, 16)}` : ""]]} />
      </Section>
      <Section title="الحضور والتأخير" onEdit={() => onGoto("attendance")}>
        <KV rows={[
          ["نظام التأخير المطبق", p.lateSystem], ["فترة السماح", p.graceMinutes ? `${p.graceMinutes} دقائق` : ""],
          ["طريقة الحساب", optionLabel(LATE_METHOD_OPTIONS, p.lateMethod)],
          ["معامل الدرجة الأولى", String(p.lateFactor1)], ["معامل الدرجة الثانية", String(p.lateFactor2)],
        ]} />
      </Section>
      <Section title="الجزاءات والاستقطاعات" onEdit={() => onGoto("penalties")}>
        <KV rows={[
          ["مرات التأخير هذا الشهر", `${month.stats.lateDays} مرة`],
          ["آخر جزاء", lastPn?.type ?? ""], ["إجمالي الاستقطاعات", money(penaltiesTotal(p))],
        ]} />
      </Section>
      <Section title="الشيفتات ومواعيد العمل" onEdit={() => onGoto("shifts")}>
        <KV rows={[
          ["جدول العمل", assignmentsLabel(emp.shiftAssignments, shifts)],
          ["وقت الحضور", primary?.checkIn ?? ""], ["وقت الانصراف", primary?.checkOut ?? ""],
        ]} />
      </Section>
      <Section title="الراتب والاستحقاقات" onEdit={() => onGoto("salary")} className="lg:col-span-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8">
          <KV rows={[["الراتب الأساسي", money(p.baseSalary)]]} />
          <KV rows={[["البدلات", money(p.allowances)]]} />
          <KV rows={[["إجمالي الراتب", money(grossSalary(p))]]} />
        </div>
      </Section>
    </div>
  );
}

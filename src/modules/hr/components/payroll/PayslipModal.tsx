import { useState } from "react";
import {
  AlertTriangle, Briefcase, Building2, CalendarDays, Clock, FileText, Printer, UserRound, Users, Wallet, XCircle, LogOut, PlusCircle, Umbrella,
} from "lucide-react";
import { Badge, Button, Modal } from "../../../../shared/ui";
import { formatHours } from "../../services/attendanceDetails";
import { CALC_STATUS_LABEL, type EmployeePayroll, type LineCategory, type PayrollDayRow } from "../../services/payrollCalc";
import { currencyLabel, monthLabel } from "../../services/payrollPrint";
import type { PayrollSettings } from "../../services/payrollSettingsStore";
import { CategoryValue, Money } from "./payrollUi";
import { STATUS_TONE } from "./payrollUiHelpers";

export interface SlipMeta { year: number; month: number; settings: PayrollSettings; approved: boolean }

type Tab = "slip" | "days";

/** مقاسات مدمجة (نفس مقاسات شاشة الخصومات والإضافات): أزرار 28px ونص 11.5px، محلياً داخل هذه النافذة فقط. */
const SLIP_VARS = "[--ui-button-height-sm:1.75rem] [--ui-font-size-control:11.5px]";

function InfoTile({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-1 dark:border-slate-800 dark:bg-slate-800/40">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-400">{icon}</span>
      <div className="min-w-0">
        <div className="text-[11px] leading-4 text-slate-500 dark:text-slate-400">{label}</div>
        <div className="truncate text-xs leading-4 font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">{children}</div>
      </div>
    </div>
  );
}

function Panel({ title, icon, tone, children }: { title: string; icon: React.ReactNode; tone: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
      <h4 className={`flex items-center gap-1.5 border-b border-slate-200 px-2 py-1 text-xs font-(weight:--ui-font-weight-semibold) dark:border-slate-800 ${tone}`}>
        {icon}{title}
      </h4>
      <dl className="divide-y divide-slate-100 dark:divide-slate-800">{children}</dl>
    </section>
  );
}

function Row({ label, children, strong = false, sub = false }: { label: string; children: React.ReactNode; strong?: boolean; sub?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-2 px-2 py-1 text-xs ${strong ? "bg-slate-50 font-(weight:--ui-font-weight-semibold) dark:bg-slate-800/60" : ""} ${sub ? "ps-4 text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200"}`}>
      <dt>{label}</dt>
      <dd className="shrink-0">{children}</dd>
    </div>
  );
}

const dayTone: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  late: "bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300",
  absent: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  leave: "bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300",
  unpaidLeave: "bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950/40 dark:text-fuchsia-300",
};
const dayToneOf = (s: string) => dayTone[s] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
const min = (n: number) => (n > 0 ? `${n} د` : "—");

function DaysTable({ rows }: { rows: PayrollDayRow[] }) {
  const th = "px-1.5 py-1 text-center text-[11px] font-(weight:--ui-font-weight-semibold) text-white bg-blue-900 dark:bg-blue-950 whitespace-nowrap";
  const td = "px-1.5 py-0.5 text-center text-xs tabular-nums border-t border-slate-100 dark:border-slate-800 whitespace-nowrap";
  return (
    <div className="max-h-[48vh] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
      <table className="w-full min-w-[760px] border-collapse">
        <thead className="sticky top-0 z-10">
          <tr>
            {["التاريخ", "اليوم", "حالة الحضور", "وقت الحضور", "وقت الانصراف", "التأخير", "الانصراف المبكر", "ساعات العمل", "الإضافي", "الغياب", "الإجازة"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <td className={td}><span dir="ltr">{r.date.replace(/-/g, "/")}</span></td>
              <td className={td}>{r.weekday}</td>
              <td className={td}><span className={`inline-flex min-w-16 justify-center rounded-md px-1.5 text-[11px] leading-4 font-(weight:--ui-font-weight-medium) ${dayToneOf(r.status)}`}>{r.statusLabel}</span></td>
              <td className={td}>{r.checkIn ?? "—"}</td>
              <td className={td}>{r.checkOut ?? "—"}</td>
              <td className={td}>{min(r.lateMinutes)}</td>
              <td className={td}>{min(r.earlyMinutes)}</td>
              <td className={td}>{r.workedMinutes === null ? "—" : formatHours(r.workedMinutes)}</td>
              <td className={td}>{r.overtimeMinutes ? `${r.overtimeMinutes} د` : "—"}</td>
              <td className={td}>{r.absent ? <span className="font-(weight:--ui-font-weight-semibold) text-rose-700 dark:text-rose-400">غائب</span> : "—"}</td>
              <td className={td}>{r.leaveType || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PayslipModal({ employee, meta, onClose, onPrint }: {
  employee: EmployeePayroll | null; meta: SlipMeta; onClose: () => void; onPrint: (e: EmployeePayroll) => void;
}) {
  const [tab, setTab] = useState<Tab>("slip");
  const e = employee;
  const cur = currencyLabel(meta.settings.general.currency);
  const a = e?.attendance;
  const lines = (cat: LineCategory) => (e ? e.lines.filter((l) => l.category === cat) : []);
  const hasData = !!e && e.days.some((d) => d.checkIn || d.checkOut || d.status === "absent" || d.status === "leave" || d.status === "unpaidLeave");

  return (
    <Modal
      open={!!e} onClose={onClose} size="full" title="تفاصيل راتب الموظف" icon={<FileText className="size-4" aria-hidden />}
      subtitle={e ? `${monthLabel(meta.year, meta.month)} — ${meta.approved ? "رواتب معتمدة" : "مسودة غير معتمدة"}` : undefined}
      footer={e && (
        <div className={`flex w-full flex-wrap items-center justify-between gap-2 ${SLIP_VARS}`}>
          <div className="flex w-full items-center justify-between gap-2 rounded-lg bg-blue-900 px-3 py-1.5 text-white dark:bg-blue-950">
            <Button size="sm" variant="outline" icon={<Printer className="size-3.5" aria-hidden />} onClick={() => onPrint(e)}>طباعة القسيمة</Button>
            <div className="flex items-center gap-2">
              <Wallet className="size-4" aria-hidden />
              <span className="text-xs">صافي الراتب:</span>
              <span className="text-sm font-(weight:--ui-font-weight-semibold)">
                {e.net === null ? <span className="text-amber-300">غير متاح</span> : <span dir="ltr" className="tabular-nums">{cur} {Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(e.net)}</span>}
              </span>
            </div>
          </div>
        </div>
      )}
    >
      {e && a && (
        <div className={`flex flex-col gap-2 ${SLIP_VARS}`}>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            <InfoTile icon={<UserRound className="size-3.5" aria-hidden />} label={`كود ZK: ${e.zkCode}`}>{e.name}</InfoTile>
            <InfoTile icon={<Building2 className="size-3.5" aria-hidden />} label="القسم">{e.department || "—"}</InfoTile>
            <InfoTile icon={<Briefcase className="size-3.5" aria-hidden />} label="المسمى الوظيفي">{e.jobTitle || "—"}</InfoTile>
            <InfoTile icon={<Wallet className="size-3.5" aria-hidden />} label="نوع الراتب">{e.basisLabel}</InfoTile>
            <InfoTile icon={<CalendarDays className="size-3.5" aria-hidden />} label="الشهر / السنة">{monthLabel(meta.year, meta.month)}</InfoTile>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">حالة الاحتساب</span>
              <Badge tone={STATUS_TONE[e.status]} size="sm" dot>{CALC_STATUS_LABEL[e.status]}</Badge>
            </div>
          </div>

          {e.issues.length > 0 && (
            <div role="alert" className={`rounded-lg border px-2 py-1 text-[11.5px] ${e.status === "ineligible"
              ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
              : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"}`}>
              <div className="mb-(--ui-space-1) flex items-center gap-(--ui-space-2) font-(weight:--ui-font-weight-semibold)"><AlertTriangle className="size-3.5" aria-hidden />{e.status === "ineligible" ? "لا يمكن احتساب هذا الراتب:" : "يحتاج المراجعة قبل الاعتماد:"}</div>
              <ul className="list-disc ps-(--ui-space-5)">{e.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
            </div>
          )}

          <div role="tablist" aria-label="أقسام قسيمة الراتب" className="flex gap-(--ui-space-1) border-b border-slate-200 dark:border-slate-800">
            {([["slip", "القسيمة", FileText], ["days", "أيام الشهر", CalendarDays]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`-mb-px inline-flex h-7 items-center gap-1.5 rounded-t-md border border-b-0 px-3 text-xs font-(weight:--ui-font-weight-medium) focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  tab === id ? "border-slate-200 bg-white text-primary-700 dark:border-slate-700 dark:bg-slate-900 dark:text-primary-300" : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400"}`}>
                <Icon className="size-3.5" aria-hidden />{label}
              </button>
            ))}
          </div>

          {tab === "slip" ? (
            <div className="grid gap-2 lg:grid-cols-3" role="tabpanel">
              <Panel title="ملخص الحضور" icon={<Users className="size-3.5" aria-hidden />} tone="bg-slate-50 text-slate-800 dark:bg-slate-800/50 dark:text-slate-100">
                <Row label="أيام العمل">{a.workDays} يوم</Row>
                <Row label="ساعات العمل">{formatHours(a.workedMinutes)} ساعة</Row>
                <Row label="الغياب"><span className="inline-flex items-center gap-(--ui-space-1)"><XCircle className="size-3.5 text-rose-500" aria-hidden />{a.absentDays} يوم</span></Row>
                <Row label="التأخير"><span className="inline-flex items-center gap-(--ui-space-1)"><Clock className="size-3.5 text-orange-500" aria-hidden />{a.lateDays} يوم ({a.lateMinutes} د)</span></Row>
                <Row label="الانصراف المبكر"><span className="inline-flex items-center gap-(--ui-space-1)"><LogOut className="size-3.5 text-sky-500" aria-hidden />{a.earlyMinutes} د</span></Row>
                <Row label="الإضافي (حضور)"><span className="inline-flex items-center gap-(--ui-space-1)"><PlusCircle className="size-3.5 text-emerald-500" aria-hidden />{formatHours(a.overtimeMinutes)} ساعة</span></Row>
                <Row label="الإجازات"><span className="inline-flex items-center gap-(--ui-space-1)"><Umbrella className="size-3.5 text-violet-500" aria-hidden />{a.leaveDays} يوم (بدون راتب: {a.unpaidLeaveDays})</span></Row>
              </Panel>

              <Panel title={`المستحقات (${cur})`} icon={<PlusCircle className="size-3.5 text-emerald-600" aria-hidden />} tone="bg-emerald-50/60 text-slate-800 dark:bg-emerald-950/20 dark:text-slate-100">
                <Row label="الراتب الأساسي"><CategoryValue e={e} cat="basic" /></Row>
                <Row label="البدلات"><CategoryValue e={e} cat="allowance" /></Row>
                {lines("allowance").map((l, k) => <Row key={`a${k}`} label={l.label} sub><Money value={l.amount} /></Row>)}
                <Row label="المكافآت والحوافز"><CategoryValue e={e} cat="incentive" /></Row>
                {lines("incentive").map((l, k) => <Row key={`i${k}`} label={l.label} sub><Money value={l.amount} /></Row>)}
                <Row label="الإضافي"><CategoryValue e={e} cat="overtime" /></Row>
                {lines("payItem").filter((l) => l.group === "earning").map((l, k) => <Row key={`pe${k}`} label={`${l.label} (استحقاق)`} sub><Money value={l.amount} /></Row>)}
                {(e.unavailableItems ?? []).filter((u) => u.kind === "earning").map((u) => <Row key={`ue${u.id}`} label={u.name} sub><span className="text-amber-700 dark:text-amber-400" title={u.reason}>غير مُعدّ: {u.reason}</span></Row>)}
                <Row label="إجمالي المستحقات" strong><Money value={e.totalEarnings} strong /></Row>
              </Panel>

              <Panel title={`الاستقطاعات (${cur})`} icon={<XCircle className="size-3.5 text-rose-600" aria-hidden />} tone="bg-rose-50/60 text-slate-800 dark:bg-rose-950/20 dark:text-slate-100">
                <Row label="خصم الغياب"><CategoryValue e={e} cat="absence" /></Row>
                <Row label="خصم التأخير"><CategoryValue e={e} cat="late" /></Row>
                <Row label="خصم الانصراف المبكر"><CategoryValue e={e} cat="earlyLeave" /></Row>
                <Row label="خصم إجازة بدون راتب"><CategoryValue e={e} cat="unpaidLeave" /></Row>
                <Row label="خصم أذونات إضافية"><CategoryValue e={e} cat="permissionDeduction" /></Row>
                <Row label="خصومات أخرى (حركات)"><CategoryValue e={e} cat="movementDeduction" /></Row>
                {lines("movementDeduction").map((l, k) => <Row key={`m${k}`} label={l.label} sub><Money value={l.amount} /></Row>)}
                {lines("payItem").filter((l) => l.group === "deduction").map((l, k) => <Row key={`pd${k}`} label={`${l.label} (استقطاع)`} sub><Money value={l.amount} /></Row>)}
                {(e.unavailableItems ?? []).filter((u) => u.kind === "deduction").map((u) => <Row key={`ud${u.id}`} label={u.name} sub><span className="text-amber-700 dark:text-amber-400" title={u.reason}>غير مُعدّ: {u.reason}</span></Row>)}
                {e.notConfigured.map((n) => <Row key={n} label={n}><span className="text-amber-700 dark:text-amber-400" title="لا توجد قواعد أو مصادر بيانات لهذا البند؛ لم يدخل الحساب.">غير مُعدّة</span></Row>)}
                <Row label="إجمالي الاستقطاعات" strong><Money value={e.totalDeductions} strong /></Row>
              </Panel>
            </div>
          ) : (
            <div role="tabpanel" className="flex flex-col gap-1.5">
              {!hasData && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11.5px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                  لا توجد سجلات حضور لهذا الشهر؛ تُعرض الأيام كما هي دون افتراض أي حضور أو غياب.
                </p>
              )}
              <DaysTable rows={e.days} />
              {e.notes.length > 0 && <ul className="list-disc ps-(--ui-space-5) text-(length:--ui-font-size-helper) text-slate-500 dark:text-slate-400">{e.notes.map((n, k) => <li key={k}>{n}</li>)}</ul>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

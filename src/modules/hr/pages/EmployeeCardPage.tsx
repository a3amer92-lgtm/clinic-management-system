import { useMemo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, Briefcase, Calculator, CheckCircle2, FolderOpen, IdCard, Info, ListPlus, NotebookText,
  Plus, Save, Search, Settings, Trash2, UserPlus, X,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { listEmployees, updateEmployee } from "../services/employeeDirectory";
import { listSalarySystems } from "../services/salarySystemsStore";
import { listLateSystems } from "../services/lateSystemsStore";
import { listLeaveSystems } from "../services/leaveSystemsStore";
import { listPermissionSystems } from "../services/permissionSystemsStore";
import { listDepartments } from "../../settings/services/organizationStore";
import { listShifts } from "../services/shiftsStore";
import { listMaster } from "../../settings/services/masterDataStore";
import { basisFromName, emptyCardData, hasCardData, loadCardData, usedValues } from "../services/employeeCardStore";
import { createEmployeeCard, createEmployeeWithCard, employeeHasCard, nextCardCode, saveEmployeeCard } from "../services/employeeLinks";
import { missingRequiredFields, type RequiredCardKey } from "../services/employeeCardRequired";
import EmployeeCardPickerDialog from "../components/EmployeeCardPickerDialog";
import EmployeeKpiPanel from "../components/EmployeeKpiPanel";
import { loadEmployeeKpis } from "../services/employeeKpis";
import EmployeeCardSearchDialog from "../components/EmployeeCardSearchDialog";
import { useHeaderShortcuts } from "../components/useHeaderShortcuts";
import { useToolbarActions } from "../../../shared/context/ToolbarContext";
import { Button } from "../../../shared/ui";
import { BASIC_SALARY_LINE_ID, SALARY_CALC_TRIGGERS, computeSalaryFields, fmtMoney, fmtPlain, hourlyFromSalary, minuteFromHourly, parseAmount, syncBasicLineOnLoad, withBasicSalaryLine } from "../services/salaryCalc";
import { activeItemsFor, CALC_METHOD_LABEL, itemAppliesTo, KIND_LABEL, listPayrollItems, type PayrollItemDef } from "../services/payrollItemsStore";
import type { EmployeeCardData } from "../types/employeeCard";
import type { HrEmployee } from "../types";
import { useWindowDirty, useWindowManager } from "../../../shared/windows/WindowManagerContext";
import "./EmployeeCardPage.css";

/**
 * الإعدادات ← الموارد البشرية ← كارت الموظف.
 * تخطيط متجاوب يعتمد على توكنز التصميم الموحدة (--ui-*) بدون إحداثيات مطلقة أو zoom،
 * مع الحفاظ على نفس ترتيب الحقول والأقسام والهوية البصرية.
 */

type Draft = EmployeeCardData & { name: string; zkCode: string };
type StrKey = { [K in keyof Draft]-?: Draft[K] extends string ? K : never }[keyof Draft];
type BoolKey = { [K in keyof Draft]-?: Draft[K] extends boolean ? K : never }[keyof Draft];

function blankDraft(): Draft {
  return { ...emptyCardData(), name: "", zkCode: "", code: nextCardCode() }; // كود تسلسلي تلقائي لكل كارت جديد
}

function buildDraft(emp: HrEmployee | null): Draft {
  if (!emp) return blankDraft();
  const card = loadCardData(emp.id);
  // موظف بلا كارت (إنشاء كارت له): يُقترح له الكود التسلسلي التالي. الكروت المحفوظة لا يتغير كودها.
  if (!hasCardData(emp.id)) card.code = nextCardCode();
  const kind = emp.isDoctor ? "doctor" : card.kind === "doctor" ? "regular" : card.kind;
  return { ...card, kind, name: emp.name, zkCode: emp.zkCode, lines: syncBasicLineOnLoad(card.lines, card.salaryAmount) };
}

const num = parseAmount;
/** المبالغ المكتوبة في الكارت تُعرض بلا فاصل آلاف وبلا «.00» زائدة (20000 تبقى 20000). */
const fmt2 = fmtPlain;
/** تنسيق الرقم عند ترك الحقل (يترك القيمة كما هي لو لم تكن رقماً). */
function format(s: string, kind: "money" | "dec2"): string {
  const n = num(s);
  if (!Number.isFinite(n)) return s;
  return kind === "money" ? fmt2(n) : n.toFixed(2);
}
function ageFrom(birth: string): string | null {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(birth.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age -= 1;
  return age >= 0 && age < 150 ? String(age) : null;
}

/** حقول المرتب التي تُفحص عند تعديلها (الفارغ مسموح). */
const SALARY_FIELDS = ["salaryAmount", "hourlyRate", "shiftValueA", "shiftValueB", "shiftValueC", "shiftRateA", "shiftRateB", "shiftRateC", "monthlyWorkDays", "dailyWorkHours"] as const;
type SalaryField = (typeof SALARY_FIELDS)[number];
function salaryError(k: SalaryField, v: string): string | null {
  if (!v.trim()) return null;
  const n = num(v);
  if (k === "monthlyWorkDays") return n > 0 && n <= 31 ? null : "أيام العمل شهرياً: من 1 إلى 31.";
  if (k === "dailyWorkHours") return n > 0 && n <= 24 ? null : "ساعات العمل اليومية: أكبر من 0 وحتى 24.";
  return n >= 0 ? null : "القيمة يجب أن تكون رقماً غير سالب.";
}

/* ---------------- عناصر العرض ---------------- */

interface Ctx {
  d: Draft;
  set: (k: StrKey, v: string) => void;
  setBool: (k: BoolKey, v: boolean) => void;
  errors: Partial<Record<"name" | "zkCode" | RequiredCardKey | SalaryField, string>>;
}

function F({
  c, k, cls = "ec-line", align, list, readOnly, fmtKind, type = "text", value, ltr, bold, placeholder, label, className = "",
}: {
  c: Ctx; k?: StrKey; cls?: string; align?: "center" | "left"; list?: string; readOnly?: boolean;
  fmtKind?: "money" | "dec2"; type?: "text" | "password"; value?: string; ltr?: boolean; bold?: boolean;
  placeholder?: string; label?: string; className?: string;
}) {
  const err = k ? c.errors[k as keyof Ctx["errors"]] : undefined;
  return (
    <input
      type={type}
      className={`${cls} ${align === "center" ? "ec-center" : ""} ${ltr ? "ec-ltr" : ""} ${bold ? "ec-bold" : ""} ${err ? "ec-err" : ""} ${className}`}
      value={value ?? (k ? c.d[k] : "")}
      readOnly={readOnly}
      list={list}
      title={err}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={!!err}
      autoComplete="off"
      spellCheck={false}
      onChange={k && !readOnly ? (e) => c.set(k, e.target.value) : undefined}
      onBlur={k && fmtKind && !readOnly ? (e) => { const v = format(e.target.value, fmtKind); if (v !== e.target.value) c.set(k, v); } : undefined}
    />
  );
}

/** صف حقل قياسي داخل الشبكة: تسمية على اليمين + حقل يملأ المساحة المتبقية. */
function FieldRow({
  label, blue, bold, labelW = "w-[74px]", children, className = "",
}: {
  label: ReactNode; blue?: boolean; bold?: boolean; labelW?: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`}>
      <span className={`ec-lbl shrink-0 ${labelW} ${blue ? "blue" : ""} ${bold ? "bold" : ""}`}>{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * قيمة الدقيقة. المخزَّن يبقى «قيمة الساعة» (hourlyRate) كما هو،
 * فكل الحسابات الأخرى (التأخير، الحركات، المسير) لا تتغير: الدقيقة = الساعة ÷ 60.
 * - الوضع العادي (أنظمة الشيفتات): عرض وإدخال، والإدخال يُحوَّل إلى الساعة (× 60).
 * - readOnly (نظام «عدد ساعات»): عرض فقط من قيمة الساعة المُدخلة، ولا يمكن تعديله.
 */
function MinuteRateField({ c, placeholder, readOnly }: { c: Ctx; placeholder?: string; readOnly?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const derived = minuteFromHourly(c.d.hourlyRate);
  if (readOnly) {
    return (
      <input
        type="text"
        readOnly
        tabIndex={-1}
        className="ec-grey ec-center tabular-nums"
        style={{ cursor: "default", pointerEvents: "none" }}
        value={derived ?? ""}
        placeholder={placeholder}
        aria-label="قيمة الدقيقة"
        autoComplete="off"
        spellCheck={false}
      />
    );
  }
  const shown = derived ?? c.d.hourlyRate; // عرض فقط: منزلتان عشريتان
  const err = c.errors.hourlyRate;
  return (
    <input
      type="text"
      className={`ec-box ec-center tabular-nums ${err ? "ec-err" : ""}`}
      value={text ?? shown}
      placeholder={placeholder}
      aria-label="قيمة الدقيقة"
      aria-invalid={!!err}
      title={err}
      autoComplete="off"
      spellCheck={false}
      onFocus={() => setText(shown)}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => {
        const raw = e.target.value.trim();
        setText(null);
        if (raw === shown) return; // لم يُعدَّل النص المعروض: لا نكتب فوق قيمة الساعة المخزَّنة (حتى لا تضيع دقتها بالتقريب)
        if (raw === "") { c.set("hourlyRate", ""); return; }
        const m = parseAmount(raw);
        c.set("hourlyRate", Number.isFinite(m) ? format((m * 60).toFixed(2), "money") : raw);
      }}
    />
  );
}

/** قائمة أنظمة التأخير الفعالة؛ القيمة الحالية تبقى ظاهرة حتى لو أُوقفت أو كانت مكتوبة سابقاً. */
function LateSystemSelect({ c }: { c: Ctx }) {
  const [systems, setSystems] = useState(listLateSystems);
  useEffect(() => { setSystems(listLateSystems()); }, []);
  const linked = systems.find((s) => (c.d.lateSystemId ? s.id === c.d.lateSystemId : s.name === c.d.lateSystem));
  const value = linked?.id ?? (c.d.lateSystem ? "__text" : "");
  return (
    <select
      aria-label="نظام التأخير"
      className={`ec-box ${c.errors.lateSystem ? "ec-err" : ""}`}
      title={c.errors.lateSystem}
      value={value}
      onChange={(e) => {
        const s = systems.find((x) => x.id === e.target.value);
        c.set("lateSystemId", s?.id ?? "");
        c.set("lateSystem", s?.name ?? "");
      }}
    >
      <option value="" />
      {value === "__text" && <option value="__text">{c.d.lateSystem} (غير مربوط)</option>}
      {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

function JobTitleSelect({ c }: { c: Ctx }) {
  const [titles, setTitles] = useState(() => listMaster("jobTitles"));
  // يُعاد التحميل عند إظهار النافذة من جديد.
  useEffect(() => { setTitles(listMaster("jobTitles")); }, []);
  const linked = titles.find((t) => (c.d.jobTitleId ? t.id === c.d.jobTitleId : t.name === c.d.jobTitle));
  const value = linked?.id ?? (c.d.jobTitle ? "__text" : "");
  return (
    <select
      aria-label="المسمى الوظيفي"
      className={`ec-line ec-bold ${c.errors.jobTitle ? "ec-err" : ""}`}
      title={c.errors.jobTitle}
      value={value}
      onChange={(e) => {
        const t = titles.find((x) => x.id === e.target.value);
        c.set("jobTitleId", t?.id ?? "");
        c.set("jobTitle", t?.name ?? "");
      }}
    >
      <option value="" />
      {value === "__text" && <option value="__text">{c.d.jobTitle}</option>}
      {titles.filter((t) => t.active || t.id === value).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

/**
 * قائمة اختيار مربوطة بشاشة أخرى (وحدات / أقسام / أنظمة إجازات / أنظمة استئذان) على نفس نمط المسمى الوظيفي:
 * يُحفظ المعرّف + الاسم، والقيمة الحالية تبقى ظاهرة حتى لو أُوقفت أو حُذفت أو كانت مكتوبة سابقاً.
 */
type LinkItem = { id: string; name: string; active: boolean };
const loadUnits = (): LinkItem[] => listMaster("units");
const loadSections = (): LinkItem[] => listDepartments();
const loadLeaveSystems = (): LinkItem[] => listLeaveSystems();
const loadPermissionSystems = (): LinkItem[] => listPermissionSystems().map((p) => ({ ...p, active: true }));

function LinkedSelect({ c, label, idKey, nameKey, load, cls = "ec-line ec-bold" }: {
  c: Ctx; label: string; idKey: StrKey; nameKey: StrKey; load: () => LinkItem[]; cls?: string;
}) {
  const [items, setItems] = useState(load);
  // يُعاد التحميل عند إظهار النافذة من جديد.
  useEffect(() => { setItems(load()); }, [load]);
  const id = c.d[idKey], name = c.d[nameKey];
  const linked = items.find((t) => (id ? t.id === id : t.name === name));
  const value = linked?.id ?? (name ? "__text" : "");
  return (
    <select
      aria-label={label}
      className={`${cls} ${c.errors[nameKey as keyof Ctx["errors"]] ? "ec-err" : ""}`}
      title={c.errors[nameKey as keyof Ctx["errors"]]}
      value={value}
      onChange={(e) => {
        const t = items.find((i) => i.id === e.target.value);
        c.set(idKey, t?.id ?? "");
        c.set(nameKey, t?.name ?? "");
      }}
    >
      <option value="" />
      {value === "__text" && <option value="__text">{name} (غير مربوط)</option>}
      {items.filter((t) => t.active || t.id === value).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

function Chk({ c, k, label, className = "" }: { c: Ctx; k: BoolKey; label: ReactNode; className?: string }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap ${className}`}>
      <input type="checkbox" checked={c.d[k]} onChange={(e) => c.setBool(k, e.target.checked)} />
      <span className="ec-lbl">{label}</span>
    </label>
  );
}

const SIDE_LINKS_R = ["حركات الحضور والانصراف", "تفاصيل الحضور والانصراف", "خصومات ومكافأت", "الأجازات", "الأذونات", "السلف"];
const KINDS: { v: Draft["kind"]; label: string }[] = [
  { v: "regular", label: "موظف" },
  { v: "doctor", label: "طبيب" },
  { v: "trainee", label: "تمريض" },
  { v: "report", label: "ذكر" },
];

export default function EmployeeCardPage() {
  const { closeActive } = useWindowManager();
  const [emps, setEmps] = useState<HrEmployee[]>(() => listEmployees());
  // الفتح من شاشة أخرى (مثل الخصومات والإضافات) يمرّر معرّف الموظف: ?employee=<Employee ID>
  const [params] = useSearchParams();
  const [targetId] = useState(() => params.get("employee"));
  const [idx, setIdx] = useState(() => Math.max(emps.findIndex((e) => e.id === targetId), 0));
  const [isNew, setIsNew] = useState(() => emps.length === 0);
  const [draft, setDraft] = useState<Draft>(() => buildDraft(emps[Math.max(emps.findIndex((e) => e.id === targetId), 0)] ?? null));
  const [errors, setErrors] = useState<Ctx["errors"]>({});
  const [idxText, setIdxText] = useState<string | null>(null);
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn" | "err"; text: string; openId?: string } | null>(
    () => (targetId && !emps.some((e) => e.id === targetId) ? { tone: "err", text: "الموظف المطلوب غير موجود في سجل الموظفين." } : null));
  /** آخر موظف بكارت كان معروضاً قبل الدخول في وضع الإنشاء (للرجوع إليه عند الإلغاء). */
  const prevIdRef = useRef<string | null>(null);
  /** يزيد عند كل تحميل/حفظ ليُعاد فحص «هل للموظف كارت؟» حتى لو تطابق نص المسودة. */
  const [rev, setRev] = useState(0);

  const current = isNew ? null : emps[idx] ?? null;
  // مؤشرات الحضور والإجازات للموظف المعروض (تتحدث عند الانتقال لكارت آخر؛ بلا موظف = أصفار).
  const kpis = useMemo(() => loadEmployeeKpis(current?.id ?? ""), [current?.id]);
  /** موظف موجود في السجل وليس له كارت بعد: الحفظ هنا ينشئ الكارت فقط ويربطه بسجله (لا سجل جديد). */
  const cardless = useMemo(() => !!current && !employeeHasCard(current.id), [current?.id, rev]);
  /** وضع إنشاء (موظف جديد، أو كارت لموظف موجود): لا حفظ تلقائي، والحفظ صريح فقط. */
  const creating = isNew || cardless;
  /** تعريفات «بنود المرتبات» (المصدر الوحيد لما يُعرض في قسم «بنود إضافية للراتب»). */
  const payDefs = useMemo(() => listPayrollItems(), []);
  const total = isNew ? emps.length + 1 : emps.length;
  const position = isNew ? emps.length + 1 : idx + 1;

  const dirty = JSON.stringify(draft) !== saved;
  useWindowDirty(dirty);

  function set(k: StrKey, v: string) {
    setErrors((e) => (k in e ? Object.fromEntries(Object.entries(e).filter(([key]) => key !== k)) : e));
    setDraft((p) => {
      const next = { ...p, [k]: v };
      // «المبلغ» في تفاصيل الحساب ↔ بند «مرتب أساسى» في بنود إضافية للراتب: نفس القيمة في الاتجاهين.
      if (k === "salaryAmount") next.lines = withBasicSalaryLine(p.lines, v);
      if (k === "birthDate") { const a = ageFrom(v); if (a !== null) next.age = a; }
      return (SALARY_CALC_TRIGGERS as readonly string[]).includes(k) ? withSalaryCalc(next) : next;
    });
  }
  /** الحساب التلقائي لمبلغ الساعة والشيفتات (يسري فقط عند نظام مرتب أساسي وشيفتات). */
  function withSalaryCalc(p: Draft): Draft {
    const s = salarySystems.find((x) => x.id === p.salarySystemId);
    if (!s || basisFromName(s.name) === "hours") return p;
    const patch = computeSalaryFields(p, shiftSystems);
    return patch ? { ...p, ...patch } : p;
  }
  function setBool(k: BoolKey, v: boolean) { setDraft((p) => ({ ...p, [k]: v })); }
  /** تعديل بند من «بنود إضافية للراتب» (مبلغ أو تفعيل) دون المساس بباقي البنود. */
  function setLine(id: string, patch: Partial<{ amount: string; checked: boolean }>) {
    setDraft((p) => {
      const lines = p.lines.map((l) => (l.id === id ? { ...l, ...patch } : l));
      const next = { ...p, lines };
      // تعديل مبلغ «مرتب أساسى» يغيّر «المبلغ» في تفاصيل الحساب (وتُعاد حسابات الساعة والشيفتات كما لو كُتب هناك).
      if (id === BASIC_SALARY_LINE_ID && patch.amount !== undefined) return withSalaryCalc({ ...next, salaryAmount: patch.amount });
      return next;
    });
  }

  /** قيمة بند معرَّف (غير أساسي) لهذا الموظف؛ تُحفظ في itemValues بمعرّف التعريف دون المساس بباقي البنود. */
  function setItemValue(id: string, patch: Partial<{ amount: string; checked: boolean }>) {
    setDraft((p) => {
      const cur = p.itemValues?.[id] ?? { amount: "", checked: true };
      return { ...p, itemValues: { ...(p.itemValues ?? {}), [id]: { ...cur, ...patch } } };
    });
  }

  /** أخطاء حقول المرتب المعدَّلة منذ آخر حفظ (null = سليمة). */
  function salaryErrors(): Ctx["errors"] | null {
    const before = JSON.parse(saved) as Draft;
    const invalid: Ctx["errors"] = {};
    for (const k of SALARY_FIELDS) {
      const e = draft[k] !== before[k] ? salaryError(k, draft[k]) : null;
      if (e) invalid[k] = e;
    }
    return Object.keys(invalid).length ? invalid : null;
  }
  /** بيانات الكارت من المسودة (بدون الاسم وكود ZK اللذين يخصان سجل الموظف). */
  function buildCard(): EmployeeCardData {
    const { name: _n, zkCode: _z, ...card } = draft;
    void _n; void _z;
    // طريقة الحساب تتبع نظام المرتب دائماً (لا اختيار مستقل لها).
    const system = salarySystems.find((x) => x.id === card.salarySystemId);
    card.salaryBasis = system ? basisFromName(system.name) : "";
    return card;
  }

  /**
   * حفظ صريح في وضع الإنشاء.
   * - موظف جديد: سجل جديد + كارت بنفس المعرّف كوحدة واحدة (يُتراجع عن الكل لو فشل جزء).
   * - موظف موجود بلا كارت: كارت فقط بمعرّفه الأصلي؛ لا سجل جديد، وإن وُجد كارت له الآن (من شاشة أخرى) لا يُنشأ ثانٍ.
   */
  function saveCreation(): boolean {
    const invalid = salaryErrors();
    if (invalid) { setErrors(invalid); setNotice({ tone: "err", text: "راجع الحقول المُعلَّمة بالأحمر قبل الحفظ." }); return false; }
    const card = buildCard();
    const isDoctor = draft.kind === "doctor";
    // البيانات الأساسية المطلوبة قبل حفظ أي كارت جديد (لا يُكتب شيء قبل اكتمالها).
    const needed = missingRequiredFields({ ...draft, salarySystemId: card.salarySystemId });
    const missing: Ctx["errors"] = {};
    for (const m of needed) missing[m.key] = `${m.label} مطلوب.`;
    if (!current && !draft.zkCode.trim()) missing.zkCode = "أدخل كود الموظف في جهاز البصمة.";
    if (Object.keys(missing).length) {
      const labels = [...needed.map((m) => m.label), ...(missing.zkCode ? ["كود ZK"] : [])];
      setErrors(missing);
      setNotice({ tone: "err", text: `أكمل البيانات الأساسية قبل الحفظ: ${labels.join("، ")}.` });
      return false;
    }
    if (!current) {
      const r = createEmployeeWithCard({ name: draft.name, zkCode: draft.zkCode, isDoctor }, card);
      if (!r.ok) {
        setErrors(r.field === "zkCode" ? { zkCode: r.error } : r.field === "name" ? { name: r.error } : r.field === "code" ? { code: r.error } : {});
        setNotice({ tone: "err", text: r.error });
        return false;
      }
      const list = listEmployees();
      const i = list.findIndex((e) => e.id === r.employee.id);
      setEmps(list); setIdx(i); setIsNew(false); load(list, i);
      setNotice({ tone: "ok", text: `تم حفظ الموظف «${r.employee.name}» وإنشاء كارته.` });
      return true;
    }
    const r = createEmployeeCard(current.id, card);
    if (!r.ok) {
      setNotice(r.code === "exists"
        ? { tone: "warn", text: `للموظف «${current.name}» كارت بالفعل (أُنشئ للتو من شاشة أخرى) فلم يُنشأ كارت ثانٍ.`, openId: current.id }
        : { tone: "err", text: r.error });
      return false;
    }
    // نوع الموظف (طبيب) يخص سجل الموظف؛ يُحدَّث فقط عند تغييره.
    if (isDoctor !== !!current.isDoctor) updateEmployee(current.id, { isDoctor });
    const list = listEmployees();
    setEmps(list); load(list, Math.max(list.findIndex((e) => e.id === current.id), 0));
    setNotice({ tone: "ok", text: `تم إنشاء كارت «${current.name}» وربطه بسجله الحالي.` });
    return true;
  }

  /** حفظ الكارت الحالي (الاسم/الكود/طبيب في سجل الموظف، وباقي الحقول في بيانات الكارت). في وضع الإنشاء لا يحفظ إلا بطلب صريح. */
  function commit(explicit = false): boolean {
    if (creating) return explicit ? saveCreation() : true;
    if (JSON.stringify(draft) === saved) return true;
    if (!current) return true;
    const invalid = salaryErrors();
    if (invalid) { setErrors(invalid); return false; }
    const isDoctor = draft.kind === "doctor";
    const r = updateEmployee(current.id, { name: draft.name, zkCode: draft.zkCode, isDoctor });
    if (!r.ok) { setErrors(r.error.includes("الكود") ? { zkCode: r.error } : { name: r.error }); return false; }
    if (!saveEmployeeCard(current.id, buildCard()).ok) return false;
    setErrors({});
    setEmps(listEmployees());
    setSaved(JSON.stringify(draft));
    return true;
  }

  function load(list: HrEmployee[], i: number) {
    const d = buildDraft(list[i] ?? null);
    setDraft(d); setSaved(JSON.stringify(d)); setErrors({}); setRev((r) => r + 1);
  }
  /**
   * مغادرة الكارت المعروض قبل التنقل: الكارت الموجود يُحفظ كما كان (حفظ تلقائي)،
   * أما وضع الإنشاء فلا يُحفظ تلقائياً أبداً — لو به بيانات يُسأل المستخدم عن تجاهلها.
   */
  function leave(): boolean {
    if (creating) return !dirty || window.confirm("لديك بيانات كارت لم تُحفظ. هل تريد تجاهلها؟");
    if (!commit()) return false;
    if (current) prevIdRef.current = current.id;
    return true;
  }
  function goTo(i: number) {
    if (!leave()) return;
    const list = listEmployees();
    if (list.length === 0) return;
    const n = Math.min(Math.max(i, 0), list.length - 1);
    setNotice(null);
    setEmps(list); setIdx(n); setIsNew(false); load(list, n);
  }
  /** فتح كارت موظف بمعرّفه (force: بدون سؤال المغادرة، مثل فتح الكارت الموجود بعد تعارض). */
  function openEmployee(id: string, force = false) {
    if (!force && !leave()) return;
    const list = listEmployees();
    const i = list.findIndex((e) => e.id === id);
    if (i < 0) { setNotice({ tone: "err", text: "الموظف غير موجود في سجل الموظفين." }); return; }
    setNotice(null);
    setEmps(list); setIdx(i); setIsNew(false); load(list, i);
  }
  /** المسار الأول: موظف جديد (نموذج فارغ، لا يُكتب شيء قبل «حفظ»). */
  function newCard() {
    if (!leave()) return;
    const d = blankDraft();
    setNotice(null);
    setIsNew(true); setDraft(d); setSaved(JSON.stringify(d)); setErrors({}); setRev((r) => r + 1);
  }
  /** المسار الثاني: اختيار موظف موجود من النافذة لإنشاء كارت له. */
  function pickExisting(emp: HrEmployee) {
    setPickerOpen(false);
    if (employeeHasCard(emp.id)) {
      // أُنشئ له كارت منذ فتح النافذة: لا كارت ثانٍ، ويُعرض الكارت الموجود.
      openEmployee(emp.id);
      setNotice({ tone: "warn", text: `للموظف «${emp.name}» كارت بالفعل، فتم فتح كارته الموجود.` });
      return;
    }
    openEmployee(emp.id);
  }
  /** إلغاء الإنشاء: لا يُكتب شيء، ونعود لآخر كارت كان معروضاً. */
  function cancelCreation() {
    if (dirty && !window.confirm("سيتم تجاهل البيانات غير المحفوظة. متابعة؟")) return;
    const list = listEmployees();
    const target = list.find((e) => e.id === prevIdRef.current && employeeHasCard(e.id)) ?? list.find((e) => employeeHasCard(e.id));
    setNotice(null);
    if (target) { setEmps(list); setIdx(list.indexOf(target)); setIsNew(false); load(list, list.indexOf(target)); return; }
    if (current) { load(list, Math.max(list.findIndex((e) => e.id === current.id), 0)); return; }
    const d = blankDraft();
    setDraft(d); setSaved(JSON.stringify(d)); setErrors({}); setRev((r) => r + 1);
  }
  function refresh() {
    const list = listEmployees();
    const i = current ? Math.max(list.findIndex((e) => e.id === current.id), 0) : 0;
    setNotice(null);
    setEmps(list); setIdx(i); setIsNew(list.length === 0); load(list, i);
  }
  function print() { if (creating || commit()) setTimeout(() => window.print(), 0); }

  // أزرار الهيدر: «إضافة» (قائمة: موظف جديد / كارت لموظف موجود) و«حفظ». المعالجات عبر ref فالأزرار لا تُسجَّل من جديد كل رسم.
  const act = useRef({ addNew: () => {}, pick: () => {}, save: () => {}, search: () => {} });
  act.current = { addNew: newCard, pick: () => setPickerOpen(true), save: () => { commit(true); }, search: () => setSearchOpen(true) };
  useToolbarActions([
    {
      id: "add", label: "إضافة", icon: Plus, variant: "primary", shortcut: "Alt+N", onClick: () => act.current.addNew(),
      menu: [
        { id: "add-employee", label: "إضافة موظف جديد", icon: UserPlus, shortcut: "Alt+N", onClick: () => act.current.addNew() },
        { id: "card-for-existing", label: "إنشاء كارت لموظف موجود", icon: IdCard, onClick: () => act.current.pick() },
      ],
    },
    { id: "save", label: "حفظ", icon: Save, variant: "success", shortcut: "Ctrl+S", onClick: () => act.current.save(), disabled: !dirty && !cardless },
    { id: "search", label: "بحث", icon: Search, shortcut: "Alt+F", onClick: () => act.current.search() },
    // الكارت لا يُحذف: الإيقاف يتم بإلغاء «فعال» فقط.
    { id: "delete", label: "حذف", icon: Trash2, variant: "danger", onClick: () => {}, disabled: true },
  ], [dirty, cardless]);
  useHeaderShortcuts({ add: () => act.current.addNew(), save: () => act.current.save(), search: () => act.current.search() }, !pickerOpen && !searchOpen);

  // رسالة النجاح تختفي وحدها.
  useEffect(() => {
    if (notice?.tone !== "ok") return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  function onKeyDown(e: React.KeyboardEvent) {
    const inText = (e.target as HTMLElement).tagName === "TEXTAREA";
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") { e.preventDefault(); newCard(); }
    else if (e.key === "PageDown" && !inText) { e.preventDefault(); if (!isNew) goTo(idx + 1); }
    else if (e.key === "PageUp" && !inText) { e.preventDefault(); goTo(isNew ? emps.length - 1 : idx - 1); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") { e.preventDefault(); print(); }
    else if (e.key === "F5") { e.preventDefault(); refresh(); }
    else if (e.key === "Escape" && !dirty) closeActive();
  }
  function jump() {
    const n = Number(idxText);
    setIdxText(null);
    if (Number.isInteger(n) && n >= 1 && n <= emps.length) goTo(n - 1);
  }

  const c: Ctx = { d: draft, set, setBool, errors };

  // قوائم الاختيار: الشيفتات المسجلة + القيم المستخدمة سابقاً في كروت أخرى (لا قيم مخترعة).
  const shiftSystems = useMemo(() => listShifts(), []);
  const shiftNames = useMemo(() => shiftSystems.map((s) => s.name), [shiftSystems]);
  const opts = (k: StrKey, extra: string[] = []) => [...new Set([...extra, ...usedValues(k as keyof EmployeeCardData), draft[k]].filter((v) => v && v.trim()))];
  const lists: Record<string, string[]> = {
    "ec-l-att": opts("attendanceSystem", shiftNames), "ec-l-due": opts("dueSystem"),
    "ec-l-qual": opts("qualification"), "ec-l-grp": opts("group"), "ec-l-role": opts("receptionRole"), "ec-l-spcc": opts("spcc"),
    "ec-l-d1": opts("dateFrom"), "ec-l-d2": opts("dateTo"), "ec-l-sa": opts("shiftA", shiftNames), "ec-l-sb": opts("shiftB", shiftNames),
    "ec-l-sc": opts("shiftC", shiftNames), "ec-l-ins": opts("insuranceLabelField"),
  };

  // نظام المرتب يحدد الربط فقط؛ كل القيم من كارت الموظف نفسه.
  const [salarySystems, setSalarySystems] = useState(listSalarySystems);
  useEffect(() => { setSalarySystems(listSalarySystems()); }, []);
  const sys = salarySystems.find((s) => s.id === draft.salarySystemId);
  // طريقة الحساب يحددها نظام المرتب وحده.
  const basis = sys ? basisFromName(sys.name) : "";
  const hourly = basis === "hours";

  function pickSystem(id: string) {
    const s = salarySystems.find((x) => x.id === id);
    setErrors((e) => (e.salarySystemId ? { ...e, salarySystemId: undefined } : e));
    setDraft((p) => {
      // أسماء الشيفتات الافتراضية تُملأ فقط إذا لم يُكتب أي اسم (لا قيم مالية).
      const blank = !p.shiftA && !p.shiftB && !p.shiftC;
      const next: Draft = {
        ...p, salarySystemId: id, salaryBasis: s ? basisFromName(s.name) : "",
        ...(s && blank ? { shiftA: "شيفت ليلي", shiftB: "شيفت صباحي", shiftC: "شيفت عصر" } : null),
      };
      // النظام الجديد قد يكون أساسياً بشيفتات: تُحسب القيم من المرتب الحالي.
      return s && basisFromName(s.name) !== "hours" ? { ...next, ...computeSalaryFields(next, shiftSystems) } : next;
    });
  }

  const salary = num(draft.salaryAmount);
  const days = num(draft.monthlyWorkDays);
  const hours = num(draft.dailyWorkHours);
  const hourlyCalc = !hourly ? hourlyFromSalary(salary, days, hours) : null;
  const rate = hourlyCalc !== null ? fmt2(hourlyCalc) : "0.00";
  /** سعر الساعة المعروض كتلميح عند ترك الحقل فارغاً. */
  const ownRate = draft.hourlyRate.trim() ? format(draft.hourlyRate, "money") : rate;
  const shiftRows = [
    { code: "A", cls: "ec-sa", name: "shiftA", value: "shiftValueA", rate: "shiftRateA", list: "ec-l-sa" },
    { code: "B", cls: "ec-sb", name: "shiftB", value: "shiftValueB", rate: "shiftRateB", list: "ec-l-sb" },
    { code: "C", cls: "ec-pink", name: "shiftC", value: "shiftValueC", rate: "shiftRateC", list: "ec-l-sc" },
  ] as const;

  const noticeStyle = {
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200",
    warn: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200",
    err: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200",
  } as const;

  // بيانات جدول «بنود إضافية للراتب».
  const who = { employeeId: current?.id ?? "", sectionId: draft.sectionId, jobTitleId: draft.jobTitleId, salarySystemId: draft.salarySystemId };
  const defOf = (id: string) => payDefs.find((d) => d.id === id);
  const legacyRows = draft.lines.filter((l) => { const d = defOf(l.id); return !d || (d.active && itemAppliesTo(d, who)); });
  const customDefs: PayrollItemDef[] = activeItemsFor(payDefs.filter((d) => !d.legacy), who);
  const totalPayRows = legacyRows.length + customDefs.length;

  return (
    <>
      {(creating || notice) && (
        <div className="mx-auto mb-2 flex w-full max-w-[1520px] flex-col gap-2" dir="rtl">
          {creating && (
            <div role="status" className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-(--ui-radius-lg) border px-3.5 py-2 text-(length:--ui-font-size-control) ${cardless
              ? "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200"
              : "border-primary-200 bg-primary-50 text-primary-900 dark:border-primary-800 dark:bg-primary-950/30 dark:text-primary-200"}`}>
              <span className="flex items-center gap-2 font-semibold">
                {cardless ? <IdCard className="size-4" /> : <UserPlus className="size-4" />}
                {cardless ? "إنشاء كارت لموظف موجود بالفعل" : "موظف جديد — لم يُحفظ بعد"}
              </span>
              {cardless && current && (
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-200">
                  <span>الاسم: <b>{current.name}</b></span>
                  <span>كود الموظف: <b dir="ltr">{current.zkCode}</b></span>
                  <span>المعرّف: <b dir="ltr" className="font-mono text-(length:--ui-font-size-helper)">{current.id}</b></span>
                </span>
              )}
              <span className="text-(length:--ui-font-size-helper) text-slate-600 dark:text-slate-300">
                {cardless ? "سيُربط الكارت بسجله الحالي ولن يُنشأ سجل موظف جديد. الاسم وكود ZK للعرض فقط." : "سيُنشأ سجل موظف جديد وكارت مرتبط به عند الحفظ."}
              </span>
              <span className="ms-auto flex items-center gap-2">
                <Button size="sm" variant="success" icon={<Save className="size-4" />} onClick={() => { commit(true); }}>{cardless ? "حفظ الكارت" : "حفظ الموظف"}</Button>
                <Button size="sm" variant="outline" onClick={cancelCreation}>إلغاء</Button>
              </span>
            </div>
          )}
          {notice && (
            <div role={notice.tone === "ok" ? "status" : "alert"} className={`flex flex-wrap items-center gap-3 rounded-(--ui-radius-lg) border px-3.5 py-2 text-(length:--ui-font-size-control) ${noticeStyle[notice.tone]}`}>
              {notice.tone === "ok" ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
              <span className="flex-1">{notice.text}</span>
              {notice.openId && (
                <Button size="sm" variant="outline" icon={<FolderOpen className="size-4" />} onClick={() => openEmployee(notice.openId!, true)}>فتح الكارت الموجود</Button>
              )}
              <button type="button" aria-label="إغلاق" onClick={() => setNotice(null)} className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"><X className="size-4" /></button>
            </div>
          )}
        </div>
      )}

      <div className="ec-stage relative isolate pb-2" dir="rtl" onKeyDown={onKeyDown} onBlur={() => { commit(); }}>
        {Object.entries(lists).map(([id, values]) => (
          <datalist key={id} id={id}>{values.map((v) => <option key={v} value={v} />)}</datalist>
        ))}

        {/* خلفية موجية خفيفة أسفل الشاشة (متناسقة مع بقية شاشات الموارد البشرية) */}
        <svg aria-hidden="true" focusable="false" viewBox="0 0 1440 160" preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-24 w-full text-primary-200 opacity-45 dark:opacity-10">
          <path fill="currentColor" fillOpacity="0.55" d="M0 70 C240 10 420 20 640 70 S1100 130 1440 40 V160 H0 Z" />
          <path fill="currentColor" fillOpacity="0.8" d="M0 110 C300 60 520 70 760 110 S1200 150 1440 100 V160 H0 Z" />
        </svg>

        <div className="grid grid-cols-1 items-start gap-2.5 lg:grid-cols-[minmax(0,1fr)_316px] xl:grid-cols-[minmax(0,1fr)_348px]">
          {/* ================= العمود الرئيسي (يمين في RTL) ================= */}
          <div className="flex min-w-0 flex-col gap-2.5">
            {/* ===== البيانات الشخصية ===== */}
            <section className="ec-panel p-3" aria-label="البيانات الشخصية">
              <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_auto]">
                <div className="flex min-w-0 flex-col gap-2">
                  {/* الصف الأول: الكود + فعال */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <FieldRow label="الكود" labelW="w-[68px]" className="w-full max-w-[230px]">
                      <F c={c} k="code" cls="ec-box" label="الكود" className="tabular-nums" />
                    </FieldRow>
                    <Chk c={c} k="active" label="فعال" />
                  </div>

                  {/* الصف الثاني: الاسم */}
                  <FieldRow label="الاسم" labelW="w-[68px]" className="max-w-[500px]">
                    <div className="relative">
                      <input
                        id="ec-name"
                        type="text"
                        aria-label="الاسم"
                        className={`ec-name ${errors.name ? "ec-err" : ""} ${cardless ? "ec-locked" : ""}`}
                        readOnly={cardless}
                        title={errors.name ?? (cardless ? "من سجل الموظف الحالي — لا يُعدَّل من إنشاء الكارت" : undefined)}
                        value={draft.name}
                        autoComplete="off"
                        onChange={(e) => set("name", e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById("ec-name")?.focus()}
                        aria-label="تركيز حقل الاسم"
                        className="absolute inset-y-0 end-1 flex w-6 items-center justify-center bg-transparent text-sm font-bold text-primary-700 hover:text-primary-800 dark:text-primary-400"
                      >
                        …
                      </button>
                    </div>
                  </FieldRow>

                  {/* الصف الثالث: اسم الشهرة + النوع */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <FieldRow label="اسم الشهرة" labelW="w-[68px]" className="min-w-[210px] flex-1 max-w-[300px]">
                      <F c={c} k="monthlyName" cls="ec-yel" bold label="اسم الشهرة" />
                    </FieldRow>
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                      {KINDS.map((o) => (
                        <label key={o.v} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                          <input
                            type="radio"
                            name="ec-kind"
                            checked={draft.kind === o.v}
                            onChange={() => setDraft((p) => ({ ...p, kind: o.v }))}
                          />
                          <span className="ec-lbl">{o.label}</span>
                        </label>
                      ))}
                      <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                        <input
                          type="radio"
                          name="ec-report-only"
                          checked={draft.reportOnly}
                          onChange={() => undefined}
                          onClick={() => setDraft((p) => ({ ...p, reportOnly: !p.reportOnly }))}
                        />
                        <span className="ec-lbl">انثى</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* كتلة كود ZK + المراجعات */}
                <div className="flex items-stretch justify-end gap-2.5">
                  <div className="flex w-[124px] flex-col justify-between gap-1 rounded-(--ui-radius-md) border border-slate-100 bg-slate-50/70 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex flex-col gap-1">
                      <span className="ec-lbl text-center">كود ZK</span>
                      <F
                        c={c}
                        k="zkCode"
                        label="كود ZK"
                        cls={cardless ? "ec-cyan ec-locked ec-zk" : "ec-cyan ec-zk"}
                        align="center"
                        readOnly={cardless}
                      />
                    </div>
                    <F c={c} k="fingerCode" cls="ec-plain ec-muted-val" align="center" label="كود البصمة الإضافي" className="h-5! text-(length:--ui-font-size-caption)!" />
                    <Chk c={c} k="attendAndLeave" label="حضور وانصراف" className="justify-center" />
                  </div>

                  <button
                    type="button"
                    onClick={() => notesRef.current?.focus()}
                    className="flex w-[74px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-(--ui-radius-lg) border border-primary-200 bg-primary-50 p-1.5 text-primary-700 transition-colors hover:bg-primary-100/70 dark:border-primary-800 dark:bg-primary-950/40 dark:text-primary-300 dark:hover:bg-primary-900/50"
                  >
                    <span className="flex h-9 w-full items-center justify-center rounded-(--ui-radius-md) border border-primary-200 bg-white text-lg font-bold leading-none dark:border-primary-800 dark:bg-slate-900">
                      …
                    </span>
                    <span className="text-(length:--ui-font-size-helper) font-medium leading-none text-slate-700 dark:text-slate-200">
                      reviews
                    </span>
                  </button>
                </div>
              </div>

              <div className="my-2.5 border-t border-slate-100 dark:border-slate-800" />

              {/* تفاصيل البيانات الشخصية */}
              <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,2.35fr)_minmax(0,1fr)]">
                  <FieldRow label="العنوان" labelW="w-[68px]">
                    <F c={c} k="address" label="العنوان" />
                  </FieldRow>
                  <FieldRow label="سجل تجارى" labelW="w-[74px]">
                    <F c={c} k="field1" label="سجل تجارى" />
                  </FieldRow>
                </div>

                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.5fr)_minmax(0,1fr)]">
                  <FieldRow label="موبايل" labelW="w-[68px]">
                    <F c={c} k="mobile" label="موبايل" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="تاريخ ميلاد" labelW="w-[64px]">
                    <F c={c} k="birthDate" align="center" label="تاريخ ميلاد" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="السن" labelW="w-[34px]">
                    <F c={c} k="age" align="center" label="السن" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="بطاقة ضربية" labelW="w-[74px]">
                    <F c={c} k="field2" label="بطاقة ضربية" />
                  </FieldRow>
                </div>

                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.5fr)_minmax(0,1fr)]">
                  <FieldRow label="رقم قومي" labelW="w-[68px]">
                    <F c={c} k="nationalId" label="رقم قومي" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="تاريخ اصدار" labelW="w-[64px]">
                    <F c={c} k="nationalIdDate" label="تاريخ اصدار" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="مكان" labelW="w-[34px]">
                    <F c={c} k="misya" label="مكان" />
                  </FieldRow>
                  <FieldRow label="حساب بنكى" labelW="w-[74px]">
                    <F c={c} k="field3" label="حساب بنكى" className="tabular-nums" />
                  </FieldRow>
                </div>

                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)_minmax(0,0.5fr)_minmax(0,1fr)]">
                  <FieldRow label="مؤهل دراسي" labelW="w-[68px]">
                    <F c={c} k="qualification" cls="ec-box" list="ec-l-qual" label="مؤهل دراسي" />
                  </FieldRow>
                  <FieldRow label="تاريخ المؤهل" labelW="w-[64px]">
                    <F c={c} k="qualificationDate" label="تاريخ المؤهل" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="خبرة" labelW="w-[34px]">
                    <F c={c} k="khariya" label="خبرة" />
                  </FieldRow>
                  <FieldRow label="رقم التأمين" labelW="w-[74px]">
                    <F c={c} k="insuranceNumber" label="رقم التأمين" className="tabular-nums" />
                  </FieldRow>
                </div>

                <div className="flex justify-end pt-0.5">
                  <div className="w-[100px]">
                    <F c={c} k="judicialOrder" label="أمر قضائي" className="h-6! text-(length:--ui-font-size-helper)!" />
                  </div>
                </div>
              </div>
            </section>

            {/* ===== البيانات الوظيفية ===== */}
            <section className="ec-panel" aria-label="البيانات الوظيفية">
              <div className="ec-panel-head justify-center">
                <Briefcase className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>البيانات الوظيفية</span>
              </div>

              <div className="grid grid-cols-1 gap-x-5 gap-y-1.5 p-3 md:grid-cols-3">
                {/* العمود الأول */}
                <div className="flex flex-col gap-1.5">
                  <FieldRow label="بداية عمل" labelW="w-[78px]">
                    <F c={c} k="workStart" cls="ec-box" label="بداية عمل" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="نهاية عمل" labelW="w-[78px]">
                    <F c={c} k="workEnd" cls="ec-yel" label="نهاية عمل" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="بداية التأمين" labelW="w-[78px]">
                    <F c={c} k="insuranceStart" cls="ec-yel" label="بداية التأمين" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="نظام الحضور" blue labelW="w-[78px]">
                    <F c={c} k="attendanceSystem" cls="ec-box" list="ec-l-att" label="نظام الحضور" />
                  </FieldRow>
                  <FieldRow label="نظام التأخير" blue labelW="w-[78px]">
                    <LateSystemSelect c={c} />
                  </FieldRow>
                </div>

                {/* العمود الثاني */}
                <div className="flex flex-col gap-1.5">
                  <FieldRow label="الوحدة" blue labelW="w-[82px]">
                    <LinkedSelect c={c} label="الوحدة" idKey="unitId" nameKey="unit" load={loadUnits} />
                  </FieldRow>
                  <FieldRow label="القسم" blue labelW="w-[82px]">
                    <LinkedSelect c={c} label="القسم" idKey="sectionId" nameKey="section" load={loadSections} />
                  </FieldRow>
                  <FieldRow label="مسمي وظيفى" blue labelW="w-[82px]">
                    <JobTitleSelect c={c} />
                  </FieldRow>
                  <FieldRow label="نظام الاجازات" blue labelW="w-[82px]">
                    <LinkedSelect c={c} label="نظام الاجازات" idKey="leaveSystemId" nameKey="leaveSystem" load={loadLeaveSystems} />
                  </FieldRow>
                  <FieldRow label="نظام الاستئذان" blue labelW="w-[82px]">
                    <LinkedSelect c={c} label="نظام الاستئذان" idKey="permissionSystemId" nameKey="permissionSystem" load={loadPermissionSystems} />
                  </FieldRow>
                </div>

                {/* العمود الثالث */}
                <div className="flex flex-col gap-1.5">
                  <FieldRow label="المدير المباشر" labelW="w-[84px]">
                    <F c={c} k="directManager" cls="ec-yel" bold label="المدير المباشر" />
                  </FieldRow>
                  <FieldRow label="جهة عمل أخرى" labelW="w-[84px]">
                    <F c={c} k="otherWorkplace" cls="ec-yel" label="جهة عمل أخرى" />
                  </FieldRow>
                  <FieldRow label="استحقاق المرتب" labelW="w-[84px]">
                    <F c={c} k="salaryDue" cls="ec-yel" label="استحقاق المرتب" />
                  </FieldRow>
                  <FieldRow label="E-Mail" labelW="w-[84px]">
                    <F c={c} k="email" cls="ec-box" ltr label="البريد الإلكتروني" />
                  </FieldRow>
                  <FieldRow label="نظام التقيم" blue labelW="w-[84px]">
                    <F c={c} k="sectionSystem" label="نظام التقيم" />
                  </FieldRow>
                </div>
              </div>
            </section>

            {/* ===== تفاصيل الحساب والمرتبات ===== */}
            <section className="ec-panel" aria-label="تفاصيل الحساب والمرتبات">
              <div className="ec-panel-head justify-center">
                <Calculator className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>تفاصيل الحساب والمرتبات</span>
              </div>

              <div className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
                {/* المجموعة الأولى: نظام المرتب والشيفتات والأيام والساعات */}
                <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2 xl:col-span-1">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <FieldRow label="نظام المرتب" labelW="w-[68px]">
                      <select
                        aria-label="نظام المرتب"
                        className={`ec-line ec-bold ${errors.salarySystemId ? "ec-err" : ""}`}
                        title={errors.salarySystemId}
                        value={sys?.id ?? ""}
                        onChange={(e) => pickSystem(e.target.value)}
                      >
                        <option value="">اختر النظام</option>
                        {salarySystems.filter((s) => s.active || s.id === sys?.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </FieldRow>

                    {hourly ? (
                      <FieldRow label="قيمة الساعة" bold labelW="w-[68px]">
                        <F c={c} k="hourlyRate" label="قيمة الساعة" cls="ec-box" align="center" fmtKind="money" placeholder="0.00" className="tabular-nums" />
                      </FieldRow>
                    ) : (
                      <FieldRow label="المبـلغ" bold labelW="w-[46px]">
                        <F c={c} k="salaryAmount" label="المبلغ" cls="ec-grey" align="center" fmtKind="money" className="tabular-nums font-semibold!" />
                      </FieldRow>
                    )}
                  </div>

                  {hourly ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="hidden sm:block" />
                      <FieldRow label="قيمة الدقيقة" bold labelW="w-[68px]">
                        <MinuteRateField c={c} placeholder="0.00" readOnly />
                      </FieldRow>
                    </div>
                  ) : (
                    <div className="mt-0.5 flex flex-col gap-1">
                      {shiftRows.map((r) => (
                        <div key={r.code} className="grid grid-cols-[minmax(0,1.25fr)_18px_minmax(0,0.9fr)_auto_minmax(0,0.9fr)] items-center gap-1.5">
                          <F c={c} k={r.name} label={`اسم الشيفت ${r.code}`} cls="ec-grey" align="center" list={r.list} bold />
                          <span className="ec-lbl bold text-center text-(length:--ui-font-size-control)!">{r.code}</span>
                          <F c={c} k={r.value} label={`قيمة الشيفت ${r.code}`} cls={r.cls} align="center" fmtKind="money" placeholder="0.00" className="tabular-nums" />
                          <span className="ec-lbl px-0.5">الساعة</span>
                          <F c={c} k={r.rate} label={`قيمة ساعة الشيفت ${r.code}`} cls={r.cls} align="center" fmtKind="money" placeholder={ownRate} className="tabular-nums" />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <FieldRow label="أيام عمل شهريا" labelW="w-[90px]">
                      <F c={c} k="monthlyWorkDays" label="أيام عمل شهريا" cls="ec-ghost" align="center" className="tabular-nums" />
                    </FieldRow>
                    <FieldRow label="ساعات عمل يومية" labelW="w-[92px]">
                      <F c={c} k="dailyWorkHours" label="ساعات عمل يومية" cls="ec-box" align="center" className="tabular-nums font-semibold!" />
                    </FieldRow>
                  </div>

                  {!hourly && (
                    <FieldRow label="قيمة الدقيقة" bold labelW="w-[90px]" className="max-w-[260px]">
                      <MinuteRateField c={c} placeholder={hourlyCalc !== null ? (hourlyCalc / 60).toFixed(2) : "0.00"} />
                    </FieldRow>
                  )}
                </div>

                {/* المجموعة الثانية: المعاملات والضريبة والتأمين */}
                <div className="flex min-w-0 flex-col gap-1.5 border-slate-100 xl:border-s xl:ps-3 dark:border-slate-800">
                  <FieldRow label="معامل إضافى ويك اند" bold labelW="w-[122px]">
                    <F c={c} k="factorOfficialLeave" cls="ec-box" align="center" fmtKind="dec2" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="معامل إضافى إجازة رسمية" bold labelW="w-[122px]">
                    <F c={c} k="factorHoliday" cls="ec-box" align="center" fmtKind="dec2" className="tabular-nums" />
                  </FieldRow>
                  <div className="mt-0.5 flex flex-col gap-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                    <FieldRow label="الضريبة" blue labelW="w-[62px]">
                      <F c={c} k="maariya" cls="ec-box" align="center" className="tabular-nums" />
                    </FieldRow>
                    <Chk c={c} k="deductFromSalary" label="تخصم من المرتب" className="ps-[70px]" />
                  </div>
                  <div className="flex flex-col gap-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                    <FieldRow label="التأمين" labelW="w-[62px]">
                      <F c={c} k="insuranceLabelField" cls="ec-ghost" align="center" list="ec-l-ins" />
                    </FieldRow>
                    <Chk c={c} k="deductInsurance" label="حساب التأمينات" className="ps-[70px]" />
                  </div>
                </div>

                {/* المجموعة الثالثة: الغياب وأرصدة الإجازات */}
                <div className="flex min-w-0 flex-col gap-1.5 border-slate-100 xl:border-s xl:ps-3 dark:border-slate-800">
                  <FieldRow label="معامل يوم غياب" bold labelW="w-[106px]">
                    <F c={c} k="fixedTimeFactor" cls="ec-pink" align="center" fmtKind="dec2" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="رصيد إجازات عادية" bold labelW="w-[106px]">
                    <F c={c} k="normalLeaveBalance" cls="ec-grey" align="center" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="رصيد إجازات عارضة" bold labelW="w-[106px]">
                    <F c={c} k="forcedLeaveBalance" cls="ec-grey" align="center" className="tabular-nums" />
                  </FieldRow>
                  <FieldRow label="رصيد إجازات مرضى" bold labelW="w-[106px]">
                    <F c={c} k="sickDays" cls="ec-grey" align="center" className="tabular-nums" />
                  </FieldRow>
                </div>
              </div>
            </section>

            {/* ===== الملاحظات ===== */}
            <section className="ec-panel flex items-center gap-2.5 px-3 py-2" aria-label="ملاحظات">
              <div className="flex shrink-0 items-center gap-1.5">
                <NotebookText className="size-4 text-primary-700 dark:text-primary-400" strokeWidth={2} aria-hidden="true" />
                <span className="ec-lbl bold">ملاحظات</span>
              </div>
              <textarea
                ref={notesRef}
                rows={2}
                aria-label="ملاحظات"
                className="ec-box min-h-11 flex-1 resize-y"
                value={draft.notes}
                onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
              />
            </section>
          </div>

          {/* ================= العمود الجانبي (يسار في RTL) ================= */}
          <div className="flex min-w-0 flex-col gap-2.5">
            {/* مؤشرات الحضور والإجازات */}
            <EmployeeKpiPanel kpis={kpis} />

            {/* خيارات إضافية */}
            <section className="ec-panel" aria-label="خيارات إضافية">
              <div className="ec-panel-head justify-center">
                <Settings className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>خيارات إضافية</span>
              </div>
              <ul className="grid grid-cols-2 gap-x-2 gap-y-1.5 p-2.5 lg:grid-cols-1">
                {SIDE_LINKS_R.map((label) => (
                  <li key={label} className="flex items-center gap-2">
                    <span className="size-1.5 shrink-0 rounded-full bg-primary-600 dark:bg-primary-400" aria-hidden="true" />
                    <button type="button" className="ec-link truncate">{label}</button>
                  </li>
                ))}
              </ul>
            </section>

            {/* بنود إضافية للراتب */}
            <section className="ec-panel" aria-label="بنود إضافية للراتب">
              <div className="ec-panel-head justify-center">
                <ListPlus className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>بنود إضافية للراتب</span>
              </div>
              <div className="p-2">
                <div className={`overflow-x-hidden rounded-(--ui-radius-md) border border-slate-300 dark:border-slate-700 ${totalPayRows > 14 ? "max-h-[410px] overflow-y-auto" : ""}`}>
                  <table className="w-full table-fixed border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-primary-700 text-white dark:bg-primary-800">
                        <th scope="col" className="h-7 border-e border-primary-600/70 px-2 text-center text-(length:--ui-font-size-table-header) font-semibold">البند</th>
                        <th scope="col" className="h-7 w-[104px] px-2 text-center text-(length:--ui-font-size-table-header) font-semibold">مبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {legacyRows.map((l, i) => (
                        <tr
                          key={l.id}
                          className={`border-b border-slate-200 last:border-b-0 dark:border-slate-700 ${i % 2 === 1 ? "bg-primary-50/45 dark:bg-primary-950/20" : "bg-white dark:bg-slate-900"}`}
                        >
                          <td className="h-7 border-e border-slate-200 px-2 dark:border-slate-700">
                            <label className="flex cursor-pointer items-center gap-1.5" title={l.reason}>
                              <input
                                type="checkbox"
                                aria-label={`تفعيل البند: ${l.reason}`}
                                checked={l.checked}
                                onChange={(e) => setLine(l.id, { checked: e.target.checked })}
                              />
                              <span
                                className={`min-w-0 flex-1 truncate text-(length:--ui-font-size-control) leading-tight ${l.checked ? "text-slate-800 dark:text-slate-100" : "text-slate-400 line-through dark:text-slate-500"}`}
                              >
                                {l.reason}
                              </span>
                            </label>
                          </td>
                          <td className="h-7 p-0.5">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`مبلغ البند: ${l.reason}`}
                              className={`ec-plain ec-center ec-ltr tabular-nums h-6! px-1! font-semibold ${l.checked ? "" : "opacity-50"} ${parseAmount(l.amount) > 0 ? "" : "ec-muted-val"}`}
                              autoComplete="off"
                              spellCheck={false}
                              value={l.amount}
                              onChange={(e) => setLine(l.id, { amount: e.target.value.replace(/[^0-9.,]/g, "") })}
                              onFocus={(e) => e.target.select()}
                              onBlur={(e) => { const v = format(e.target.value, "money"); if (v !== e.target.value) setLine(l.id, { amount: v }); }}
                            />
                          </td>
                        </tr>
                      ))}
                      {customDefs.map((d, j) => {
                        const rowIdx = legacyRows.length + j;
                        const v = draft.itemValues?.[d.id] ?? { amount: "", checked: true };
                        const tip = `${d.name} — ${KIND_LABEL[d.kind]} — ${CALC_METHOD_LABEL[d.calcMethod]}${d.value ? ` (${d.value}${d.calcMethod === "percentOfSalary" ? "%" : ""})` : ""}`;
                        return (
                          <tr
                            key={d.id}
                            className={`border-b border-slate-200 last:border-b-0 dark:border-slate-700 ${rowIdx % 2 === 1 ? "bg-primary-50/45 dark:bg-primary-950/20" : "bg-white dark:bg-slate-900"}`}
                          >
                            <td className="h-7 border-e border-slate-200 px-2 dark:border-slate-700">
                              <label className="flex cursor-pointer items-center gap-1.5" title={tip}>
                                <input
                                  type="checkbox"
                                  aria-label={`تفعيل البند: ${d.name}`}
                                  checked={v.checked}
                                  onChange={(e) => setItemValue(d.id, { checked: e.target.checked })}
                                />
                                <span
                                  className={`min-w-0 flex-1 truncate text-(length:--ui-font-size-control) leading-tight ${v.checked ? "text-slate-800 dark:text-slate-100" : "text-slate-400 line-through dark:text-slate-500"}`}
                                >
                                  {d.name}
                                </span>
                              </label>
                            </td>
                            <td className="h-7 p-0.5 text-center">
                              {d.calcMethod === "fromEmployeeCard" ? (
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`مبلغ البند: ${d.name}`}
                                  className={`ec-plain ec-center ec-ltr tabular-nums h-6! px-1! font-semibold ${v.checked ? "" : "opacity-50"} ${parseAmount(v.amount) > 0 ? "" : "ec-muted-val"}`}
                                  autoComplete="off"
                                  spellCheck={false}
                                  value={v.amount}
                                  onChange={(e) => setItemValue(d.id, { amount: e.target.value.replace(/[^0-9.,]/g, "") })}
                                  onFocus={(e) => e.target.select()}
                                  onBlur={(e) => { if (e.target.value.trim() === "") return; const f = format(e.target.value, "money"); if (f !== e.target.value) setItemValue(d.id, { amount: f }); }}
                                />
                              ) : d.calcMethod === "fixed" ? (
                                <span dir="ltr" className={`inline-block text-(length:--ui-font-size-control) font-semibold tabular-nums ${v.checked ? "text-slate-800 dark:text-slate-100" : "opacity-50"}`}>
                                  {d.value !== null ? fmtMoney(parseAmount(d.value)) : "غير محدد"}
                                </span>
                              ) : (
                                <span dir="ltr" className={`inline-block truncate text-(length:--ui-font-size-caption) font-medium ${v.checked ? "text-slate-700 dark:text-slate-200" : "opacity-50"}`}>
                                  {`${d.value ?? "؟"}% — تحتاج إعداداً`}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* ===== التذييل ===== */}
        <footer className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <Info className="size-4 text-primary-700 dark:text-primary-400" strokeWidth={2} aria-hidden="true" />
            <button type="button" className="ec-link">تعيين المفردات</button>
          </div>
          <div dir="ltr" className="flex items-center gap-1.5 text-(length:--ui-font-size-body) font-medium text-slate-700 tabular-nums dark:text-slate-200">
            <span>Card</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="رقم الكارت"
              className="ec-box ec-center ec-ltr h-7! w-12! tabular-nums"
              value={idxText ?? String(position)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setIdxText(e.target.value)}
              onBlur={() => { if (idxText !== null) jump(); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); jump(); } }}
            />
            <span>/</span>
            <span>{total}</span>
          </div>
          <div className="hidden w-28 sm:block" aria-hidden="true" />
        </footer>
      </div>

      {pickerOpen && (
        <EmployeeCardPickerDialog onClose={() => setPickerOpen(false)} onCreate={pickExisting}
          onOpenExisting={(e) => { setPickerOpen(false); openEmployee(e.id); }} />
      )}
      {searchOpen && (
        <EmployeeCardSearchDialog onClose={() => setSearchOpen(false)} onOpen={(e) => { setSearchOpen(false); openEmployee(e.id); }} />
      )}
    </>
  );
}

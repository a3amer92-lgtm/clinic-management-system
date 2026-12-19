import { useMemo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Briefcase, Calculator, ChevronDown, IdCard, Info, ListPlus, NotebookText,
  Settings,
} from "lucide-react";
import { addEmployee, listEmployees, updateEmployee } from "../services/employeeDirectory";
import { listSalarySystems } from "../services/salarySystemsStore";
import { listLateSystems } from "../services/lateSystemsStore";
import { listLeaveSystems } from "../services/leaveSystemsStore";
import { listPermissionSystems } from "../services/permissionSystemsStore";
import { listDepartments } from "../../settings/services/organizationStore";
import { listShifts } from "../services/shiftsStore";
import { listMaster } from "../../settings/services/masterDataStore";
import { basisFromName, emptyCardData, loadCardData, saveCardData, usedValues } from "../services/employeeCardStore";
import { SALARY_CALC_TRIGGERS, computeSalaryFields, fmtMoney, hourlyFromSalary, parseAmount } from "../services/salaryCalc";
import type { EmployeeCardData } from "../types/employeeCard";
import type { HrEmployee } from "../types";
import { useWindowDirty, useWindowManager } from "../../../shared/windows/WindowManagerContext";
import "./EmployeeCardPage.css";

/**
 * الإعدادات ← الموارد البشرية ← كارت الموظف.
 * إعادة بناء حرفية للتصميم المعتمد (1452 × 1083): كل عنصر له إحداثياته بوحدات التصميم (U)،
 * والشاشة نفسها تتناسب مع العرض المتاح بدون transform أو zoom.
 */

type Draft = EmployeeCardData & { name: string; zkCode: string };
type StrKey = { [K in keyof Draft]-?: Draft[K] extends string ? K : never }[keyof Draft];
type BoolKey = { [K in keyof Draft]-?: Draft[K] extends boolean ? K : never }[keyof Draft];

/** ارتفاع صف جدول «بنود إضافية للراتب». */
const LINE_ROW_H = 23;
const W = 1452;
/** ارتفاع المساحة التي كان يشغلها الهيدر المحذوف (يُزاح المحتوى لأعلى بهذا المقدار دون تغيير أي إحداثي داخلي). */
const TOP_CUT = 70;
const H = 1083;
const U = (n: number) => `calc(${n} * var(--u))`;

function blankDraft(): Draft {
  return { ...emptyCardData(), name: "", zkCode: "" };
}

function buildDraft(emp: HrEmployee | null): Draft {
  if (!emp) return blankDraft();
  const card = loadCardData(emp.id);
  const kind = emp.isDoctor ? "doctor" : card.kind === "doctor" ? "regular" : card.kind;
  return { ...card, kind, name: emp.name, zkCode: emp.zkCode };
}

const num = parseAmount;
const fmt2 = fmtMoney;
/** تنسيق رقم بخانتين عشريتين عند ترك الحقل (يترك القيمة كما هي لو لم تكن رقماً). */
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

/** نص بحافته اليمنى عند xr ومركزه الرأسي عند y. */
function T({ xr, y, size = 16, cls = "", children, bold }: { xr: number; y: number; size?: number; cls?: string; bold?: boolean; children: ReactNode }) {
  return (
    <span className={`ec-lbl ${cls}`}
      style={{ right: U(W - xr), top: U(y - size), height: U(size * 2), fontSize: U(size), fontWeight: bold ? 700 : undefined }}>
      {children}
    </span>
  );
}
/** نص بحافته اليسرى عند x (للنصوص اللاتينية). */
function TL({ x, y, size = 16, cls = "", children, bold }: { x: number; y: number; size?: number; cls?: string; bold?: boolean; children: ReactNode }) {
  return (
    <span className={`ec-lbl ec-ltr ${cls}`}
      style={{ left: U(x), top: U(y - size), height: U(size * 2), fontSize: U(size), fontWeight: bold ? 700 : undefined, direction: "ltr" }}>
      {children}
    </span>
  );
}
const box = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: U(x), top: U(y), width: U(w), height: U(h) });
function Chev({ x, y, size = 12, color }: { x: number; y: number; size?: number; color?: string }) {
  return (
    <ChevronDown className="ec-abs" style={{ left: U(x), top: U(y), width: U(size), height: U(size), color: color ?? "var(--ec-muted)", pointerEvents: "none" }} strokeWidth={3} />
  );
}

interface Ctx {
  d: Draft;
  set: (k: StrKey, v: string) => void;
  setBool: (k: BoolKey, v: boolean) => void;
  errors: Partial<Record<"name" | "zkCode" | SalaryField, string>>;
}

function F({ c, k, x, y, w, h = 26, cls = "ec-line", size = 16.5, align, list, readOnly, fmtKind, type = "text", value, ltr, bold, placeholder, pad, label }: {
  c: Ctx; k?: StrKey; x: number; y: number; w: number; h?: number; cls?: string; size?: number; align?: "center" | "left";
  list?: string; readOnly?: boolean; fmtKind?: "money" | "dec2"; type?: "text" | "password"; value?: string; ltr?: boolean; bold?: boolean; placeholder?: string; pad?: number; label?: string;
}) {
  const err = k ? c.errors[k as keyof Ctx["errors"]] : undefined;
  return (
    <input
      type={type} className={`${cls} ${align === "center" ? "ec-center" : ""} ${ltr ? "ec-ltr" : ""} ${bold ? "ec-bold" : ""} ${err ? "ec-err" : ""}`}
      style={{ ...box(x, y, w, h), fontSize: U(size), ...(pad !== undefined ? { paddingInline: U(pad) } : null) }}
      value={value ?? (k ? c.d[k] : "")} readOnly={readOnly} list={list} title={err} placeholder={placeholder} aria-label={label} aria-invalid={!!err}
      autoComplete="off" spellCheck={false}
      onChange={k && !readOnly ? (e) => c.set(k, e.target.value) : undefined}
      onBlur={k && fmtKind && !readOnly ? (e) => { const v = format(e.target.value, fmtKind); if (v !== e.target.value) c.set(k, v); } : undefined}
    />
  );
}
/**
 * قيمة الدقيقة: عرض وإدخال فقط. المخزَّن يبقى «قيمة الساعة» (hourlyRate) كما هو،
 * فكل الحسابات الأخرى (التأخير، الحركات، المسير) لا تتغير: الدقيقة = الساعة ÷ 60، والعكس عند الإدخال.
 */
function MinuteRateField({ c, x, y, w, h, size, placeholder }: { c: Ctx; x: number; y: number; w: number; h: number; size: number; placeholder?: string }) {
  const [text, setText] = useState<string | null>(null);
  const hourly = c.d.hourlyRate.trim() ? parseAmount(c.d.hourlyRate) : NaN;
  const shown = Number.isFinite(hourly) ? (hourly / 60).toFixed(2) : c.d.hourlyRate; // عرض فقط: منزلتان عشريتان
  const err = c.errors.hourlyRate;
  return (
    <input type="text" className={`ec-box ec-center ${err ? "ec-err" : ""}`} style={{ ...box(x, y, w, h), fontSize: U(size) }}
      value={text ?? shown} placeholder={placeholder} aria-label="قيمة الدقيقة" aria-invalid={!!err} title={err} autoComplete="off" spellCheck={false}
      onFocus={() => setText(shown)}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => {
        const raw = e.target.value.trim();
        setText(null);
        if (raw === shown) return; // لم يُعدَّل النص المعروض: لا نكتب فوق قيمة الساعة المخزَّنة (حتى لا تضيع دقتها بالتقريب)
        if (raw === "") { c.set("hourlyRate", ""); return; }
        const m = parseAmount(raw);
        c.set("hourlyRate", Number.isFinite(m) ? format((m * 60).toFixed(2), "money") : raw);
      }} />
  );
}
/** قائمة المسميات الفعالة؛ القيمة الحالية تبقى ظاهرة حتى لو أُوقفت أو كانت مكتوبة سابقاً. */
function LateSystemSelect({ c }: { c: Ctx }) {
  const [systems, setSystems] = useState(listLateSystems);
  useEffect(() => { setSystems(listLateSystems()); }, []);
  const linked = systems.find((s) => (c.d.lateSystemId ? s.id === c.d.lateSystemId : s.name === c.d.lateSystem));
  const value = linked?.id ?? (c.d.lateSystem ? "__text" : "");
  return (
    <select aria-label="نظام التأخير" className="ec-line ec-box" style={{ ...box(1090, 590, 187, 30), fontSize: U(15) }} value={value}
      onChange={(e) => {
        const s = systems.find((x) => x.id === e.target.value);
        c.set("lateSystemId", s?.id ?? "");
        c.set("lateSystem", s?.name ?? "");
      }}>
      <option value="" />
      {value === "__text" && <option value="__text">{c.d.lateSystem} (غير مربوط)</option>}
      {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

function JobTitleSelect({ c, x, y, w }: { c: Ctx; x: number; y: number; w: number }) {
  const [titles, setTitles] = useState(() => listMaster("jobTitles"));
  // يُعاد التحميل عند إظهار النافذة من جديد.
  useEffect(() => { setTitles(listMaster("jobTitles")); }, []);
  const linked = titles.find((t) => (c.d.jobTitleId ? t.id === c.d.jobTitleId : t.name === c.d.jobTitle));
  const value = linked?.id ?? (c.d.jobTitle ? "__text" : "");
  return (
    <select aria-label="المسمى الوظيفي" className="ec-line ec-bold" style={{ ...box(x, y, w, 26), fontSize: U(16) }} value={value}
      onChange={(e) => {
        const t = titles.find((x) => x.id === e.target.value);
        c.set("jobTitleId", t?.id ?? "");
        c.set("jobTitle", t?.name ?? "");
      }}>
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

function LinkedSelect({ c, x, y, w, h = 26, size = 16, label, idKey, nameKey, load, cls = "ec-line ec-bold" }: {
  c: Ctx; x: number; y: number; w: number; h?: number; size?: number; label: string;
  idKey: StrKey; nameKey: StrKey; load: () => LinkItem[]; cls?: string;
}) {
  const [items, setItems] = useState(load);
  // يُعاد التحميل عند إظهار النافذة من جديد.
  useEffect(() => { setItems(load()); }, [load]);
  const id = c.d[idKey], name = c.d[nameKey];
  const linked = items.find((t) => (id ? t.id === id : t.name === name));
  const value = linked?.id ?? (name ? "__text" : "");
  return (
    <select aria-label={label} className={cls} style={{ ...box(x, y, w, h), fontSize: U(size) }} value={value}
      onChange={(e) => {
        const t = items.find((i) => i.id === e.target.value);
        c.set(idKey, t?.id ?? "");
        c.set(nameKey, t?.name ?? "");
      }}>
      <option value="" />
      {value === "__text" && <option value="__text">{name} (غير مربوط)</option>}
      {items.filter((t) => t.active || t.id === value).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

function Chk({ c, k, x, y }: { c: Ctx; k: BoolKey; x: number; y: number }) {
  return <input type="checkbox" style={{ left: U(x), top: U(y) }} checked={c.d[k]} onChange={(e) => c.setBool(k, e.target.checked)} />;
}

const SIDE_LINKS_R = ["حركات الحضور والانصراف", "تفاصيل الحضور والانصراف","خصومات ومكافأت","الأجازات", "الأذونات","السلف"];
const SIDE_LINKS_L: string[] = [];
const KINDS: { v: Draft["kind"]; label: string; cx: number; lr: number }[] = [
  { v: "regular", label: "موظف", cx: 1049, lr: 1031 },
  { v: "doctor", label: "طبيب", cx: 967, lr: 949 },
  { v: "trainee", label: "تمريض", cx: 886, lr: 865 },
  { v: "report", label: "ذكر", cx: 797, lr: 777 },
];

export default function EmployeeCardPage() {
  const { closeActive } = useWindowManager();
  const [emps, setEmps] = useState<HrEmployee[]>(() => listEmployees());
  const [idx, setIdx] = useState(0);
  const [isNew, setIsNew] = useState(() => emps.length === 0);
  const [draft, setDraft] = useState<Draft>(() => buildDraft(emps[0] ?? null));
  const [errors, setErrors] = useState<Ctx["errors"]>({});
  const [idxText, setIdxText] = useState<string | null>(null);
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const notesRef = useRef<HTMLTextAreaElement>(null);

  const current = isNew ? null : emps[idx] ?? null;
  const total = isNew ? emps.length + 1 : emps.length;
  const position = isNew ? emps.length + 1 : idx + 1;

  const dirty = JSON.stringify(draft) !== saved;
  useWindowDirty(dirty);

  function set(k: StrKey, v: string) {
    setDraft((p) => {
      const next = { ...p, [k]: v };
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
    setDraft((p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  }

  /** حفظ الكارت الحالي (الاسم/الكود/طبيب في سجل الموظف، وباقي الحقول في بيانات الكارت). */
  function commit(): boolean {
    if (JSON.stringify(draft) === saved) return true;
    const before = JSON.parse(saved) as Draft;
    const invalid: Ctx["errors"] = {};
    for (const k of SALARY_FIELDS) {
      const e = draft[k] !== before[k] ? salaryError(k, draft[k]) : null;
      if (e) invalid[k] = e;
    }
    if (Object.keys(invalid).length) { setErrors(invalid); return false; }
    const isDoctor = draft.kind === "doctor";
    let id = current?.id;
    if (current) {
      const r = updateEmployee(current.id, { name: draft.name, zkCode: draft.zkCode, isDoctor });
      if (!r.ok) { setErrors(r.error.includes("الكود") ? { zkCode: r.error } : { name: r.error }); return false; }
    } else {
      if (!draft.name.trim() || !draft.zkCode.trim()) return true; // كارت جديد لم يكتمل بعد (يلزم الاسم وكود ZK)
      const r = addEmployee({ name: draft.name, zkCode: draft.zkCode, isDoctor });
      if (!r.ok) { setErrors(r.error.includes("الكود") ? { zkCode: r.error } : { name: r.error }); return false; }
      id = r.employee.id;
    }
    const { name: _n, zkCode: _z, ...card } = draft;
    void _n; void _z;
    // طريقة الحساب تتبع نظام المرتب دائماً (لا اختيار مستقل لها).
    const system = salarySystems.find((x) => x.id === card.salarySystemId);
    card.salaryBasis = system ? basisFromName(system.name) : "";
    if (!id || !saveCardData(id, card)) return false;
    setErrors({});
    const list = listEmployees();
    setEmps(list);
    if (!current) { setIdx(list.findIndex((e) => e.id === id)); setIsNew(false); }
    setSaved(JSON.stringify(draft));
    return true;
  }

  function load(list: HrEmployee[], i: number) {
    const d = buildDraft(list[i] ?? null);
    setDraft(d); setSaved(JSON.stringify(d)); setErrors({});
  }
  function goTo(i: number) {
    if (!commit()) return;
    const list = listEmployees();
    if (list.length === 0) return;
    const n = Math.min(Math.max(i, 0), list.length - 1);
    setEmps(list); setIdx(n); setIsNew(false); load(list, n);
  }
  function newCard() {
    if (!commit()) return;
    const d = blankDraft();
    setIsNew(true); setDraft(d); setSaved(JSON.stringify(d)); setErrors({});
  }
  function refresh() {
    const list = listEmployees();
    const i = current ? Math.max(list.findIndex((e) => e.id === current.id), 0) : 0;
    setEmps(list); setIdx(i); setIsNew(list.length === 0); load(list, i);
  }
  function print() { if (commit()) setTimeout(() => window.print(), 0); }

  function onKeyDown(e: React.KeyboardEvent) {
    const inText = (e.target as HTMLElement).tagName === "TEXTAREA";
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); commit(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") { e.preventDefault(); newCard(); }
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
    { code: "A", y: 732, h: 30, cls: "ec-sa", name: "shiftA", value: "shiftValueA", rate: "shiftRateA", list: "ec-l-sa" },
    { code: "B", y: 762, h: 30, cls: "ec-sb", name: "shiftB", value: "shiftValueB", rate: "shiftRateB", list: "ec-l-sb" },
    { code: "C", y: 793, h: 31, cls: "ec-pink", name: "shiftC", value: "shiftValueC", rate: "shiftRateC", list: "ec-l-sc" },
  ] as const;
  // بدون صفوف الشيفتات (الحساب بالساعة) تُرفع الأيام والساعات مكانها.
  const lift = hourly ? 95 : 0;

  return (
    <div className="ec-stage" dir="rtl" onKeyDown={onKeyDown} onBlur={() => { commit(); }}>
      <div className="ec-abs" style={{ left: 0, top: U(-TOP_CUT), width: U(W), height: U(H) }}>
      {Object.entries(lists).map(([id, values]) => (
        <datalist key={id} id={id}>{values.map((v) => <option key={v} value={v} />)}</datalist>
      ))}

      {/* ===== الخلفية السفلية (موجة التصميم) ===== */}
      <svg className="ec-abs" style={{ ...box(0, 0, W, H), opacity: 0.55 }} viewBox="0 0 1452 1083" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="ec-wave1" x1="0" x2="1"><stop offset="0" stopColor="var(--color-primary-100)" /><stop offset="0.6" stopColor="var(--color-primary-200)" /><stop offset="1" stopColor="var(--color-primary-300)" /></linearGradient>
          <linearGradient id="ec-wave2" x1="0" x2="1"><stop offset="0" stopColor="var(--color-primary-50)" /><stop offset="1" stopColor="var(--color-primary-200)" /></linearGradient>
        </defs>
        <path d="M0 1018 C260 1052 620 1078 980 1066 C1230 1058 1380 1020 1452 905 L1452 1083 L0 1083 Z" fill="url(#ec-wave2)" />
        <path d="M0 1032 C300 1062 700 1083 1060 1074 C1260 1068 1390 1040 1452 975 L1452 1083 L0 1083 Z" fill="url(#ec-wave1)" />
      </svg>

      {/* ===== البيانات الشخصية (أعلى اليمين) ===== */}
      <div className="ec-panel" style={box(418, 82, 1014, 297)} />

      <T xr={1357} y={105} size={16}>الكود</T>
      <F c={c} k="code" x={891} y={90} w={394} h={30} cls="ec-box" size={17} />
      <Chk c={c} k="active" x={870} y={95} />
      <T xr={852} y={105} size={16}>فعال</T>

      <T xr={1357} y={137} size={16}>الاسم</T>
      <div className="ec-abs" style={{ ...box(787, 120, 498, 46), borderRadius: U(12), background: "var(--ec-primary-soft)", border: "1px solid var(--ec-primary-border)" }} />
      <button type="button" className="ec-abs" onClick={() => document.getElementById("ec-name")?.focus()}
        style={{ ...box(789, 128, 26, 30), background: "none", border: 0, color: "var(--ec-primary-text)", fontSize: U(20), fontWeight: 800, lineHeight: 1 }}>…</button>
      <input id="ec-name" type="text" className={`ec-name ${errors.name ? "ec-err" : ""}`} title={errors.name}
        style={{ ...box(814, 123, 469, 40), fontSize: U(25), paddingInlineEnd: U(8) }} value={draft.name} autoComplete="off"
        onChange={(e) => set("name", e.target.value)} />

      <T xr={1357} y={183} size={16}> اسم الشهرة</T>
      <F c={c} k="monthlyName" x={1067} y={169} w={198} h={30} cls="ec-yel" size={17} bold />
      {KINDS.map((o) => (
        <span key={o.v}>
          <input type="radio" name="ec-kind" style={{ left: U(o.cx - 11), top: U(183 - 11) }} checked={draft.kind === o.v}
            onChange={() => setDraft((p) => ({ ...p, kind: o.v }))} />
          <T xr={o.lr} y={183} size={16}>{o.label}</T>
        </span>
      ))}
      <input type="radio" name="ec-report-only" style={{ left: U(797 - 11), top: U(212 - 11) }} checked={draft.reportOnly}
        onChange={() => undefined} onClick={() => setDraft((p) => ({ ...p, reportOnly: !p.reportOnly }))} />
      <T xr={777} y={212} size={16}>انثى</T>
      <F c={c} k="fingerCode" x={558} y={120} w={117} h={22} cls="ec-plain" />
      <T xr={751} y={109} size={16}>كود ZK</T>
      <F c={c} k="zkCode" x={561} y={93} w={117} h={34} cls="ec-cyan" size={23} align="center" />
      <Chk c={c} k="attendAndLeave" x={690} y={152} />
      <T xr={679} y={162} size={16}>حضور وانصراف</T>

      <button type="button" className="ec-abs" onClick={() => notesRef.current?.focus()}
        style={{ ...box(428, 91, 85, 81), borderRadius: U(14), border: "1px solid var(--ec-primary-border)", background: "var(--ec-primary-soft)" }}>
        <span className="ec-abs" style={{ ...box(7, 7, 71, 41), borderRadius: U(9), background: "var(--ec-input)", border: "1px solid var(--ec-primary-border)",
          display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ec-primary-text)", fontSize: U(22), fontWeight: 800 }}>…</span>
        <span className="ec-abs" style={{ left: 0, right: 0, top: U(53), textAlign: "center", fontSize: U(16), color: "var(--ec-label)" }}>reviews</span>
      </button>

      <T xr={1357} y={240} size={16}>العنوان</T>
      <F c={c} k="address" x={755} y={227} w={515} size={15} />
      <T xr={742} y={240} size={16}>سجل تجارى</T>
      <F c={c} k="field1" x={427} y={227} w={226} />

      <T xr={1357} y={270} size={16}>موبايل</T>
      <F c={c} k="mobile" x={1042} y={257} w={228} />
      <T xr={1037} y={270} size={16}>تاريخ ميلاد</T>
      <F c={c} k="birthDate" x={870} y={257} w={92} size={15} align="center" />
      <T xr={851} y={270} size={16}>السن</T>
      <F c={c} k="age" x={753} y={257} w={56} align="center" />
      <T xr={742} y={270} size={16}>بطاقة ضربية</T>
      <F c={c} k="field2" x={427} y={257} w={226} />

      <T xr={1357} y={302} size={16}>رقم قومي</T>
      <F c={c} k="nationalId" x={1109} y={289} w={161} />
      <T xr={1102} y={302} size={16}>تاريخ اصدار</T>
      <F c={c} k="nationalIdDate" x={917} y={289} w={106} />
      <T xr={907} y={302} size={16}>مكان</T>
      <F c={c} k="misya" x={755} y={289} w={112} />
      <T xr={742} y={302} size={16}>حساب بنكى</T>
      <F c={c} k="field3" x={427} y={289} w={226} />

      <T xr={1357} y={333} size={16}>مؤهل دراسي</T>
      <F c={c} k="qualification" x={1109} y={320} w={158} cls="ec-box" size={12.5} list="ec-l-qual" pad={4} />
      <T xr={1097} y={333} size={16}>تاريخ المؤهل</T>
      <F c={c} k="qualificationDate" x={917} y={320} w={106} />
      <T xr={907} y={333} size={16}>خبرة</T>
      <F c={c} k="khariya" x={755} y={320} w={112} />
      <T xr={742} y={333} size={16}>رقم التأمين</T>
      <F c={c} k="insuranceNumber" x={427} y={320} w={226} />

      <T xr={603} y={365} size={16}>{""}</T>
      <F c={c} k="judicialOrder" x={427} y={352} w={84} />

      {/* ===== البيانات الوظيفية ===== */}
      <div className="ec-panel" style={box(418, 397, 1014, 235)} />
      <div className="ec-abs" style={{ ...box(418, 398, 1014, 36), background: "var(--ec-primary)" }} />
      <Briefcase className="ec-abs" style={{ left: U(984), top: U(402), width: U(26), height: U(26), color: "#fff" }} strokeWidth={2} />
      <T xr={966} y={414} size={18} bold cls="white">البيانات الوظيفية</T>

      <T xr={1372} y={453} size={17}>بداية عمل</T>
      <F c={c} k="workStart" x={1090} y={438} w={187} h={30} cls="ec-box" />
      <T xr={1372} y={482} size={17}>نهاية عمل</T>
      <F c={c} k="workEnd" x={1090} y={468} w={187} h={30} cls="ec-yel" />
      <T xr={1372} y={513} size={17}>بداية التأمين</T>
      <F c={c} k="insuranceStart" x={1090} y={499} w={187} h={30} cls="ec-yel" />
      <T xr={1372} y={575} size={16} cls="blue">نظام الحضور</T>
      <F c={c} k="attendanceSystem" x={1090} y={561} w={187} h={30} cls="ec-box" size={17} list="ec-l-att" />
      <T xr={1372} y={604} size={16} cls="blue">نظام التأخير</T>
      <LateSystemSelect c={c} />

      <T xr={1080} y={453} size={17} cls="blue">الوحدة</T>
      <LinkedSelect c={c} x={775} y={440} w={194} label="الوحدة" idKey="unitId" nameKey="unit" load={loadUnits} />
      <T xr={1080} y={482} size={17} cls="blue">القسم</T>
      <LinkedSelect c={c} x={775} y={469} w={194} label="القسم" idKey="sectionId" nameKey="section" load={loadSections} />
      <T xr={1080} y={513} size={17} cls="blue">مسمي وظيفى</T>
      <JobTitleSelect c={c} x={775} y={500} w={194} />
      <T xr={1080} y={560} size={17} cls="blue">نظام الاجازات</T>
      <LinkedSelect c={c} x={770} y={548} w={194} size={16.5} label="نظام الاجازات" idKey="leaveSystemId" nameKey="leaveSystem" load={loadLeaveSystems} />
      <T xr={1080} y={603} size={16} cls="blue">نظام الاستئذان</T>
      <LinkedSelect c={c} x={765} y={590} w={190} label="نظام الاستئذان" idKey="permissionSystemId" nameKey="permissionSystem" load={loadPermissionSystems} />

      <T xr={763} y={453} size={17}>المدير المباشر</T>
      <F c={c} k="directManager" x={427} y={438} w={226} h={29} cls="ec-yel" size={16} bold />
      <T xr={763} y={482} size={17}>جهة عمل أخرى</T>
      <F c={c} k="otherWorkplace" x={427} y={468} w={226} h={29} cls="ec-yel" />
      <T xr={763} y={513} size={15.5}>استحقاق المرتب</T>
      <F c={c} k="salaryDue" x={427} y={500} w={226} h={29} cls="ec-yel" />
      <T xr={733} y={543} size={17}>E-Mail</T>
      <F c={c} k="email" x={427} y={531} w={226} h={28} cls="ec-box" ltr />
      <T xr={763} y={575} size={17} cls="blue">نظام التقيم</T>
      <F c={c} k="sectionSystem" x={427} y={562} w={226} />

      {/* ===== تفاصيل الحساب والمرتبات ===== */}
      <div className="ec-panel" style={box(418, 650, 1014, 267)} />
      <div className="ec-abs" style={{ ...box(418, 650, 1014, 41), borderRadius: `${U(16)} ${U(16)} 0 0`, overflow: "hidden", background: "var(--ec-primary)" }}>
        <div className="ec-abs" style={{ left: U(760), top: U(-70), width: U(260), height: U(120), borderRadius: "50%", background: "radial-gradient(ellipse,rgba(255,255,255,.14),rgba(255,255,255,0) 70%)" }} />
      </div>
      <Calculator className="ec-abs" style={{ left: U(977), top: U(658), width: U(26), height: U(26), color: "#fff" }} strokeWidth={2} />
      <T xr={963} y={670} size={16} bold cls="white">تفاصيل الحساب والمرتبات</T>

      <T xr={1397} y={714} size={17}>نظام المرتب</T>
      <select aria-label="نظام المرتب" className="ec-line ec-bold" style={{ ...box(1169, 702, 118, 26), fontSize: U(14) }}
        value={sys?.id ?? ""} onChange={(e) => pickSystem(e.target.value)}>
        <option value="">اختر النظام</option>
        {salarySystems.filter((s) => s.active || s.id === sys?.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>

      {hourly ? (
        <>
          <T xr={1160} y={716} size={15} bold>قيمة الدقيقة</T>
          <MinuteRateField c={c} x={988} y={700} w={82} h={30} size={17} placeholder="0.00" />
        </>
      ) : (
        <>
          <T xr={1160} y={716} size={17} bold>المبـلغ</T>
          <F c={c} k="salaryAmount" label="المبلغ" x={995} y={700} w={110} h={30} cls="ec-grey" size={17} align="center" fmtKind="money" />

          {shiftRows.map((r) => (
            <span key={r.code}>
              <T xr={1277} y={r.y + 15} size={20} bold>{r.code}</T>
              <F c={c} k={r.name} label={`اسم الشيفت ${r.code}`} x={1283} y={r.y} w={112} h={r.h} cls="ec-grey" size={14.5} align="center" list={r.list} bold pad={3} />
              <F c={c} k={r.value} label={`قيمة الشيفت ${r.code}`} x={1128} y={r.y} w={86} h={r.h} cls={r.cls} size={16} align="center" fmtKind="money" placeholder="0.00" pad={3} />
              <T xr={1118} y={r.y + 15} size={13.5}>الساعة</T>
              <F c={c} k={r.rate} label={`قيمة ساعة الشيفت ${r.code}`} x={988} y={r.y} w={86} h={r.h} cls={r.cls} size={16} align="center" fmtKind="money" placeholder={ownRate} pad={3} />
            </span>
          ))}

          <T xr={1118} y={842} size={13.5} bold>قيمة الدقيقة</T>
          <MinuteRateField c={c} x={950} y={857} w={168} h={28} size={17} placeholder={hourlyCalc !== null ? (hourlyCalc / 60).toFixed(2) : "0.00"} />
        </>
      )}

      <T xr={1397} y={840 - lift} size={16}>أيام عمل شهريا</T>
      <F c={c} k="monthlyWorkDays" label="أيام عمل شهريا" x={1162} y={827 - lift} w={108} h={26} cls="ec-ghost" size={17} align="center" />
      <T xr={1397} y={870 - lift} size={14.5}>ساعات عمل يومية</T>
      <F c={c} k="dailyWorkHours" label="ساعات عمل يومية" x={1160} y={855 - lift} w={113} h={31} cls="ec-box" size={20} align="center" />

      <T xr={968} y={715} size={12.5} bold> معامل شيفت اضافى ويك اند </T>
      <F c={c} k="factorOfficialLeave" x={677} y={701} w={102} h={30} cls="ec-box" size={17} align="center" fmtKind="dec2" />
      <T xr={979} y={747} size={12.5} bold>معامل شيفت إضافى أجازة رسمية</T>
      <F c={c} k="factorHoliday" x={677} y={733} w={102} h={30} cls="ec-box" size={17} align="center" fmtKind="dec2" />
      <T xr={840} y={777} size={16} cls="blue">الضريبة </T>
      <F c={c} k="maariya" x={677} y={762} w={102} h={32} cls="ec-box" size={17} align="center" />
      <Chk c={c} k="deductFromSalary" x={800} y={797} />
      <T xr={787} y={807} size={14.5} bold>تخصم من المرتب</T>
      <T xr={842} y={838} size={16}>التأمين</T>
      <F c={c} k="insuranceLabelField" x={685} y={827} w={92} h={22} cls="ec-ghost" size={13} align="center" list="ec-l-ins" />
      <Chk c={c} k="deductInsurance" x={763} y={857} />
      <T xr={755} y={867} size={13.5} bold>حساب التأمينات</T>

      <T xr={661} y={715} size={12.5} bold>معامل حساب يوم غياب </T>
      <F c={c} k="fixedTimeFactor" x={432} y={701} w={95} h={30} cls="ec-pink" size={17} align="center" fmtKind="dec2" />
      <T xr={650} y={747} size={13.5} bold>رصيد إجازات عادية</T>
      <F c={c} k="normalLeaveBalance" x={432} y={733} w={95} h={30} cls="ec-grey" size={17} align="center" />
      <T xr={650} y={777} size={13.5} bold>رصيد إجازات عارضة</T>
      <F c={c} k="forcedLeaveBalance" x={432} y={763} w={95} h={30} cls="ec-grey" size={17} align="center" />
      <T xr={649} y={807} size={13.5} bold>رصيد إجازات مرضى </T>
      <F c={c} k="sickDays" x={432} y={793} w={95} h={30} cls="ec-grey" size={17} align="center" />

      {/* ===== الملاحظات ===== */}
      <div className="ec-panel" style={{ ...box(418, 927, 1014, 57), borderRadius: U(14) }} />
      <NotebookText className="ec-abs" style={{ left: U(1389), top: U(939), width: U(27), height: U(27), color: "var(--ec-primary-text)" }} strokeWidth={2.2} />
      <T xr={1368} y={952} size={16} bold>ملاحظات</T>
      <textarea ref={notesRef} className="ec-box" style={{ ...box(430, 931, 865, 41), fontSize: U(16), paddingTop: U(8), resize: "none" }}
        value={draft.notes} onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))} />

      {/* ===== التذييل ===== */}
      <button type="button" className="ec-link" style={{ right: U(W - 513), top: U(985), height: U(28), fontSize: U(14.5) }}>تعيين المفردات</button>
      <Info className="ec-abs" style={{ left: U(520), top: U(987), width: U(24), height: U(24), color: "var(--ec-primary-text)" }} strokeWidth={2} />
      <TL x={766} y={999} size={19}>Card</TL>
      <input type="text" className="ec-plain ec-center ec-ltr" style={{ ...box(804, 986, 42, 26), fontSize: U(19), padding: 0 }} inputMode="numeric"
        value={idxText ?? String(position)} onFocus={(e) => e.target.select()}
        onChange={(e) => setIdxText(e.target.value)} onBlur={() => { if (idxText !== null) jump(); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); jump(); } }} />
      <TL x={854} y={999} size={19}>/</TL>
      <TL x={874} y={999} size={19}>{total}</TL>

      {/* ===== العمود الجانبي الأيسر: اعدادت الدخول للسيستم ===== */}
      <div className="ec-panel" style={box(22, 84, 381, 298)} />
      <div className="ec-abs" style={{ ...box(22, 92, 376, 41), borderRadius: U(14), background: "var(--ec-primary)", boxShadow: `0 ${U(2)} ${U(4)} var(--ec-shadow)` }} />
      <IdCard className="ec-abs" style={{ left: U(356), top: U(100), width: U(26), height: U(26), color: "#fff" }} strokeWidth={2} />
      <T xr={288} y={112} size={17} bold cls="white">اعدادت الدخول للسيستم</T>

      <Chk c={c} k="privateSystemCode" x={377} y={145} />
      <T xr={358} y={155} size={13.5}>كود خاص النظام</T>
      <Chev x={248} y={149} size={11} color="var(--ec-text)" />
      <TL x={130} y={155} size={16}>Grp.</TL>
      <F c={c} k="group" x={168} y={143} w={66} h={26} cls="ec-ghost" size={15} list="ec-l-grp" />
      <Chev x={228} y={150} />
      <F c={c} k="groupAmount" x={37} y={140} w={72} h={31} cls="ec-box" size={16} align="center" fmtKind="dec2" />

      <F c={c} k="receptionRole" x={243} y={177} w={144} h={32} cls="ec-box" size={17} list="ec-l-role" ltr />
      <Chev x={246} y={188} size={11} />

      <TL x={254} y={232} size={14}>User</TL>
      <F c={c} k="loginUser" x={288} y={217} w={99} h={32} cls="ec-box" size={17} ltr />
      <TL x={120} y={245} size={15}>Auto Logoff Min.</TL>
      <F c={c} k="autoLoginMin" x={37} y={230} w={72} h={31} cls="ec-box" size={16} align="center" />
      <TL x={254} y={273} size={14}>Spcc.</TL>
      <F c={c} k="loginPassword" x={288} y={259} w={99} h={32} cls="ec-box" size={16} ltr type="password" bold />

      <F c={c} k="dateFrom" x={37} y={277} w={106} h={26} cls="ec-ghost" size={15} list="ec-l-d1" ltr />
      <Chev x={129} y={284} />
      <F c={c} k="spcc" x={187} y={275} w={50} h={26} cls="ec-plain" size={15} list="ec-l-spcc" ltr bold />
      <Chev x={232} y={284} />
      <F c={c} k="dateTo" x={37} y={308} w={106} h={26} cls="ec-ghost" size={15} list="ec-l-d2" ltr />
      <Chev x={129} y={315} />
      <button type="button" className="ec-btn ec-abs" disabled
        style={{ ...box(248, 303, 139, 32), borderRadius: U(8), border: "1px solid var(--ec-border)", background: "var(--ec-grey)", color: "var(--ec-muted)", fontSize: U(18), fontWeight: 500, cursor: "default" }}>Offline</button>
      <div className="ec-abs" style={{ ...box(33, 342, 360, 1), background: "var(--ec-border)" }} />
      <Chk c={c} k="topMngm" x={39} y={352} />
      <TL x={70} y={362} size={15}>Top Mngm</TL>
      <Chk c={c} k="siteKeyPerson" x={168} y={352} />
      <TL x={199} y={362} size={15}>Site Key Person</TL>

      {/* ===== خيارات إضافية ===== */}
      <div className="ec-panel" style={box(22, 405, 381, 217)} />
      <div className="ec-abs" style={{ ...box(22, 407, 376, 38), borderRadius: U(14), background: "var(--ec-primary)", boxShadow: `0 ${U(2)} ${U(4)} var(--ec-shadow)` }} />
      <Settings className="ec-abs" style={{ left: U(359), top: U(414), width: U(25), height: U(25), color: "#fff" }} strokeWidth={2.2} />
      <T xr={250} y={425} size={16} bold cls="white">خيارات إضافية</T>
      {[468, 495, 522, 548, 574, 601].map((y, i) => (
        <span key={y}>
          <span className="ec-lbl blue" style={{ right: U(W - 376), top: U(y - 8), height: U(16), fontSize: U(14) }}>•</span>
          <button type="button" className="ec-link" style={{ right: U(W - 366), top: U(y - 14), height: U(28), fontSize: U(16.5) }}>{SIDE_LINKS_R[i]}</button>
          <button type="button" className="ec-link" style={{ right: U(W - 178), top: U(y - 14), height: U(28), fontSize: U(16.5) }}>{SIDE_LINKS_L[i]}</button>
        </span>
      ))}


      {/* ===== بنود إضافية للراتب (بيانات مستقلة داخل الكارت: إدخال وحفظ وعرض فقط، بلا أي ربط بباقي النظام) ===== */}
      <div className="ec-panel" style={box(22, 640, 381, 342)} />
      <div className="ec-abs" style={{ ...box(22, 642, 376, 38), borderRadius: U(14), background: "var(--ec-primary)", boxShadow: `0 ${U(2)} ${U(4)} var(--ec-shadow)` }} />
      <ListPlus className="ec-abs" style={{ left: U(359), top: U(649), width: U(25), height: U(25), color: "#fff" }} strokeWidth={2.2} />
      <T xr={330} y={661} size={16} bold cls="white">بنود إضافية للراتب</T>
      <div className="ec-abs" style={{ ...box(34, 692, 357, 28 + LINE_ROW_H * draft.lines.length), border: "1px solid var(--ec-border-strong)", borderRadius: U(8), overflow: "hidden", background: "var(--ec-input)" }} />
      <div className="ec-abs" style={{ ...box(34, 692, 357, 28), borderRadius: `${U(8)} ${U(8)} 0 0`, background: "var(--ec-primary)" }} />
      <div className="ec-abs" style={{ ...box(155, 692, 1, 28 + LINE_ROW_H * draft.lines.length), background: "var(--ec-border-strong)" }} />
      <span className="ec-lbl white" style={{ ...box(155, 692, 236, 28), justifyContent: "center", fontSize: U(15.5), fontWeight: 700 }}>البند</span>
      <span className="ec-lbl white" style={{ ...box(34, 692, 121, 28), justifyContent: "center", fontSize: U(15.5), fontWeight: 700 }}>مبلغ</span>
      {draft.lines.map((l, i) => {
        const top = 720 + i * LINE_ROW_H;
        return (
          <span key={l.id}>
            <div className="ec-abs" style={{ ...box(35, top + LINE_ROW_H - 1, 355, 1), background: "var(--ec-border)" }} />
            <input type="checkbox" aria-label={`تفعيل البند: ${l.reason}`} style={{ left: U(363), top: U(top + (LINE_ROW_H - 20) / 2) }}
              checked={l.checked} onChange={(e) => setLine(l.id, { checked: e.target.checked })} />
            <span className="ec-lbl" style={{ right: U(W - 355), top: U(top), height: U(LINE_ROW_H), fontSize: U(15.5), fontWeight: 500, color: "var(--ec-text)", opacity: l.checked ? 1 : 0.5 }}>{l.reason}</span>
            <input type="text" inputMode="decimal" aria-label={`مبلغ البند: ${l.reason}`} className="ec-plain ec-center ec-ltr" autoComplete="off" spellCheck={false}
              style={{ ...box(37, top + 1, 116, LINE_ROW_H - 2), fontSize: U(16), fontWeight: 600, opacity: l.checked ? 1 : 0.5 }}
              value={l.amount}
              onChange={(e) => setLine(l.id, { amount: e.target.value.replace(/[^0-9.,]/g, "") })}
              onFocus={(e) => e.target.select()}
              onBlur={(e) => { const v = format(e.target.value, "money"); if (v !== e.target.value) setLine(l.id, { amount: v }); }} />
          </span>
        );
      })}
      </div>
    </div>
  );
}

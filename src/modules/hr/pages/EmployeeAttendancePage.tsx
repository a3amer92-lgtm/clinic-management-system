import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EmployeeNameLink from "../components/EmployeeNameLink";
import {
  Play, RefreshCw, Wifi, Loader2, AlertTriangle, CheckCircle2,
  XCircle, Search, ArrowUp, ArrowDown, Download, Upload,
  ChevronLeft, ChevronRight, Fingerprint,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../../shared/ui";
import {
  TONE_CANCEL, TONE_REJECT, TONE_REQUEST, addDays, cellInput, checkClass,
  fieldClass, stepBtn, tdClass as baseTd, thClass as baseTh,
} from "../components/ledgerStyles";
import type { AttendanceRecord, ZkConnectionStatus } from "../types";
import { pullAttendance, testConnection, validateConnection } from "../services/zkClient";
import {
  ATTENDANCE_STORAGE_KEY, formatRecordTime, mergeRecords, parseAttendanceText, toAttendanceRecord,
} from "../services/attendanceRecords";
import { findEmployeeByZkCode, listEmployees } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import { effectivePunch } from "../services/punchDirection";

const AUTO_REFRESH_MS = 60_000;
// يبدأ بـ clinic. ليدخل تلقائياً في النسخ الاحتياطي من الإعدادات.
const STORAGE_KEY = ATTENDANCE_STORAGE_KEY;
const CONN_KEY = "clinic.hr.attendance.conn.v1";

/** آخر بيانات اتصال استُخدمت (IP/Port/موديل الجهاز) — تبقى حتى يغيّرها المستخدم. */
function loadConn(): { ip: string; port: string; deviceModel: string } {
  const fallback = { ip: "192.168.31.193", port: "4370", deviceModel: "" };
  try {
    const p = JSON.parse(localStorage.getItem(CONN_KEY) ?? "null") as Partial<typeof fallback> | null;
    return {
      ip: typeof p?.ip === "string" && p.ip ? p.ip : fallback.ip,
      port: typeof p?.port === "string" && p.port ? p.port : fallback.port,
      deviceModel: typeof p?.deviceModel === "string" ? p.deviceModel : "",
    };
  } catch {
    return fallback;
  }
}

/** آخر سحبة محفوظة (سجلات حقيقية فقط + وقت آخر تحديث). أي بيانات تالفة = لا شيء. */
function loadSaved(): { records: AttendanceRecord[]; lastUpdate: string | null } {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as
      { records?: AttendanceRecord[]; lastUpdate?: string | null } | null;
    // إعادة الربط بالدليل الحالي: موظف سُجّل بعد السحب يظهر باسمه مباشرة.
    const records = (Array.isArray(p?.records) ? p.records.filter((r) => r && !r.isDemo) : []).map((r) => {
      const emp = findEmployeeByZkCode(r.zkCode);
      return { ...r, employeeId: emp?.id ?? null, employeeName: emp?.name ?? null };
    });
    return { records, lastUpdate: typeof p?.lastUpdate === "string" ? p.lastUpdate : null };
  } catch {
    return { records: [], lastUpdate: null };
  }
}

/** خلايا مضغوطة بنفس مقاس شاشة الخصومات والإضافات المرجعية. */
const thClass = `${baseTh} px-1.5! py-1.5! text-[11.5px]!`;
const tdClass = `${baseTd} px-1.5! py-1! text-xs!`;
const inlineLabelClass = "text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap me-1";
const filterBarClass =
  "flex flex-wrap 2xl:flex-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 " +
  "dark:border-slate-800 dark:bg-slate-900 [--ui-control-height:1.75rem] [--ui-font-size-control:11.5px] [--ui-button-height-sm:1.75rem] [&_label]:mb-0";
const compactBase = `${fieldClass} h-7! text-[11.5px]!`;
const compactField = `${compactBase} px-1.5!`;
const compactDate = `${compactBase} w-28 px-1!`;
const compactSearch = `${compactBase} w-full ps-7! pe-2!`;
const badgeBase = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap";
const TONE_OK_BADGE =
  "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
const PUNCH_BADGE = {
  in: TONE_OK_BADGE,
  out: TONE_REQUEST.badge,
  unknown: TONE_CANCEL.badge,
} as const;
const NORMAL_ROW = "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60";
const SELECTED_ROW = "bg-primary-50/60 hover:bg-primary-100/50 dark:bg-primary-950/30 dark:hover:bg-primary-950/50";
const UNLINKED_ROW = `${TONE_REJECT.row} cursor-pointer`;

function pad(n: number) { return String(n).padStart(2, "0"); }
function toDateInput(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nowIsoLocal() {
  const d = new Date();
  return `${toDateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const STATUS_VIEW: Record<ZkConnectionStatus, { label: string; badge: string; dot: string }> = {
  idle: { label: "لم يُختبر", badge: TONE_CANCEL.badge, dot: "bg-slate-500 dark:bg-slate-300" },
  connecting: { label: "جاري الاتصال", badge: TONE_REQUEST.badge, dot: "bg-amber-600 dark:bg-amber-300" },
  connected: { label: "متصل", badge: TONE_OK_BADGE, dot: "bg-emerald-600 dark:bg-emerald-300" },
  disconnected: { label: "غير متصل", badge: TONE_REJECT.badge, dot: "bg-rose-600 dark:bg-rose-300" },
};

type Notice = { kind: "success" | "error" | "info"; text: string } | null;

export default function EmployeeAttendancePage() {
  const navigate = useNavigate();
  const today = new Date();
  const [conn0] = useState(loadConn);
  const [ip, setIp] = useState(conn0.ip);
  const [port, setPort] = useState(conn0.port);
  const [deviceModel, setDeviceModel] = useState(conn0.deviceModel);
  const [from, setFrom] = useState(toDateInput(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toDateInput(today));
  const [status, setStatus] = useState<ZkConnectionStatus>("idle");
  const [notice, setNotice] = useState<Notice>(null);

  const [saved] = useState(loadSaved);
  const [records, setRecords] = useState<AttendanceRecord[]>(saved.records);

  const [pulling, setPulling] = useState(false);
  const [testing, setTesting] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string | null>(saved.lastUpdate);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [search, setSearch] = useState("");
  const [punchFilter, setPunchFilter] = useState("all");
  const [dayFilter, setDayFilter] = useState("");
  const [sortDesc, setSortDesc] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // يمنع أي سحب متزامن (الضغط المتكرر أو التحديث التلقائي أثناء سحب جارٍ).
  const pullingRef = useRef(false);
  const recordsRef = useRef<AttendanceRecord[]>(saved.records);
  // آخر قيم مدخلة، تُقرأ عند التنفيذ الفعلي (يستخدمها المؤقّت التلقائي).
  const inputsRef = useRef({ ip, port, deviceModel, from, to });
  inputsRef.current = { ip, port, deviceModel, from, to };

  // حفظ آخر سحبة تلقائياً ليبقى الجدول كما هو عند الخروج من الشاشة أو إعادة فتح النظام.
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ records, lastUpdate })); } catch { /* التخزين غير متاح */ }
  }, [records, lastUpdate]);

  useEffect(() => {
    try { localStorage.setItem(CONN_KEY, JSON.stringify({ ip, port, deviceModel })); } catch { /* التخزين غير متاح */ }
  }, [ip, port, deviceModel]);

  const rows = records;

  const runPull = useCallback(async () => {
    if (pullingRef.current) return;
    const { ip, port, deviceModel, from, to } = inputsRef.current;
    const invalid = validateConnection(ip, port);
    if (invalid) { setNotice({ kind: "error", text: invalid }); return; }
    if (!from || !to || from > to) {
      setNotice({ kind: "error", text: "الفترة الزمنية غير صحيحة: تاريخ البداية يجب ألا يتجاوز تاريخ النهاية." });
      return;
    }
    pullingRef.current = true;
    setPulling(true);
    setStatus("connecting");
    setNotice(null);
    try {
      const res = await pullAttendance({ ip: ip.trim(), port: Number(port) }, from, to);
      const deviceId = res.serialNumber || `${ip.trim()}:${port}`;
      const label = deviceModel.trim() || res.deviceName || ip.trim();
      const readAt = nowIsoLocal();
      const incoming = res.records.map((r) => toAttendanceRecord(r, deviceId, label, readAt));
      const { merged, summary } = mergeRecords(recordsRef.current, incoming);
      recordsRef.current = merged;
      setRecords(merged);
      setStatus("connected");
      setLastUpdate(readAt);
      setNotice({
        kind: "success",
        text: `تم جلب ${res.records.length} سجل: ${summary.added} جديد، ${summary.duplicates} مكرر.`,
      });
    } catch (e) {
      // لا نمسّ السجلات المعروضة عند الفشل.
      setStatus("disconnected");
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      pullingRef.current = false;
      setPulling(false);
    }
  }, []);

  async function handleTest() {
    const invalid = validateConnection(ip, port);
    if (invalid) { setNotice({ kind: "error", text: invalid }); return; }
    setTesting(true);
    setStatus("connecting");
    setNotice(null);
    const r = await testConnection({ ip: ip.trim(), port: Number(port) });
    setStatus(r.ok ? "connected" : "disconnected");
    setNotice({
      kind: r.ok ? "success" : "error",
      text: r.ok && r.deviceName ? `${r.message} (${r.deviceName})` : r.message,
    });
    setTesting(false);
  }

  // التحديث التلقائي: لا يعمل في الوضع التجريبي، ويتخطى الدورة إن كان هناك سحب جارٍ.
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => { void runPull(); }, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [autoRefresh, runPull]);

  // نوع الحركة الفعلي: من مواعيد شيفت الموظف إن كان له شيفت، وإلا من الجهاز.
  const withPunch = useMemo(() => {
    const emps = new Map(listEmployees().map((e) => [e.id, e]));
    const shifts = new Map(listShifts().map((s) => [s.id, s]));
    return rows.map((r) => {
      const ep = effectivePunch(r.recordTime, r.punch, r.employeeId ? emps.get(r.employeeId) : undefined, shifts);
      return { rec: r, punch: ep.punch, fromShift: ep.fromShift };
    });
  }, [rows]);

  // فلتر «من / إلى»: يعرض بصمات الفترة المحددة فقط (شاملة اليومين).
  const inRange = useMemo(() => withPunch.filter(({ rec }) => {
    const day = rec.recordTime.slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  }), [withPunch, from, to]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const isCode = /^\d+$/.test(q); // رقم فقط = بحث بكود ZK (مطابقة تامة)
    const list = inRange.filter(({ rec: r, punch }) => {
      if (q && (isCode ? r.zkCode !== q : !(r.employeeName ?? "").toLowerCase().includes(q))) return false;
      if (punchFilter !== "all" && punch !== punchFilter) return false;
      if (dayFilter && !r.recordTime.startsWith(dayFilter)) return false;
      return true;
    });
    list.sort((a, b) => (sortDesc ? b.rec.recordTime.localeCompare(a.rec.recordTime) : a.rec.recordTime.localeCompare(b.rec.recordTime)));
    return list;
  }, [inRange, search, punchFilter, dayFilter, sortDesc]);

  const unlinkedCount = inRange.filter(({ rec: r }) => !r.employeeId && !r.isDemo).length;
  const selectedCount = inRange.filter(({ rec: r }) => selected.has(r.key)).length;
  const allVisibleSelected = visible.length > 0 && visible.every(({ rec: r }) => selected.has(r.key));
  const someVisibleSelected = visible.some(({ rec: r }) => selected.has(r.key));

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /** استيراد حركات من ملف نصي (لوجات بصمة) ودمجها دون تكرار مع المسحوب من الجهاز. */
  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // يسمح باختيار نفس الملف مرة أخرى
    if (!file) return;
    let text: string;
    try { text = await file.text(); } catch {
      setNotice({ kind: "error", text: "تعذّرت قراءة الملف." });
      return;
    }
    const { records: raw, skipped } = parseAttendanceText(text);
    if (raw.length === 0) {
      setNotice({ kind: "error", text: `لم يُعثر على أي حركة صالحة في الملف (أسطر مرفوضة: ${skipped}). المطلوب سطر لكل حركة يحوي كود الموظف ثم التاريخ والوقت.` });
      return;
    }
    const readAt = nowIsoLocal();
    const label = deviceModel.trim() || file.name;
    // منع التكرار بين الملف والجهاز: نفس الكود ونفس الوقت = نفس الحركة.
    const known = new Set(recordsRef.current.map((r) => `${r.zkCode}|${r.recordTime}`));
    const incoming = raw
      .filter((r) => { const k = `${r.zkCode}|${r.recordTime}`; if (known.has(k)) return false; known.add(k); return true; })
      .map((r) => toAttendanceRecord(r, `file:${file.name}`, label, readAt));
    const { merged, summary } = mergeRecords(recordsRef.current, incoming);
    recordsRef.current = merged;
    setRecords(merged);
    setLastUpdate(readAt);
    const outside = incoming.filter((r) => { const d = r.recordTime.slice(0, 10); return d < from || d > to; }).length;
    setNotice({
      kind: "success",
      text: `تم استيراد ${summary.added} حركة جديدة من الملف (مكرر: ${raw.length - summary.added}${skipped ? `، أسطر مرفوضة: ${skipped}` : ""}).`
        + (outside ? ` ${outside} منها خارج الفترة المحددة وغير ظاهرة في الجدول.` : ""),
    });
  }

  const headCheckRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (headCheckRef.current) headCheckRef.current.indeterminate = !allVisibleSelected && someVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach(({ rec: r }) => next.delete(r.key));
      else visible.forEach(({ rec: r }) => next.add(r.key));
      return next;
    });
  }
  function toggleOne(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }
  function setNote(key: string, note: string) {
    const upd = (list: AttendanceRecord[]) => list.map((r) => (r.key === key ? { ...r, note } : r));
    recordsRef.current = upd(recordsRef.current);
    setRecords(recordsRef.current);
  }

  const st = STATUS_VIEW[status];
  const busy = pulling || testing;

  /** حقل تاريخ مضغوط مع زرّي اليوم السابق/التالي مطابق لشاشة الخصومات والإضافات. */
  const dateField = (label: string, short: string, value: string, set: (v: string) => void) => (
    <div className="flex shrink-0 items-center">
      <span className={inlineLabelClass}>{short}</span>
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, -1))} disabled={!value || busy}
        aria-label={`${label}: اليوم السابق`} title="اليوم السابق"><ChevronRight aria-hidden="true" className="w-3 h-3" /></button>
      <input type="date" dir="ltr" className={`${compactDate} disabled:opacity-60`} value={value} aria-label={label} title={label}
        onChange={(e) => set(e.target.value)} disabled={busy} />
      <button type="button" className={`${stepBtn} h-7! w-4!`} onClick={() => value && set(addDays(value, 1))} disabled={!value || busy}
        aria-label={`${label}: اليوم التالي`} title="اليوم التالي"><ChevronLeft aria-hidden="true" className="w-3 h-3" /></button>
    </div>
  );

  return (
    <div className="flex flex-col gap-2 min-h-[calc(100vh-9.5rem)]" dir="rtl">
      {/* شريط الاتصال والفترة */}
      <section aria-label="إعدادات جهاز البصمة والفترة" className={filterBarClass}>
        <div className="flex shrink-0 items-center">
          <label htmlFor="zk-ip" className={inlineLabelClass}>IP</label>
          <input id="zk-ip" className={`${compactField} w-32 disabled:opacity-60`} dir="ltr" inputMode="decimal" value={ip}
            onChange={(e) => setIp(e.target.value)} disabled={busy} aria-label="IP Address" />
        </div>
        <div className="flex shrink-0 items-center">
          <label htmlFor="zk-port" className={inlineLabelClass}>Port</label>
          <input id="zk-port" className={`${compactField} w-16 disabled:opacity-60`} dir="ltr" inputMode="numeric" value={port}
            onChange={(e) => setPort(e.target.value)} disabled={busy} aria-label="Port" />
        </div>

        <Button size="sm" variant="outline" className="px-2! gap-1! shrink-0 whitespace-nowrap"
          icon={testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
          onClick={handleTest} disabled={busy}>
          اختبار الاتصال
        </Button>
        <span className={`${badgeBase} shrink-0 ${st.badge}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
          {st.label}
        </span>

        <Button size="sm" className="px-2.5! gap-1! shrink-0 whitespace-nowrap"
          icon={pulling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          onClick={() => void runPull()} disabled={busy}>
          {pulling ? "جاري السحب" : "Start"}
        </Button>

        <div className="flex shrink-0 items-center">
          <label htmlFor="zk-model" className={inlineLabelClass}>جهاز البصمة (الموديل)</label>
          <input id="zk-model" className={`${compactField} w-24 disabled:opacity-60`} dir="ltr" placeholder="MB2000" value={deviceModel}
            onChange={(e) => setDeviceModel(e.target.value)} disabled={busy} />
        </div>

        {dateField("تاريخ من", "من", from, setFrom)}
        {dateField("تاريخ إلى", "إلى", to, setTo)}

        <label className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap text-[11.5px] text-slate-700 dark:text-slate-200 cursor-pointer select-none">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary-700" checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)} />
          تحديث تلقائي
        </label>

        <div className="flex shrink-0 items-center gap-1 ms-auto">
          <Button size="sm" variant="outline" className="w-7 px-0! gap-0!"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${pulling ? "animate-spin" : ""}`} />}
            onClick={() => void runPull()} disabled={busy}
            title="تحديث البيانات" aria-label="تحديث البيانات">
            <span className="sr-only">تحديث البيانات</span>
          </Button>

          <input ref={fileInputRef} type="file" accept=".txt,.dat,.csv,text/plain" className="hidden" onChange={(e) => void handleImportFile(e)} />
          <Button size="sm" variant="outline" className="w-7 px-0! gap-0!" icon={<Upload className="w-3.5 h-3.5" />}
            disabled={busy} onClick={() => fileInputRef.current?.click()}
            title="استيراد لوجات بصمة من ملف TXT" aria-label="استيراد من ملف TXT">
            <span className="sr-only">استيراد من ملف TXT</span>
          </Button>
        </div>
      </section>

      {pulling && (
        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden" role="progressbar" aria-label="جاري سحب السجلات">
          <div className="h-full w-full bg-primary-700 dark:bg-primary-500 animate-pulse" />
        </div>
      )}

      {notice && (
        <div role="status" className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
          notice.kind === "success"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
            : notice.kind === "error"
            ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
            : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"}`}>
          {notice.kind === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
          {notice.text}
        </div>
      )}

      {/* شريط البحث والفلاتر */}
      <section aria-label="فلاتر البحث في الجدول" className={filterBarClass}>
        <div className="relative flex-1 min-w-44 max-w-64">
          <Search aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2 pointer-events-none" />
          <input className={compactSearch} placeholder="بحث بالاسم أو كود ZK" value={search}
            onChange={(e) => setSearch(e.target.value)} aria-label="بحث بالاسم أو كود ZK" />
        </div>
        <select className={`${compactField} w-36 shrink-0`} value={punchFilter} onChange={(e) => setPunchFilter(e.target.value)} aria-label="نوع الحركة">
          <option value="all">كل الحركات</option>
          <option value="in">حضور</option>
          <option value="out">انصراف</option>
          <option value="unknown">غير محدد</option>
        </select>
        <div className="flex shrink-0 items-center">
          <span className={inlineLabelClass}>اليوم</span>
          <input type="date" className={compactDate} dir="ltr" value={dayFilter} onChange={(e) => setDayFilter(e.target.value)} aria-label="تصفية بتاريخ" />
        </div>
        {dayFilter && <Button variant="outline" size="sm" className="px-2!" onClick={() => setDayFilter("")}>مسح التاريخ</Button>}
        {selectedCount > 0 && <Button variant="outline" size="sm" className="px-2!" onClick={() => setSelected(new Set())}>إلغاء التحديد</Button>}
      </section>

      {/* الجدول */}
      <section aria-label="جدول حركات البصمة"
        className="flex-1 min-h-[320px] overflow-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table dir="rtl" className="w-full min-w-[960px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col" className={`${thClass} w-32`}>جهاز البصمة</th>
              <th scope="col" className={`${thClass} w-36`}>تاريخ القراءة</th>
              <th scope="col" className={`${thClass} w-24`}>نوع الحركة</th>
              <th scope="col" className={`${thClass} w-40`}>
                <button type="button" className="inline-flex items-center gap-1 font-bold text-white hover:text-blue-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded"
                  onClick={() => setSortDesc((v) => !v)}>
                  تاريخ الحركة {sortDesc ? <ArrowDown aria-hidden="true" className="w-3.5 h-3.5" /> : <ArrowUp aria-hidden="true" className="w-3.5 h-3.5" />}
                </button>
              </th>
              <th scope="col" className={`${thClass} w-20`}>كود ZK</th>
              <th scope="col" className={`${thClass} min-w-44`}>الموظف</th>
              <th scope="col" className={`${thClass} min-w-44`}>ملاحظات</th>
              <th scope="col" className={`${thClass} w-10`}>
                <input ref={headCheckRef} type="checkbox" className={`${checkClass} h-4! w-4! align-middle`} checked={allVisibleSelected}
                  onChange={toggleAll} aria-label="تحديد الكل" />
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  <Fingerprint aria-hidden="true" className="mx-auto mb-2 w-8 h-8 text-slate-300 dark:text-slate-600" />
                  {inRange.length === 0 && rows.length === 0 ? "لا توجد سجلات. أدخل بيانات الجهاز واضغط Start لسحب الحركات." : inRange.length === 0 ? "لا توجد بصمات في الفترة المحددة." : "لا توجد سجلات مطابقة للتصفية."}
                </td>
              </tr>
            )}
            {visible.map(({ rec: r, punch, fromShift }) => (
              <tr key={r.key}
                className={`border-y border-slate-200/80 dark:border-slate-700/70 transition-colors ${!r.employeeName ? UNLINKED_ROW : selected.has(r.key) ? SELECTED_ROW : NORMAL_ROW}`}
                title={!r.employeeName ? "اضغط مرتين لتسجيل الموظف" : undefined}
                onDoubleClick={!r.employeeName ? () => navigate(`/settings/hr/add-employee?zk=${encodeURIComponent(r.zkCode)}&from=employee-attendance`) : undefined}>
                <td className={`${tdClass} text-center`}>{r.deviceLabel}</td>
                <td className={`${tdClass} tabular-nums text-center`} dir="ltr"><DateTimeCell value={formatRecordTime(r.readAt)} /></td>
                <td className={`${tdClass} text-center`} title={fromShift ? "محسوب من مواعيد شيفت الموظف" : undefined}>
                  <span className={`${badgeBase} ${PUNCH_BADGE[punch]}`}>
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                    {punch === "in" ? "حضور" : punch === "out" ? "انصراف" : (r.punchRaw ?? "غير محدد")}
                  </span>
                </td>
                <td className={`${tdClass} tabular-nums text-center`} dir="ltr"><DateTimeCell value={formatRecordTime(r.recordTime)} /></td>
                <td className={`${tdClass} tabular-nums text-center`} dir="ltr">{r.zkCode}</td>
                <td className={`${tdClass} text-center font-medium`}>
                  {r.employeeName ? (
                    <EmployeeNameLink employeeId={r.employeeId} className="text-slate-800 dark:text-slate-100">{r.employeeName}</EmployeeNameLink>
                  ) : (
                    <span className={`${badgeBase} ${TONE_REJECT.badge}`}><AlertTriangle aria-hidden="true" className="w-3 h-3" />الموظف غير مسجل</span>
                  )}
                </td>
                <td className={`${baseTd} p-0.5! text-xs!`}>
                  <input className={`${cellInput} h-7! px-1.5! text-xs!`}
                    value={r.note} onChange={(e) => setNote(r.key, e.target.value)} aria-label="ملاحظة" />
                </td>
                <td className={`${tdClass} text-center`}>
                  <input type="checkbox" className={`${checkClass} h-4! w-4! align-middle`} checked={selected.has(r.key)}
                    onChange={() => toggleOne(r.key)} aria-label={`تحديد السجل ${r.zkCode}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* الشريط السفلي */}
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <span className="tabular-nums">السجل <b className="text-primary-700 dark:text-primary-400">{visible.length} / {inRange.length}</b></span>
        <span className="text-slate-500 dark:text-slate-400" dir="rtl">
          الفترة المعروضة: <b dir="ltr" className="tabular-nums">{from || "—"} → {to || "—"}</b>
          {rows.length > inRange.length && <> — مخفي خارج الفترة: <b className="tabular-nums">{rows.length - inRange.length}</b></>}
        </span>
        <span className="tabular-nums">المحدد: <b>{selectedCount}</b></span>
        <span className="tabular-nums">غير مرتبط بموظف: <b className={unlinkedCount ? "text-rose-600 dark:text-rose-400" : ""}>{unlinkedCount}</b></span>
        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
          آخر تحديث: {lastUpdate ? formatRecordTime(lastUpdate) : "—"}
        </span>
        <div className="ms-auto flex items-center gap-2">
          {/* الترحيل خطوة منفصلة عن Start. لا يوجد حالياً تكامل مع نظام الحضور والانصراف (الشاشة placeholder). */}
          <span className="text-[11px] text-slate-500 dark:text-slate-400">الترحيل غير متاح: لا يوجد نظام حضور وانصراف مرتبط بعد</span>
          <Button size="sm" variant="outline" className="px-2.5! gap-1!" icon={<Download className="w-3.5 h-3.5" />} disabled
            title="لا يوجد تكامل مع نظام الحضور والانصراف حالياً">
            ترحيل إلى الحضور والانصراف
          </Button>
        </div>
      </footer>
    </div>
  );
}

/** التاريخ بلون والوقت بلون مميز، في منتصف الخلية (الصيغة: yyyy/mm/dd HH:mm). */
function DateTimeCell({ value }: { value: string }) {
  const [date, time] = value.split(" ");
  return (
    <bdi className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
      <span className="text-slate-500 dark:text-slate-400">{date}</span>
      {time && <span className="text-primary-700 dark:text-primary-400 font-semibold">{time}</span>}
    </bdi>
  );
}

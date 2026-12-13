import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Fingerprint, Play, RefreshCw, Wifi, Loader2, AlertTriangle, CheckCircle2,
  XCircle, Search, ArrowUp, ArrowDown, Download, Upload,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Badge } from "../../../shared/ui";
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

const fieldClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 disabled:opacity-60 " +
  "dark:border-slate-600";
const labelClass = "block text-[11px] font-medium text-slate-500 mb-1";
const cellClass = "border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm";

function pad(n: number) { return String(n).padStart(2, "0"); }
function toDateInput(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nowIsoLocal() {
  const d = new Date();
  return `${toDateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const STATUS_VIEW: Record<ZkConnectionStatus, { label: string; tone: "slate" | "amber" | "emerald" | "rose" }> = {
  idle: { label: "لم يُختبر", tone: "slate" },
  connecting: { label: "جاري الاتصال", tone: "amber" },
  connected: { label: "متصل", tone: "emerald" },
  disconnected: { label: "غير متصل", tone: "rose" },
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

  return (
    <div className="flex flex-col gap-3" dir="rtl">
      {/* العنوان */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-950/40 flex items-center justify-center">
          <Fingerprint className="w-5 h-5 text-primary-700 dark:text-primary-400" />
        </div>
        <div>
          <h1 className="text-page-title text-slate-800">حضور الموظفين</h1>
          <p className="text-xs text-slate-500">سحب حركات البصمة من أجهزة ZKTeco ومراجعتها قبل الترحيل</p>
        </div>
      </div>

      {/* شريط الأدوات */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-end gap-x-3 gap-y-3">
        <div className="w-40">
          <label className={labelClass}>IP</label>
          <input className={fieldClass} dir="ltr" inputMode="decimal" value={ip}
            onChange={(e) => setIp(e.target.value)} disabled={busy} aria-label="IP Address" />
        </div>
        <div className="w-24">
          <label className={labelClass}>Port</label>
          <input className={fieldClass} dir="ltr" inputMode="numeric" value={port}
            onChange={(e) => setPort(e.target.value)} disabled={busy} aria-label="Port" />
        </div>

        <Button variant="outline" icon={testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
          onClick={handleTest} disabled={busy}>
          اختبار الاتصال
        </Button>
        <div className="pb-2"><Badge tone={st.tone} dot>{st.label}</Badge></div>

        <Button icon={pulling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          onClick={() => void runPull()} disabled={busy}>
          {pulling ? "جاري السحب" : "Start"}
        </Button>

        <div className="w-36">
          <label className={labelClass}>جهاز البصمة (الموديل)</label>
          <input className={fieldClass} dir="ltr" placeholder="MB2000" value={deviceModel}
            onChange={(e) => setDeviceModel(e.target.value)} disabled={busy} />
        </div>
        <div className="w-40">
          <label className={labelClass}>من</label>
          <input type="date" className={fieldClass} dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} disabled={busy} />
        </div>
        <div className="w-40">
          <label className={labelClass}>إلى</label>
          <input type="date" className={fieldClass} dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} disabled={busy} />
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-600 pb-2 cursor-pointer select-none">
          <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)} />
          تحديث تلقائي
        </label>

        <Button variant="outline" className="!w-10 !px-0 !gap-0"
          icon={<RefreshCw className={`w-4 h-4 ${pulling ? "animate-spin" : ""}`} />}
          onClick={() => void runPull()} disabled={busy}
          title="تحديث البيانات" aria-label="تحديث البيانات">
          <span className="sr-only">تحديث البيانات</span>
        </Button>

        <input ref={fileInputRef} type="file" accept=".txt,.dat,.csv,text/plain" className="hidden" onChange={(e) => void handleImportFile(e)} />
        <Button variant="outline" className="!w-10 !px-0 !gap-0" icon={<Upload className="w-4 h-4" />}
          disabled={busy} onClick={() => fileInputRef.current?.click()}
          title="استيراد لوجات بصمة من ملف TXT" aria-label="استيراد من ملف TXT">
          <span className="sr-only">استيراد من ملف TXT</span>
        </Button>

      </div>

      {pulling && (
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden" role="progressbar" aria-label="جاري سحب السجلات">
          <div className="h-full w-full bg-primary-600 animate-pulse" />
        </div>
      )}

      {notice && (
        <div role="status" className={`flex items-center gap-2 text-sm rounded-xl border px-3 py-2 ${
          notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800"
          : notice.kind === "error" ? "border-rose-300 bg-rose-50 text-rose-800"
          : "border-slate-300 bg-slate-50 text-slate-700"}`}>
          {notice.kind === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
          {notice.text}
        </div>
      )}

      {/* أدوات الجدول */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-64">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5 pointer-events-none" />
          <input className={`${fieldClass} pr-8`} placeholder="بحث بالاسم أو كود ZK" value={search}
            onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${fieldClass} !w-40`} value={punchFilter} onChange={(e) => setPunchFilter(e.target.value)} aria-label="نوع الحركة">
          <option value="all">كل الحركات</option>
          <option value="in">حضور</option>
          <option value="out">انصراف</option>
          <option value="unknown">غير محدد</option>
        </select>
        <div className="w-40">
          <input type="date" className={fieldClass} dir="ltr" value={dayFilter} onChange={(e) => setDayFilter(e.target.value)} aria-label="تصفية بتاريخ" />
        </div>
        {dayFilter && <Button variant="ghost" size="sm" onClick={() => setDayFilter("")}>مسح التاريخ</Button>}
        {selectedCount > 0 && <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>إلغاء التحديد</Button>}
      </div>

      {/* الجدول */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-420px)] min-h-[260px]">
        <table dir="rtl" className="w-full min-w-[900px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="bg-primary-50 dark:bg-slate-800 text-slate-700 text-sm font-bold">
              <th className={`${cellClass} w-36 text-center`}>جهاز البصمة</th>
              <th className={`${cellClass} w-40 text-center`}>تاريخ القراءة</th>
              <th className={`${cellClass} w-28 text-center`}>نوع الحركة</th>
              <th className={`${cellClass} w-44 text-center`}>
                <button className="inline-flex items-center gap-1 font-bold" onClick={() => setSortDesc((v) => !v)}>
                  تاريخ الحركة {sortDesc ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />}
                </button>
              </th>
              <th className={`${cellClass} w-24 text-center`}>كود ZK</th>
              <th className={`${cellClass} w-60 text-center`}>الموظف</th>
              <th className={`${cellClass} w-52`}>ملاحظات</th>
              <th className={`${cellClass} w-12 text-center`}>
                <input ref={headCheckRef} type="checkbox" className="w-4 h-4 accent-primary-700" checked={allVisibleSelected}
                  onChange={toggleAll} aria-label="تحديد الكل" />
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="text-center text-sm text-slate-400 py-16 border border-slate-200 dark:border-slate-700">
                  {inRange.length === 0 && rows.length === 0 ? "لا توجد سجلات. أدخل بيانات الجهاز واضغط Start لسحب الحركات." : inRange.length === 0 ? "لا توجد بصمات في الفترة المحددة." : "لا توجد سجلات مطابقة للتصفية."}
                </td>
              </tr>
            )}
            {visible.map(({ rec: r, punch, fromShift }) => (
              <tr key={r.key}
                className={`${!r.employeeName ? "bg-rose-50 dark:bg-rose-950/20 cursor-pointer" : selected.has(r.key) ? "bg-primary-50/60 dark:bg-primary-950/20" : ""}`}
                title={!r.employeeName ? "اضغط مرتين لتسجيل الموظف" : undefined}
                onDoubleClick={!r.employeeName ? () => navigate(`/settings/hr/add-employee?zk=${encodeURIComponent(r.zkCode)}&from=employee-attendance`) : undefined}>
                <td className={`${cellClass} text-center`}>{r.deviceLabel}</td>
                <td className={`${cellClass} tabular-nums text-center`} dir="ltr"><DateTimeCell value={formatRecordTime(r.readAt)} /></td>
                <td className={`${cellClass} text-center`} title={fromShift ? "محسوب من مواعيد شيفت الموظف" : undefined}>
                  <Badge size="sm" dot tone={punch === "in" ? "emerald" : punch === "out" ? "amber" : "slate"}>
                    {punch === "in" ? "حضور" : punch === "out" ? "انصراف" : (r.punchRaw ?? "غير محدد")}
                  </Badge>
                </td>
                <td className={`${cellClass} tabular-nums text-center`} dir="ltr"><DateTimeCell value={formatRecordTime(r.recordTime)} /></td>
                <td className={`${cellClass} tabular-nums text-center`} dir="ltr">{r.zkCode}</td>
                <td className={`${cellClass} text-center`}>
                  {r.employeeName ? (
                    <span className="text-slate-800">{r.employeeName}</span>
                  ) : (
                    <Badge tone="rose" size="sm"><AlertTriangle className="w-3 h-3" />الموظف غير مسجل</Badge>
                  )}
                </td>
                <td className={`${cellClass} !p-1`}>
                  <input className="h-8 w-full bg-transparent px-2 text-sm focus:outline-none focus:bg-white focus:ring-1 focus:ring-primary-300 rounded"
                    value={r.note} onChange={(e) => setNote(r.key, e.target.value)} aria-label="ملاحظة" />
                </td>
                <td className={`${cellClass} text-center`}>
                  <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={selected.has(r.key)}
                    onChange={() => toggleOne(r.key)} aria-label={`تحديد السجل ${r.zkCode}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* التذييل */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-600">
        <span>السجل <b className="text-primary-700">{visible.length} / {inRange.length}</b></span>
        <span className="text-xs text-slate-500" dir="rtl">
          الفترة المعروضة: <b dir="ltr">{from || "—"} → {to || "—"}</b>
          {rows.length > inRange.length && <> — مخفي خارج الفترة: <b>{rows.length - inRange.length}</b></>}
        </span>
        <span>المحدد: <b>{selectedCount}</b></span>
        <span>غير مرتبط بموظف: <b className={unlinkedCount ? "text-rose-600" : ""}>{unlinkedCount}</b></span>
        <span className="text-xs text-slate-400">
          آخر تحديث: {lastUpdate ? formatRecordTime(lastUpdate) : "—"}
        </span>
        <div className="ms-auto flex items-center gap-2">
          {/* الترحيل خطوة منفصلة عن Start. لا يوجد حالياً تكامل مع نظام الحضور والانصراف (الشاشة placeholder). */}
          <span className="text-xs text-slate-400">الترحيل غير متاح: لا يوجد نظام حضور وانصراف مرتبط بعد</span>
          <Button variant="outline" icon={<Download className="w-4 h-4" />} disabled
            title="لا يوجد تكامل مع نظام الحضور والانصراف حالياً">
            ترحيل إلى الحضور والانصراف
          </Button>
        </div>
      </div>
    </div>
  );
}

/** التاريخ بلون والوقت بلون أخف/مختلف، في منتصف الخلية (الصيغة: yyyy/mm/dd HH:mm). */
function DateTimeCell({ value }: { value: string }) {
  const [date, time] = value.split(" ");
  return (
    <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
      <span className="text-slate-700 dark:text-slate-200">{date}</span>
      {time && <span className="text-primary-600 dark:text-primary-400 font-medium">{time}</span>}
    </span>
  );
}

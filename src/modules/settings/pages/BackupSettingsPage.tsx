import { useRef, useState } from "react";
import { Download, Upload, CheckCircle2, AlertTriangle } from "lucide-react";
import DemoBackupSection from "../components/DemoBackupSection";

/** مفاتيح بيانات النظام المخزَّنة في المتصفح (تبدأ بـ clinic.). لا تشمل جلسة الدخول ولا إعدادات المظهر. */
const DATA_PREFIX = "clinic.";

function pad(n: number) { return String(n).padStart(2, "0"); }

export default function BackupSettingsPage() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<{ name: string; data: Record<string, unknown> } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    try {
      const parsed = JSON.parse(await file.text()) as { app?: unknown; data?: unknown };
      const data = parsed?.data;
      if (parsed?.app !== "clinic-management-system" || !data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("format");
      }
      const keys = Object.keys(data);
      if (keys.some((k) => !k.startsWith(DATA_PREFIX))) throw new Error("format");
      setPending({ name: file.name, data: data as Record<string, unknown> });
    } catch {
      setPending(null);
      setResult({ ok: false, text: "الملف غير صالح: اختر ملف نسخة احتياطية تم تنزيله من هذه الشاشة." });
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function confirmRestore() {
    if (!pending) return;
    try {
      // استبدال كامل: نحذف بيانات النظام الحالية ثم نكتب بيانات النسخة.
      const existing: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(DATA_PREFIX)) existing.push(k);
      }
      existing.forEach((k) => localStorage.removeItem(k));
      for (const [k, v] of Object.entries(pending.data)) localStorage.setItem(k, JSON.stringify(v));
      // إعادة تحميل الصفحة ليقرأ النظام البيانات المستعادة.
      window.location.reload();
    } catch {
      setResult({ ok: false, text: "تعذّرت الاستعادة (مساحة التخزين غير متاحة)." });
      setPending(null);
    }
  }

  function handleBackup() {
    try {
      const data: Record<string, unknown> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(DATA_PREFIX)) continue;
        const raw = localStorage.getItem(key);
        try { data[key] = raw === null ? null : JSON.parse(raw); } catch { data[key] = raw; }
      }
      const now = new Date();
      const backup = { app: "clinic-management-system", createdAt: now.toISOString(), data };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `clinic-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const n = Object.keys(data).length;
      setResult({ ok: true, text: n ? `تم تنزيل النسخة الاحتياطية (${n} مجموعة بيانات).` : "تم تنزيل النسخة، لكن لا توجد بيانات محفوظة حالياً." });
    } catch {
      setResult({ ok: false, text: "تعذّر إنشاء النسخة الاحتياطية." });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">النسخ الاحتياطي</h1>
        <p className="text-sm text-slate-500 mt-0.5">تنزيل نسخة من بيانات النظام المحفوظة على هذا المتصفح أو استعادتها من ملف</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-xl">
        <p className="text-sm text-slate-600 leading-relaxed mb-4">
          يتم حفظ النسخة كملف JSON على جهازك. تشمل بيانات النظام المخزّنة محلياً (مثل التعاقدات والخدمات والأسعار)،
          ولا تشمل كلمة المرور أو جلسة الدخول.
        </p>
        <button
          onClick={handleBackup}
          className="flex items-center gap-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          <Download className="w-4 h-4" />
          تنزيل نسخة احتياطية
        </button>

        <hr className="my-5 border-slate-200" />
        <p className="text-sm text-slate-600 leading-relaxed mb-3">
          استعادة نسخة سابقة من ملف. <b>تحذير:</b> ستستبدل البيانات الحالية بالكامل ببيانات الملف.
        </p>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])} />
        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          <Upload className="w-4 h-4" />
          استعادة نسخة احتياطية
        </button>

        {pending && (
          <div role="alertdialog" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 p-3 text-sm">
            <p className="mb-3">
              سيتم استبدال البيانات الحالية بمحتوى الملف «{pending.name}» ({Object.keys(pending.data).length} مجموعة بيانات). هل تريد المتابعة؟
            </p>
            <div className="flex gap-2">
              <button onClick={confirmRestore} className="bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
                نعم، استعد البيانات
              </button>
              <button onClick={() => setPending(null)} className="bg-white border border-slate-300 text-slate-700 text-sm px-4 py-2 rounded-lg">
                إلغاء
              </button>
            </div>
          </div>
        )}

        {result && (
          <p role="status" className={`mt-4 flex items-center gap-2 text-sm ${result.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {result.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {result.text}
          </p>
        )}
      </div>

      <DemoBackupSection />
    </div>
  );
}

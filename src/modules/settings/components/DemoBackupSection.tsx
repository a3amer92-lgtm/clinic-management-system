import { useEffect, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { applyDemoBackup, demoBackupUrl, fetchDemoBackup, type DemoBackup } from "../services/demoBackup";

/** قسم النسخة التجريبية داخل شاشة النسخ الاحتياطي. */
export default function DemoBackupSection() {
  const [demo, setDemo] = useState<DemoBackup | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    fetchDemoBackup().then(setDemo, () => setError("تعذّر تحميل ملف النسخة التجريبية."));
  }, []);

  function restore() {
    if (!demo) return;
    try {
      applyDemoBackup(demo);
      window.location.reload();
    } catch {
      setConfirming(false);
      setError("تعذّرت الاستعادة (مساحة التخزين غير متاحة). بياناتك الحالية لم تتغير.");
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 max-w-xl">
      <h2 className="text-sm font-bold text-slate-800 mb-2">النسخة التجريبية (Demo)</h2>
      {demo && (
        <dl className="text-sm text-slate-600 mb-4">
          <div className="flex gap-2"><dt>إصدار النسخة:</dt><dd dir="ltr">{demo.version}</dd></div>
          <div className="flex gap-2"><dt>تاريخ الإنشاء:</dt><dd>{new Date(demo.createdAt).toLocaleString("ar-EG")}</dd></div>
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={demoBackupUrl()} download="clinic-demo-backup.json"
          className="flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
          <Download className="w-4 h-4" />
          تحميل النسخة التجريبية الأصلية
        </a>
        <button type="button" disabled={!demo} onClick={() => setConfirming(true)}
          className="flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-60">
          <RotateCcw className="w-4 h-4" />
          استعادة نسخة Demo
        </button>
      </div>

      {confirming && (
        <div role="alertdialog" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 p-3 text-sm">
          <p className="mb-3">سيتم استبدال البيانات الحالية بالكامل ببيانات Demo. هل تريد المتابعة؟</p>
          <div className="flex gap-2">
            <button type="button" onClick={restore} className="bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
              نعم، استعد بيانات Demo
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="bg-white border border-slate-300 text-slate-700 text-sm px-4 py-2 rounded-lg">
              إلغاء
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>}
    </div>
  );
}

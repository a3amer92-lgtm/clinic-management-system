import { useState } from "react";
import Modal from "../../../shared/ui/Modal";
import { applyDemoBackup, DEMO_DISMISS_KEY, fetchDemoBackup, hasUserData } from "../services/demoBackup";

function shouldOffer(): boolean {
  try { return localStorage.getItem(DEMO_DISMISS_KEY) !== "1" && !hasUserData(); } catch { return false; }
}

/** عرض تحميل بيانات Demo عند أول تشغيل (لا يظهر إن وُجدت بيانات محلية). */
export default function DemoFirstRunPrompt() {
  const [open, setOpen] = useState(shouldOffer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function dismiss() {
    try { localStorage.setItem(DEMO_DISMISS_KEY, "1"); } catch { /* التخزين غير متاح */ }
    setOpen(false);
  }

  async function load() {
    setBusy(true);
    setError("");
    try {
      const backup = await fetchDemoBackup();
      // قد تكون البيانات أُدخلت من تبويب آخر أثناء التحميل: لا نكتب فوقها.
      if (hasUserData()) { setOpen(false); return; }
      applyDemoBackup(backup);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تحميل بيانات Demo.");
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={dismiss} title="بيانات تجريبية" size="sm" closeOnBackdrop={false}>
      <p className="text-sm mb-4">لا توجد بيانات محفوظة على هذا المتصفح. هل تريد تحميل بيانات Demo؟</p>
      {error && <p role="alert" className="text-sm text-rose-600 mb-3">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void load()} className="bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60">
          {busy ? "جاري التحميل…" : "تحميل بيانات Demo"}
        </button>
        <button type="button" disabled={busy} onClick={dismiss} className="border border-slate-300 text-sm px-4 py-2 rounded-lg">
          البدء بدون بيانات
        </button>
      </div>
    </Modal>
  );
}

import { Download } from "lucide-react";
import { usePwaInstall } from "../hooks/usePwaInstall";

/**
 * "تثبيت التطبيق" button. Renders nothing unless the browser has fired
 * beforeinstallprompt (i.e. the app is actually installable and not
 * already installed/dismissed).
 */
export default function InstallAppButton() {
  const { canInstall, promptInstall } = usePwaInstall();

  if (!canInstall) return null;

  return (
    <button
      onClick={promptInstall}
      className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary-50 text-primary-700 text-xs font-semibold hover:bg-primary-100 transition-colors border border-primary-100"
      title="تثبيت التطبيق على الجهاز"
    >
      <Download className="w-3.5 h-3.5" />
      تثبيت التطبيق
    </button>
  );
}

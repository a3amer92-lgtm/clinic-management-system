import { useState } from "react";
import { ListPlus } from "lucide-react";
import WaitingQueueTable from "../components/WaitingQueueTable";
import AddToQueueModal from "../components/AddToQueueModal";
import Toast from "../components/Toast";

export default function QueuePage() {
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-page-title text-slate-800">قائمة الانتظار</h1>
          <p className="text-sm text-slate-500 mt-0.5">استدعاء المرضى وتحويلهم للطبيب وإدارة ترتيب الانتظار</p>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shrink-0"
        >
          <ListPlus className="w-4 h-4" /> إضافة إلى القائمة
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <WaitingQueueTable />
      </div>

      {adding && (
        <AddToQueueModal
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); setToast("تمت الإضافة إلى قائمة الانتظار"); }}
        />
      )}
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

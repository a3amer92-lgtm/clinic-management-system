import { useState } from "react";
import { useAuth } from "../../../auth/AuthContext";
import { advanceRequestPermissions } from "../services/advanceRequestPermissions";
import AdvanceRequestsPage from "./AdvanceRequestsPage";
import AdvancesPage from "./AdvancesPage";

/**
 * شاشة «السلف»: متاحة لكل الموظفين لتقديم ومتابعة طلباتهم (طلباتهم فقط).
 * تبويب «السلف المعتمدة» (السجل المالي لكل الموظفين) لموظف HR فقط، ولا يُركَّب أصلاً لغيره.
 */
export default function AdvancesHubPage() {
  const { user } = useAuth();
  const canManage = advanceRequestPermissions(user?.role ?? "").manageLedger;
  const [tab, setTab] = useState<"requests" | "ledger">("requests");
  const active = canManage ? tab : "requests";
  const TABS = [["requests", "طلبات السلف"], ["ledger", "السلف المعتمدة"]] as const;
  return (
    <div className="flex flex-col gap-2">
      {canManage && (
        <div role="tablist" aria-label="أقسام السلف" className="flex gap-1">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={active === id} onClick={() => setTab(id)}
              className={`rounded-lg border px-3 py-1 text-sm font-medium transition-colors ${active === id
                ? "border-primary-600 bg-primary-700 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"}`}>{label}</button>
          ))}
        </div>
      )}
      {active === "requests" ? <AdvanceRequestsPage /> : <AdvancesPage />}
    </div>
  );
}

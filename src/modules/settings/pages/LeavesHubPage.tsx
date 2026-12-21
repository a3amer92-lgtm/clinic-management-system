import { useSearchParams } from "react-router-dom";
import { Umbrella, Users } from "lucide-react";
import LeaveTypesPage from "../../hr/pages/LeaveTypesPage";
import LeaveSystemsPage from "../../hr/pages/LeaveSystemsPage";
import SectionTabs from "../components/SectionTabs";

/**
 * الإعدادات ← الموارد البشرية ← الإجازات.
 * صفحة مستقلة بشريط تبويبات واحد: أنواع الإجازات | نظام الإجازات للموظفين.
 * الشاشتان الحاليتان تُعرضان كما هما، واحدة في كل مرة، ويفتح «أنواع الإجازات» افتراضياً (?section=systems للثاني).
 */
type SectionId = "types" | "systems";

export default function LeavesHubPage() {
  const [params, setParams] = useSearchParams();
  const section: SectionId = params.get("section") === "systems" ? "systems" : "types";

  function select(id: SectionId) {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id === "types") n.delete("section"); else n.set("section", id);
      return n;
    }, { replace: true });
  }

  return (
    <div className="flex flex-col gap-(--ui-section-gap)">
      <SectionTabs<SectionId> label="أقسام الإجازات" active={section} onSelect={select} tabs={[
        { id: "types", label: "أنواع الإجازات", icon: Umbrella },
        { id: "systems", label: "نظام الإجازات للموظفين", icon: Users },
      ]} />
      {section === "types" ? <LeaveTypesPage /> : <LeaveSystemsPage />}
    </div>
  );
}

import { useSearchParams } from "react-router-dom";
import { Settings, Clock, CheckCircle2, Coins, ClipboardList } from "lucide-react";
import PayrollSettingsPage, { type TabId } from "../../hr/pages/PayrollSettingsPage";
import SalarySystemsPage from "./SalarySystemsPage";
import PayrollItemsPage from "../../hr/pages/PayrollItemsPage";
import SectionTabs, { type SectionTab } from "../components/SectionTabs";

/**
 * الإعدادات ← الموارد البشرية ← إعدادات الرواتب.
 * صفحة واحدة بشريط تبويبات علوي واحد (5 تبويبات، سطر واحد):
 * عام | الغياب والتأخير | الاعتماد والصرف | أنظمة المرتبات | بنود المرتبات.
 * الأقسام الثلاثة الأولى هي أقسام «إعدادات الرواتب» الأصلية نفسها (نفس المكوّن ونفس الحفظ)،
 * والآخران هما شاشتا «أنظمة المرتبات» و«بنود المرتبات» الحاليتان دون أي تعديل.
 * يُعرض محتوى تبويب واحد فقط، والتبويب النشط في الرابط (?section=) ويفتح «عام» افتراضياً.
 */
type SectionId = TabId | "systems" | "items";
const ORDER: { id: SectionId; label: string; icon: SectionTab<SectionId>["icon"] }[] = [
  { id: "general", label: "عام", icon: Settings },
  { id: "absence", label: "الغياب والتأخير", icon: Clock },
  { id: "approval", label: "الاعتماد والصرف", icon: CheckCircle2 },
  { id: "systems", label: "أنظمة المرتبات", icon: Coins },
  { id: "items", label: "بنود المرتبات", icon: ClipboardList },
];

export default function PayrollSettingsHubPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("section");
  const section: SectionId = ORDER.some((s) => s.id === raw) ? (raw as SectionId) : "general";

  function select(id: SectionId) {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id === "general") n.delete("section"); else n.set("section", id);
      return n;
    }, { replace: true });
  }

  const bar = (errCount?: (t: TabId) => number) => (
    <SectionTabs label="أقسام إعدادات الرواتب" active={section} onSelect={select}
      tabs={ORDER.map((t) => ({ ...t, badge: errCount && t.id !== "systems" && t.id !== "items" ? errCount(t.id) : undefined }))} />
  );

  if (section === "systems" || section === "items") {
    return (
      <div className="flex flex-col gap-(--ui-section-gap)">
        {bar()}
        {section === "systems" ? <SalarySystemsPage /> : <PayrollItemsPage />}
      </div>
    );
  }
  return <PayrollSettingsPage tab={section} onTabChange={select} renderTabBar={({ errCount }) => bar(errCount)} />;
}

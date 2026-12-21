import { useSearchParams } from "react-router-dom";
import { FileSignature, FolderCheck } from "lucide-react";
import ContractPolicyPage from "../../hr/pages/ContractPolicyPage";
import HiringDocumentsPage from "../../hr/pages/HiringDocumentsPage";
import SectionTabs from "../components/SectionTabs";

/**
 * الإعدادات ← الموارد البشرية ← سياسة عقود العاملين.
 * صفحة واحدة بشريط تبويبات واحد: سياسة عقود العاملين | مسوغات التعيين.
 * «سياسة عقود العاملين» هي الشاشة الحالية كما هي، و«مسوغات التعيين» شاشة إدارة المسوغات (إضافة/حذف/طباعة من الهيدر).
 * يفتح التبويب الأول افتراضياً (?section=hiring-documents للثاني).
 */
type SectionId = "policy" | "hiring-documents";

export default function ContractsPolicyHubPage() {
  const [params, setParams] = useSearchParams();
  const section: SectionId = params.get("section") === "hiring-documents" ? "hiring-documents" : "policy";

  function select(id: SectionId) {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id === "policy") n.delete("section"); else n.set("section", id);
      return n;
    }, { replace: true });
  }

  return (
    <div className="flex flex-col gap-(--ui-section-gap)">
      <SectionTabs<SectionId> label="أقسام سياسة عقود العاملين" active={section} onSelect={select} tabs={[
        { id: "policy", label: "سياسة عقود العاملين", icon: FileSignature },
        { id: "hiring-documents", label: "مسوغات التعـيين", icon: FolderCheck },
      ]} />
      {section === "policy"
        ? <ContractPolicyPage />
        : <HiringDocumentsPage />}
    </div>
  );
}

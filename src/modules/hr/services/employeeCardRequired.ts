/**
 * البيانات الأساسية المطلوبة قبل حفظ كارت جديد (موظف جديد، أو كارت لموظف موجود).
 * تُفحص عند الإنشاء فقط؛ الكروت المحفوظة سابقاً لا تُمنع من الحفظ ولا يُعاد فحصها.
 * دالة نقية: لا تقرأ التخزين ولا تكتب فيه.
 *
 * مفتاح كل حقل هو المفتاح المستخدم في شاشة الكارت لتمييز الحقل بالأحمر؛ وللقوائم المربوطة (الوحدة، القسم…)
 * يكون المفتاح هو حقل الاسم المحفوظ بجوار المعرّف.
 */
export const REQUIRED_CARD_FIELDS = [
  { key: "code", label: "الكود" },
  { key: "name", label: "الاسم" },
  { key: "address", label: "العنوان" },
  { key: "mobile", label: "موبايل" },
  { key: "birthDate", label: "تاريخ ميلاد" },
  { key: "nationalId", label: "رقم قومي" },
  { key: "qualification", label: "مؤهل دراسي" },
  { key: "unit", label: "الوحدة" },
  { key: "section", label: "القسم" },
  { key: "workStart", label: "بداية عمل" },
  { key: "jobTitle", label: "مسمى وظيفي" },
  { key: "leaveSystem", label: "نظام الاجازات" },
  { key: "permissionSystem", label: "نظام الاستئذان" },
  { key: "attendanceSystem", label: "نظام الحضور" },
  { key: "lateSystem", label: "نظام التأخير" },
  { key: "salarySystemId", label: "نظام المرتب" },
] as const;

export type RequiredCardKey = (typeof REQUIRED_CARD_FIELDS)[number]["key"];
export type MissingField = { key: RequiredCardKey; label: string };

/** الحقول المطلوبة الفارغة (أو المسافات فقط)، بترتيب ظهورها في الكارت. */
export function missingRequiredFields(d: Record<string, unknown>): MissingField[] {
  return REQUIRED_CARD_FIELDS.filter(({ key }) => {
    const v = d[key];
    return !(typeof v === "string" && v.trim());
  }).map(({ key, label }) => ({ key, label }));
}

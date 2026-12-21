import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** أيقونة اختيارية قبل العنوان (مثل شاشة حضور الموظفين). */
  icon?: ReactNode;
  /** أزرار الإجراءات — تُدفع لنهاية السطر (ms-auto). */
  actions?: ReactNode;
  /** الوصف تحت العنوان بدل أن يكون بجانبه على نفس السطر (الافتراضي بجانبه). */
  stacked?: boolean;
  className?: string;
}

/**
 * عنوان الصفحة الموحّد (Design System — المرحلة 2).
 * عنوان 22px / 600 + وصف 12px، والتخطيط مطابق لشاشة «مواعيد الشيفتات» المرجعية.
 * ألوان النص هي نفسها المستخدمة حالياً في الصفحات (text-slate-800 / text-slate-500).
 */
export default function PageHeader({
  title,
  subtitle,
  icon,
  actions,
  stacked = false,
  className = "",
}: PageHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center gap-(--ui-space-3) ${className}`}>
      <div className={`flex min-w-0 gap-(--ui-space-3) ${stacked ? "items-center" : "items-baseline"}`}>
        {icon && <span className="flex shrink-0 items-center">{icon}</span>}
        <div className={stacked ? "min-w-0" : "flex min-w-0 items-baseline gap-(--ui-space-3)"}>
          <h1 className="text-(length:--ui-font-size-page-title) font-(weight:--ui-font-weight-semibold) text-slate-800 whitespace-nowrap">
            {title}
          </h1>
          {subtitle && (
            <p className="truncate text-(length:--ui-font-size-helper) text-slate-500">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="ms-auto flex items-center gap-(--ui-component-gap)">{actions}</div>}
    </div>
  );
}

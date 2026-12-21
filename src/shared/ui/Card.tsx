import type { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  padding?: "none" | "sm" | "md" | "lg";
  children: ReactNode;
}

const PADDING: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "p-0",
  sm: "p-(--ui-card-padding-compact)",
  md: "p-(--ui-card-padding)",
  lg: "p-(--ui-space-6)",
};

export default function Card({
  title,
  subtitle,
  icon,
  actions,
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  const hasHeader = title || subtitle || icon || actions;

  return (
    <div
      className={`rounded-(--ui-radius-lg) border border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900 ${className}`}
      {...rest}
    >
      {hasHeader && (
        <div className="flex min-h-(--ui-card-header-height) items-center gap-(--ui-space-3) border-b border-slate-100 px-(--ui-card-padding) py-(--ui-space-3) dark:border-slate-800">
          {icon && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-(--ui-radius-md) bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-400">
              {icon}
            </span>
          )}
          {(title || subtitle) && (
            <div className="min-w-0 flex-1">
              {title && (
                <h3 className="truncate text-(length:--ui-font-size-subsection-title) font-(weight:--ui-font-weight-semibold) text-slate-800 dark:text-slate-100">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="mt-(--ui-space-1) truncate text-(length:--ui-font-size-helper) text-slate-400 dark:text-slate-500">
                  {subtitle}
                </p>
              )}
            </div>
          )}
          {actions && <div className="flex shrink-0 items-center gap-(--ui-component-gap)">{actions}</div>}
        </div>
      )}
      <div className={hasHeader ? PADDING[padding] : PADDING[padding]}>{children}</div>
    </div>
  );
}
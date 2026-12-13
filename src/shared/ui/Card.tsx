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
  sm: "p-3",
  md: "p-5",
  lg: "p-6",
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
      className={`rounded-2xl border border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900 ${className}`}
      {...rest}
    >
      {hasHeader && (
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          {icon && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-400">
              {icon}
            </span>
          )}
          {(title || subtitle) && (
            <div className="min-w-0 flex-1">
              {title && (
                <h3 className="truncate font-semibold text-slate-800 dark:text-slate-100">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="mt-0.5 truncate text-xs text-slate-400 dark:text-slate-500">
                  {subtitle}
                </p>
              )}
            </div>
          )}
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={hasHeader ? PADDING[padding] : PADDING[padding]}>{children}</div>
    </div>
  );
}
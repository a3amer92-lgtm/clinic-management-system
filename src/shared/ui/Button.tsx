import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "ghost" | "outline" | "danger" | "success";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconPosition?: "start" | "end";
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-primary-700 hover:bg-primary-800 text-white border border-transparent " +
    "dark:bg-primary-600 dark:hover:bg-primary-700",
  ghost:
    "bg-transparent hover:bg-slate-100 text-slate-700 border border-transparent " +
    "dark:text-slate-200 dark:hover:bg-slate-800",
  outline:
    "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 " +
    "dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700",
  danger:
    "bg-rose-600 hover:bg-rose-700 text-white border border-transparent " +
    "dark:bg-rose-600 dark:hover:bg-rose-700",
  success:
    "bg-emerald-600 hover:bg-emerald-700 text-white border border-transparent " +
    "dark:bg-emerald-600 dark:hover:bg-emerald-700",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "h-(--ui-button-height-sm) px-(--ui-control-padding-x) text-(length:--ui-font-size-control) gap-(--ui-space-2) rounded-(--ui-radius-md)",
  md: "h-(--ui-button-height) px-(--ui-space-4) text-(length:--ui-font-size-control) gap-(--ui-space-2) rounded-(--ui-radius-md)",
  lg: "h-(--ui-button-height-lg) px-(--ui-space-6) text-(length:--ui-font-size-control) gap-(--ui-space-2) rounded-(--ui-radius-md)",
};

export default function Button({
  variant = "primary",
  size = "md",
  icon,
  iconPosition = "start",
  fullWidth = false,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const baseClasses =
    "inline-flex items-center justify-center font-(weight:--ui-font-weight-medium) leading-5 transition-colors " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 " +
    "dark:focus-visible:ring-offset-slate-900 " +
    "disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none";

  const classes = [
    baseClasses,
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button className={classes} disabled={disabled} {...rest}>
      {icon && iconPosition === "start" && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
      {icon && iconPosition === "end" && <span className="shrink-0">{icon}</span>}
    </button>
  );
}
import type { ReactNode } from "react";

type Tone = "teal" | "sky" | "amber" | "rose" | "emerald" | "slate" | "violet";

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  size?: "sm" | "md";
  dot?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<Tone, string> = {
  teal:
    "bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-400",
  sky:
    "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400",
  amber:
    "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  rose:
    "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
  emerald:
    "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  slate:
    "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  violet:
    "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400",
};

const SIZE_CLASSES = {
  sm: "px-(--ui-space-2) py-0.5 text-(length:--ui-font-size-caption) gap-(--ui-space-1)",
  md: "px-(--ui-space-2) py-(--ui-space-1) text-(length:--ui-font-size-helper) gap-(--ui-space-1)",
};

export default function Badge({
  tone = "slate",
  size = "md",
  dot = false,
  className = "",
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-(--ui-radius-full) font-(weight:--ui-font-weight-medium) whitespace-nowrap ${TONE_CLASSES[tone]} ${SIZE_CLASSES[size]} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
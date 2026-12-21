import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  fullWidth?: boolean;
  required?: boolean;
}

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, icon, fullWidth = true, required, className = "", ...rest },
  ref
) {
  const baseInput =
    "h-(--ui-input-height) w-full rounded-(--ui-radius-md) border bg-white px-(--ui-control-padding-x) text-(length:--ui-font-size-control) text-slate-800 " +
    "placeholder:text-slate-400 transition-colors " +
    "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
    "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed " +
    "dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 " +
    "dark:border-slate-700 dark:focus:ring-primary-900/50 dark:focus:border-primary-500 " +
    "dark:disabled:bg-slate-900 dark:disabled:text-slate-500";

  const stateClasses = error
    ? "border-rose-400 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:focus:ring-rose-900/40"
    : "border-slate-200 dark:border-slate-700";

  const paddingWithIcon = icon ? "pr-10" : "";

  return (
    <div className={fullWidth ? "w-full" : ""}>
      {label && (
        <label className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">
          {label}
          {required && <span className="text-rose-500 mr-0.5">*</span>}
        </label>
      )}
      <div className="relative">
        <input
          ref={ref}
          className={`${baseInput} ${stateClasses} ${paddingWithIcon} ${className}`}
          {...rest}
        />
        {icon && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none">
            {icon}
          </span>
        )}
      </div>
      {error && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{error}</p>}
      {!error && hint && (
        <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-400 dark:text-slate-500">{hint}</p>
      )}
    </div>
  );
});

export default Input;
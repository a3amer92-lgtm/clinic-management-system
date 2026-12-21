import { forwardRef, type TextareaHTMLAttributes } from "react";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
  fullWidth?: boolean;
  required?: boolean;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, error, hint, fullWidth = true, required, className = "", rows = 3, ...rest },
  ref
) {
  const baseTextarea =
    "w-full min-h-(--ui-textarea-min-height) rounded-(--ui-radius-md) border bg-white px-(--ui-control-padding-x) py-(--ui-space-2) text-(length:--ui-font-size-control) leading-5 text-slate-800 " +
    "placeholder:text-slate-400 transition-colors resize-vertical " +
    "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
    "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed " +
    "dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 " +
    "dark:border-slate-700 dark:focus:ring-primary-900/50 dark:focus:border-primary-500 " +
    "dark:disabled:bg-slate-900 dark:disabled:text-slate-500";

  const stateClasses = error
    ? "border-rose-400 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:focus:ring-rose-900/40"
    : "border-slate-200 dark:border-slate-700";

  return (
    <div className={fullWidth ? "w-full" : ""}>
      {label && (
        <label className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">
          {label}
          {required && <span className="text-rose-500 mr-0.5">*</span>}
        </label>
      )}
      <textarea
        ref={ref}
        rows={rows}
        className={`${baseTextarea} ${stateClasses} ${className}`}
        {...rest}
      />
      {error && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{error}</p>}
      {!error && hint && (
        <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-400 dark:text-slate-500">{hint}</p>
      )}
    </div>
  );
});

export default Textarea;
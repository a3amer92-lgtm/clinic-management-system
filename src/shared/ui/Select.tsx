import { forwardRef, type SelectHTMLAttributes } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
  placeholder?: string;
  fullWidth?: boolean;
  required?: boolean;
}

const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    error,
    hint,
    options,
    placeholder,
    fullWidth = true,
    required,
    className = "",
    value,
    ...rest
  },
  ref
) {
  const baseSelect =
    "h-(--ui-select-height) w-full rounded-(--ui-radius-md) border bg-white px-(--ui-control-padding-x) text-(length:--ui-font-size-control) text-slate-800 cursor-pointer " +
    "transition-colors appearance-none " +
    "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%228%22 viewBox=%220 0 12 8%22><path d=%22M1 1.5l5 5 5-5%22 fill=%22none%22 stroke=%22%2364748b%22 stroke-width=%221.8%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22/></svg>')] " +
    "bg-no-repeat bg-[length:12px_8px] bg-[position:left_0.75rem_center] pl-9 " +
    "focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 " +
    "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed " +
    "dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 " +
    "dark:focus:ring-primary-900/50 dark:focus:border-primary-500 " +
    "dark:disabled:bg-slate-900 dark:disabled:text-slate-500";

  const stateClasses = error
    ? "border-rose-400 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:focus:ring-rose-900/40"
    : "border-slate-200 dark:border-slate-700";

  const isPlaceholder = placeholder && (!value || value === "");

  return (
    <div className={fullWidth ? "w-full" : ""}>
      {label && (
        <label className="mb-(--ui-space-1) block text-(length:--ui-font-size-helper) font-(weight:--ui-font-weight-medium) text-slate-700 dark:text-slate-300">
          {label}
          {required && <span className="text-rose-500 mr-0.5">*</span>}
        </label>
      )}
      <select
        ref={ref}
        value={value}
        className={`${baseSelect} ${stateClasses} ${
          isPlaceholder ? "text-slate-400 dark:text-slate-500" : ""
        } ${className}`}
        {...rest}
      >
        {placeholder && (
          <option value="" disabled hidden>
            {placeholder}
          </option>
        )}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-rose-500">{error}</p>}
      {!error && hint && (
        <p className="mt-(--ui-space-1) text-(length:--ui-font-size-helper) text-slate-400 dark:text-slate-500">{hint}</p>
      )}
    </div>
  );
});

export default Select;
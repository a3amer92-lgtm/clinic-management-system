import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

type Size = "sm" | "md" | "lg" | "xl" | "full";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  footer?: ReactNode;
  size?: Size;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  children: ReactNode;
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-2xl",
  full: "max-w-5xl",
};

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  footer,
  size = "md",
  closeOnBackdrop = true,
  closeOnEscape = true,
  children,
}: ModalProps) {
  // إغلاق بـ Escape
  useEffect(() => {
    if (!open || !closeOnEscape) return;

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, closeOnEscape, onClose]);

  // منع scroll الصفحة لما المودال مفتوح
  useEffect(() => {
    if (open) {
      const original = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = original;
      };
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={closeOnBackdrop ? onClose : undefined}
      />

      {/* Modal content */}
      <div
        className={`relative w-full ${SIZE_CLASSES[size]} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-(--ui-radius-xl) shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col`}
      >
        {/* Header */}
        {(title || icon) && (
          <div className="flex items-center gap-(--ui-space-3) border-b border-slate-100 dark:border-slate-800 px-(--ui-card-padding) py-(--ui-space-3) shrink-0">
            {icon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-(--ui-radius-md) bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-400">
                {icon}
              </span>
            )}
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
            <button
              onClick={onClose}
              className="w-8 h-8 shrink-0 rounded-(--ui-radius-md) flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300 transition-colors"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-(--ui-card-padding)">{children}</div>

        {/* Footer */}
        {footer && (
          <div className="border-t border-slate-100 dark:border-slate-800 px-(--ui-card-padding) py-(--ui-space-3) flex items-center justify-end gap-(--ui-component-gap) shrink-0 bg-slate-50 dark:bg-slate-900">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { hasEmployeeId } from "../services/employeeDirectory";

/** مسار كارت الموظف بمعرّفه (Employee ID). شاشة الكارت تفتح الكارت الموجود، أو نموذج الإنشاء لموظف بلا كارت. */
export const employeeCardPath = (employeeId: string): string => `/settings/hr/employee-card?employee=${encodeURIComponent(employeeId)}`;

const CLICK_WAIT_MS = 250;
const TIP_OK = "اضغط مرتين لفتح كارت الموظف";
const TIP_UNKNOWN = "تعذّر تحديد سجل الموظف، لا يمكن فتح كارته";

interface Props {
  /** معرّف الموظف في سجل الموظفين. الربط به وليس بالاسم. */
  employeeId: string | null | undefined;
  children: ReactNode;
  /**
   * ما كان يفعله النقر الواحد على الاسم داخل الصف (مثل تعديل السطر أو فتح تفاصيله).
   * إن وُجد: يُنفَّذ بعد مهلة قصيرة تنتظر نقرة ثانية، ونقرتان متتاليتان تفتحان الكارت وتلغيانه.
   * وإن غاب: النقر يمر للصف كما هو دون تدخل.
   */
  onSingleClick?: () => void;
  className?: string;
}

/**
 * اسم موظف قابل للفتح: ضغطة مزدوجة على الاسم نفسه (وليس الصف) تفتح كارت الموظف بنفس آلية شاشة الخصومات والإضافات.
 * - موظف له سجل: ينتقل لشاشة الكارت عبر نظام النوافذ (الشاشة الحالية تبقى بفلاترها وحالتها).
 * - اسم بلا سجل موظف يمكن تحديده (محذوف مثلاً): لا يُنشأ شيء، ويظهر تنبيه.
 */
export default function EmployeeNameLink({ employeeId, children, onSingleClick, className = "" }: Props) {
  const navigate = useNavigate();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const linked = !!employeeId && hasEmployeeId(employeeId);

  function onClick(e: MouseEvent) {
    if (!onSingleClick && e.detail < 2) return; // يمر للصف
    e.stopPropagation();
    window.clearTimeout(timer.current);
    if (e.detail >= 2) {
      if (linked) navigate(employeeCardPath(employeeId!));
      else window.alert("تعذّر فتح الكارت: لا يوجد سجل موظف مرتبط بهذا الاسم (ربما حُذف). لم يُنشأ أي سجل أو كارت.");
      return;
    }
    timer.current = window.setTimeout(onSingleClick!, CLICK_WAIT_MS);
  }

  return (
    <span onClick={onClick} onDoubleClick={(e) => e.stopPropagation()} title={linked ? TIP_OK : TIP_UNKNOWN}
      className={`select-none ${linked
        ? "cursor-pointer underline decoration-transparent decoration-dotted underline-offset-4 transition-colors hover:text-primary-700 hover:decoration-current dark:hover:text-primary-400"
        : ""} ${className}`}>
      {children}
    </span>
  );
}

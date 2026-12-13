import {
  createContext, useContext, useEffect, useState,
  type ReactNode,
} from "react";

/**
 * يربط زر «حجوزات اليوم» في الـ Toolbar بشاشة استقبال العيادات.
 * الشاشة هي صاحبة الحالة (useState) وتسجّلها هنا طالما هي مفتوحة،
 * وتُزال تلقائيًا عند مغادرتها، فلا يظهر الزر في أي شاشة أخرى.
 */
export interface TodayBookingsControl {
  visible: boolean;
  toggle: () => void;
  /** عدد حجوزات اليوم (يظهر كرقم صغير على الزر). */
  count?: number;
  /** ربط أزرار الـ Toolbar العامة بإجراءات شاشة الاستقبال (إضافة/حفظ/بحث). */
  actions?: { add?: () => void; save?: () => void; search?: () => void };
  /** تعطيل «حفظ» (مثلًا أثناء عرض حجز موجود). */
  saveDisabled?: boolean;
}

interface TodayBookingsContextType {
  control: TodayBookingsControl | null;
  register: (control: TodayBookingsControl | null) => void;
}

const TodayBookingsContext = createContext<TodayBookingsContextType | undefined>(undefined);

export function TodayBookingsProvider({ children }: { children: ReactNode }) {
  const [control, register] = useState<TodayBookingsControl | null>(null);

  return (
    <TodayBookingsContext.Provider value={{ control, register }}>
      {children}
    </TodayBookingsContext.Provider>
  );
}

/** للـ Toolbar: يرجع null لو لا توجد شاشة مسجِّلة (أي أي شاشة غير الاستقبال). */
export function useTodayBookingsControl(): TodayBookingsControl | null {
  return useContext(TodayBookingsContext)?.control ?? null;
}

/** لشاشة الاستقبال: تسجّل حالة القائمة ودالة التبديل، وتلغي التسجيل عند الإغلاق. */
export function useRegisterTodayBookings(
  visible: boolean,
  toggle: () => void,
  count?: number,
  actions?: TodayBookingsControl["actions"],
  saveDisabled?: boolean,
) {
  const ctx = useContext(TodayBookingsContext);
  const register = ctx?.register;

  useEffect(() => {
    if (!register) return;
    register({ visible, toggle, count, actions, saveDisabled });
    return () => register(null);
  }, [register, visible, toggle, count, actions, saveDisabled]);
}

import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { getAccess, type AccessResult } from "../modules/settings/services/userAccountsStore";

/**
 * صلاحيات الجلسة الحالية، تُعاد من المخزن عند كل تنقل (فسحب مجموعة/تعطيل حساب ينعكس فوراً).
 * null = حساب النظام (admin / hr) غير المقيّد.
 */
export function useAccess(): AccessResult | null {
  const { user } = useAuth();
  const { pathname } = useLocation();
  // pathname ضمن الاعتماديات لإعادة التحقق عند كل تنقل.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (user?.employeeId ? getAccess(user.employeeId) : null), [user?.employeeId, pathname]);
}

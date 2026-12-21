import { useMemo } from "react";
import { useAccess } from "../../auth/useAccess";
import { MODULES } from "../data/navigation";
import { filterModules } from "../utils/screenPaths";

/** الموديولات والشاشات المسموحة للمستخدم الحالي (كل شيء لـ admin / hr). */
export function useAllowedModules() {
  const access = useAccess();
  return useMemo(() => (!access ? MODULES : access.ok ? filterModules(MODULES, access.screens) : []), [access]);
}

import { useEffect, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { useAccess } from "./useAccess";
import { screenAllowed } from "../modules/settings/services/userAccountsStore";

/** جلسة سُحب وصولها (حساب معطّل/محذوف أو فرع غير صالح): تنتهي ويعود المستخدم لشاشة الدخول. */
function Revoked() {
  const { logout } = useAuth();
  useEffect(() => { logout(); }, [logout]);
  return <Navigate to="/login" replace />;
}

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const access = useAccess();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (access) {
    if (!access.ok) return <Revoked />;
    // حساب مقيّد بمجموعات الصلاحيات: أي مسار خارج اتحاد شاشات مجموعاته يرجع لمساحة العمل.
    if (!screenAllowed(location.pathname, access.screens)) return <Navigate to="/workspace" replace />;
  }

  return <>{children}</>;
}

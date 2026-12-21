import { createContext, useContext, useState, type ReactNode } from "react";

export interface AuthUser {
  username: string;
  name: string;
  role: string;
  /** الموظف المرتبط بالحساب (نقطة الربط المستقبلية؛ غير مستخدم حالياً). */
  employeeId?: string;
}

/** Demo-only credentials. Replace with a real auth service later. */
const DEMO_USER = { username: "admin", password: "admin123", name: "مدير النظام", role: "مدير عام" };
/** حساب تجريبي لموظف الموارد البشرية (لاختبار دورة طلبات السلف: الاعتماد حصري لدور HR). */
const DEMO_HR_USER = { username: "hr", password: "hr123", name: "موظف الموارد البشرية", role: "موارد بشرية" };

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (username: string, password: string) => boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_KEY = "cms.session";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  });

  function login(username: string, password: string) {
    const account = [DEMO_USER, DEMO_HR_USER].find((u) => u.username === username && u.password === password);
    if (account) {
      const sessionUser: AuthUser = { username: account.username, name: account.name, role: account.role };
      setUser(sessionUser);
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
      return true;
    }
    return false;
  }

  function logout() {
    setUser(null);
    sessionStorage.removeItem(SESSION_KEY);
  }

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

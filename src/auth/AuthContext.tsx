import { createContext, useContext, useState, type ReactNode } from "react";
import { loginWithAccount } from "../modules/settings/services/userAccountsStore";

export interface AuthUser {
  username: string;
  name: string;
  role: string;
  /**
   * الموظف المرتبط بالحساب. وجوده = حساب مقيّد بمجموعات الصلاحيات (تُحسب صلاحياته من المخزن عند كل تنقل).
   * غيابه = حساب النظام التجريبي (admin / hr) بكل الصلاحيات.
   */
  employeeId?: string;
  maxDiscount?: number;
  branchIds?: string[];
  mainBranchId?: string;
}

/** Demo-only credentials. Replace with a real auth service later. */
const DEMO_USER = { username: "admin", password: "admin123", name: "مدير النظام", role: "مدير عام" };
/** حساب تجريبي لموظف الموارد البشرية (لاختبار دورة طلبات السلف: الاعتماد حصري لدور HR). */
const DEMO_HR_USER = { username: "hr", password: "hr123", name: "موظف الموارد البشرية", role: "موارد بشرية" };

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** يعيد null عند النجاح، وإلا رسالة الخطأ. */
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_KEY = "cms.session";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  });

  function start(sessionUser: AuthUser) {
    setUser(sessionUser);
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
  }

  async function login(username: string, password: string): Promise<string | null> {
    const account = [DEMO_USER, DEMO_HR_USER].find((u) => u.username === username && u.password === password);
    if (account) {
      start({ username: account.username, name: account.name, role: account.role });
      return null;
    }
    const r = await loginWithAccount(username, password);
    if (!r.ok) return r.error;
    start(r.session);
    return null;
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

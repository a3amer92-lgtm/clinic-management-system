import { createContext, useContext, useState, type ReactNode } from "react";

export interface AuthUser {
  username: string;
  name: string;
  role: string;
}

/** Demo-only credentials. Replace with a real auth service later. */
const DEMO_USER = { username: "admin", password: "admin123", name: "مدير النظام", role: "مدير عام" };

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
    if (username === DEMO_USER.username && password === DEMO_USER.password) {
      const sessionUser: AuthUser = { username: DEMO_USER.username, name: DEMO_USER.name, role: DEMO_USER.role };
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

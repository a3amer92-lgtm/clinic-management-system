import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Stethoscope, Eye, EyeOff, Building2 } from "lucide-react";
import { useAuth } from "./AuthContext";
import { Button, Input } from "../shared/ui";

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated) {
    const redirectTo = "/workspace";
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const failure = await login(username, password);
    if (failure === null) {
      setError("");
      navigate("/workspace", { replace: true });
    } else {
      setError(failure);
    }
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 transition-colors">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 transition-colors">
        {/* Brand panel */}
        <div className="hidden md:flex flex-col justify-between bg-primary-700 dark:bg-primary-800 p-10 text-white relative overflow-hidden">
          <div className="absolute -left-10 -bottom-16 w-56 h-56 rounded-full bg-primary-600/40" />
          <div className="absolute -right-6 -top-10 w-40 h-40 rounded-full bg-primary-600/30" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
              <Stethoscope className="w-6 h-6 text-white" strokeWidth={1.75} />
            </div>
            <span className="font-bold text-lg">Clinic Management System</span>
          </div>
          <div className="relative z-10">
            <h2 className="text-2xl font-bold leading-snug mb-3">
              إدارة متكاملة لعيادتك أو مستشفاك
            </h2>
            <p className="text-primary-50/80 text-sm leading-relaxed max-w-xs">
              الاستقبال، المعمل، العمليات، المخازن والموارد البشرية — كل ما تحتاجه في مكان واحد.
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-2 text-xs text-primary-50/70">
            <Building2 className="w-4 h-4" />
            نسخة تجريبية — بيانات العرض فقط
          </div>
        </div>

        {/* Form panel */}
        <div className="p-8 sm:p-10 flex flex-col justify-center">
          <div className="md:hidden flex items-center gap-2 mb-6">
            <div className="w-9 h-9 rounded-xl bg-primary-700 flex items-center justify-center">
              <Stethoscope className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-slate-800 dark:text-slate-100">
              Clinic Management System
            </span>
          </div>

          <h1 className="text-page-title text-slate-800 dark:text-slate-100 mb-1">
            تسجيل الدخول
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            مرحبًا بعودتك، من فضلك أدخل بياناتك
          </p>

          {error && (
            <div className="mb-4 text-sm bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900 rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input
              label="اسم المستخدم"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
            />

            <div className="relative">
              <Input
                label="كلمة المرور"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-3 top-[38px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-primary-700 focus:ring-primary-300 dark:bg-slate-800"
                />
                تذكرني
              </label>
              <button
                type="button"
                className="text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-300 font-medium transition-colors"
              >
                نسيت كلمة المرور؟
              </button>
            </div>

            <Button type="submit" variant="primary" size="md" fullWidth className="mt-2">
              تسجيل الدخول
            </Button>
          </form>

          <p className="text-xs text-slate-400 dark:text-slate-500 mt-6 text-center">
            بيانات دخول تجريبية — admin / admin123
          </p>
        </div>
      </div>
    </div>
  );
}
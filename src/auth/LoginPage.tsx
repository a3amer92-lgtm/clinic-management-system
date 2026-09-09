import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Stethoscope, Eye, EyeOff, Building2 } from "lucide-react";
import { useAuth } from "./AuthContext";

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");

  if (isAuthenticated) {
    const redirectTo = (location.state as { from?: string })?.from ?? "/dashboard";
    return <Navigate to={redirectTo} replace />;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (login(username, password)) {
      setError("");
      navigate("/dashboard", { replace: true });
    } else {
      setError("اسم المستخدم أو كلمة المرور غير صحيحة");
    }
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white rounded-3xl overflow-hidden border border-slate-200 grid grid-cols-1 md:grid-cols-2">
        {/* Brand panel */}
        <div className="hidden md:flex flex-col justify-between bg-teal-700 p-10 text-white relative overflow-hidden">
          <div className="absolute -left-10 -bottom-16 w-56 h-56 rounded-full bg-teal-600/40" />
          <div className="absolute -right-6 -top-10 w-40 h-40 rounded-full bg-teal-600/30" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
              <Stethoscope className="w-6 h-6 text-white" strokeWidth={1.75} />
            </div>
            <span className="font-bold text-lg">Clinic Management System</span>
          </div>
          <div className="relative z-10">
            <h2 className="text-2xl font-bold leading-snug mb-3">إدارة متكاملة لعيادتك أو مستشفاك</h2>
            <p className="text-teal-50/80 text-sm leading-relaxed max-w-xs">
              الاستقبال، المعمل، العمليات، المخازن والموارد البشرية — كل ما تحتاجه في مكان واحد.
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-2 text-xs text-teal-50/70">
            <Building2 className="w-4 h-4" />
            نسخة تجريبية — بيانات العرض فقط
          </div>
        </div>

        {/* Form panel */}
        <div className="p-8 sm:p-10 flex flex-col justify-center">
          <div className="md:hidden flex items-center gap-2 mb-6">
            <div className="w-9 h-9 rounded-xl bg-teal-700 flex items-center justify-center">
              <Stethoscope className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-slate-800">Clinic Management System</span>
          </div>

          <h1 className="text-xl font-bold text-slate-800 mb-1">تسجيل الدخول</h1>
          <p className="text-sm text-slate-500 mb-6">مرحبًا بعودتك، من فضلك أدخل بياناتك</p>

          {error && (
            <div className="mb-4 text-sm bg-rose-50 text-rose-600 border border-rose-100 rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label className="block text-sm text-slate-600 mb-1.5">اسم المستخدم</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-400"
              />
            </div>

            <div>
              <label className="block text-sm text-slate-600 mb-1.5">كلمة المرور</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 pl-11 text-sm focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-500 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-300"
                />
                تذكرني
              </label>
              <button type="button" className="text-teal-700 hover:text-teal-800 font-medium">
                نسيت كلمة المرور؟
              </button>
            </div>

            <button
              type="submit"
              className="mt-2 w-full bg-teal-700 hover:bg-teal-800 text-white font-medium rounded-xl py-2.5 text-sm transition-colors"
            >
              تسجيل الدخول
            </button>
          </form>

          <p className="text-xs text-slate-400 mt-6 text-center">
            بيانات دخول تجريبية — admin / admin123
          </p>
        </div>
      </div>
    </div>
  );
}

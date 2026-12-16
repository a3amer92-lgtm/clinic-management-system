import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { addEmployee, listClassifications } from "../services/employeeDirectory";
import { listShifts } from "../services/shiftsStore";
import type { HrShiftAssignment } from "../types";
import EmployeeShiftsField from "../components/EmployeeShiftsField";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";

export default function AddEmployeePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // عند الوصول من شاشة حضور الموظفين (دبل كليك) يأتي الكود جاهزاً ونعود إليها بعد الحفظ.
  const fromAttendance = params.get("from") === "employee-attendance";

  const [name, setName] = useState("");
  const [zkCode, setZkCode] = useState(params.get("zk") ?? "");
  const [shiftAssignments, setShiftAssignments] = useState<HrShiftAssignment[]>([]);
  const [classification, setClassification] = useState("");
  const [isDoctor, setIsDoctor] = useState(false);
  const classifications = listClassifications();
  const allShifts = listShifts();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // نظام النوافذ: تنبيه قبل إغلاق الشاشة لو بها بيانات موظف لم تُحفظ (الكود القادم من الرابط لا يُحسب تغييرًا).
  const [initialZk] = useState(zkCode);
  useWindowDirty(name.trim() !== "" || zkCode !== initialZk || shiftAssignments.length > 0 || classification !== "" || isDoctor);

  function handleSave() {
    const r = addEmployee({ name, zkCode, shiftAssignments, classification, isDoctor });
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    if (fromAttendance) { navigate("/hr/employee-attendance"); return; }
    setMsg({ ok: true, text: `تم تسجيل الموظف «${r.employee.name}».` });
    setName(""); setZkCode(""); setShiftAssignments([]); setClassification(""); setIsDoctor(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">إضافة موظف</h1>
        <p className="text-sm text-slate-500 mt-0.5">تسجيل موظف وربطه بكوده في جهاز البصمة</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 w-full">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
          <div className="col-span-full">
            <label className={labelClass}>اسم الموظف</label>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="col-span-full">
            <label className={labelClass}>كود الموظف في جهاز البصمة (ZK)</label>
            <input className={inputClass} dir="ltr" value={zkCode} onChange={(e) => setZkCode(e.target.value)} />
          </div>
          <div className="col-span-full">
            <label className={labelClass}>نظام الحضور (الشيفت)</label>
            <EmployeeShiftsField value={shiftAssignments} shifts={allShifts} onChange={setShiftAssignments} />
          </div>
          <div className="col-span-full">
            <label className={labelClass}>التصنيف</label>
            <input className={inputClass} list="employee-classifications" value={classification}
              onChange={(e) => setClassification(e.target.value)} placeholder="مثال: موظف اتصالات" />
            <datalist id="employee-classifications">
              {classifications.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>
          <label className="col-span-full flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-primary-700" checked={isDoctor}
              onChange={(e) => setIsDoctor(e.target.checked)} />
            طبيب
          </label>
        </div>

        <div className="flex items-center gap-2 mt-6">
          <button onClick={handleSave}
            className="bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            حفظ الموظف
          </button>
          {fromAttendance && (
            <button onClick={() => navigate("/hr/employee-attendance")}
              className="bg-white border border-slate-300 text-slate-700 text-sm px-4 py-2.5 rounded-xl">
              رجوع لحركات البصمة
            </button>
          )}
        </div>

        {msg && (
          <p role="status" className={`mt-4 flex items-center gap-2 text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { useReceptionData } from "../../reception/context/ReceptionDataContext";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";

/**
 * Reads/writes the same shared doctors list Reception uses for booking and
 * clinic/surgery reception (via ReceptionDataProvider mounted in AppLayout) —
 * a doctor added here is immediately available across the app.
 */
export default function DoctorsSettingsPage() {
  const { doctors, addDoctor } = useReceptionData();
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState("");

  function handleAdd() {
    if (!name.trim() || !specialty.trim()) return;
    addDoctor(name.trim(), specialty.trim());
    setName(""); setSpecialty("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">الأطباء والتخصصات</h1>
        <p className="text-sm text-slate-500 mt-0.5">القائمة الأساسية للأطباء المستخدمة في الاستقبال وحجز المواعيد</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-3">إضافة طبيب</h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <input className={inputClass} placeholder="اسم الطبيب" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={inputClass} placeholder="التخصص" value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
          <button onClick={handleAdd} className="flex items-center justify-center gap-1.5 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shrink-0">
            <UserPlus className="w-4 h-4" /> إضافة
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <h2 className="font-semibold text-slate-800 mb-3">قائمة الأطباء ({doctors.length})</h2>
        <div className="flex flex-col divide-y divide-slate-50">
          {doctors.map((d) => (
            <div key={d.id} className="flex items-center justify-between py-3">
              <span className="text-sm font-medium text-slate-800">{d.name}</span>
              <span className="text-xs text-slate-500 bg-slate-50 rounded-full px-3 py-1">{d.specialty}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

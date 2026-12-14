import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

const DAYS = [
  { id: "sat", label: "السبت" }, { id: "sun", label: "الأحد" }, { id: "mon", label: "الاثنين" },
  { id: "tue", label: "الثلاثاء" }, { id: "wed", label: "الأربعاء" }, { id: "thu", label: "الخميس" },
  { id: "fri", label: "الجمعة" },
];

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";

export default function WorkingHoursSettingsPage() {
  const [workingDays, setWorkingDays] = useState<Set<string>>(new Set(["sat", "sun", "mon", "tue", "wed", "thu"]));
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("21:00");
  const [saved, setSaved] = useState(false);

  function toggleDay(id: string) {
    setWorkingDays((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function handleSave() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">أوقات العمل</h1>
        <p className="text-sm text-slate-500 mt-0.5">أيام وساعات العمل المعتمدة لحجز المواعيد</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 w-full">
        <label className={labelClass}>أيام العمل</label>
        <div className="flex flex-wrap gap-2 mb-4">
          {DAYS.map((d) => (
            <button
              key={d.id}
              onClick={() => toggleDay(d.id)}
              className={`text-xs font-medium px-3 py-2 rounded-xl border transition-colors
                ${workingDays.has(d.id) ? "bg-primary-700 border-primary-700 text-white" : "bg-white border-slate-200 text-slate-600"}`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
          <div>
            <label className={labelClass}>بداية العمل</label>
            <input type="time" className={inputClass} dir="ltr" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>نهاية العمل</label>
            <input type="time" className={inputClass} dir="ltr" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
        </div>

        <button
          onClick={handleSave}
          className="flex items-center gap-2 bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors mt-6"
        >
          {saved ? <CheckCircle2 className="w-4 h-4" /> : null}
          {saved ? "تم الحفظ" : "حفظ الإعدادات"}
        </button>
      </div>
    </div>
  );
}

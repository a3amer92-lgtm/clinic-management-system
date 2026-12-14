import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";

export default function AppointmentSettingsPage() {
  const [slotDuration, setSlotDuration] = useState(15);
  const [bufferTime, setBufferTime] = useState(5);
  const [bookingWindowDays, setBookingWindowDays] = useState(30);
  const [allowSameDay, setAllowSameDay] = useState(true);
  const [saved, setSaved] = useState(false);

  function handleSave() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">إعدادات المواعيد والحجز</h1>
        <p className="text-sm text-slate-500 mt-0.5">التحكم في مدة الموعد والفترات الزمنية وقواعد الحجز</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 w-full">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
          <div>
            <label className={labelClass}>مدة الموعد (دقيقة)</label>
            <input type="number" min={5} step={5} className={inputClass} dir="ltr" value={slotDuration} onChange={(e) => setSlotDuration(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelClass}>الفاصل الزمني بين المواعيد (دقيقة)</label>
            <input type="number" min={0} step={5} className={inputClass} dir="ltr" value={bufferTime} onChange={(e) => setBufferTime(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelClass}>مدة السماح بالحجز المسبق (أيام)</label>
            <input type="number" min={1} className={inputClass} dir="ltr" value={bookingWindowDays} onChange={(e) => setBookingWindowDays(Number(e.target.value))} />
          </div>
          <div className="flex items-center gap-2 pt-6">
            <input type="checkbox" id="allowSameDay" checked={allowSameDay} onChange={(e) => setAllowSameDay(e.target.checked)} className="w-4 h-4 accent-primary-700" />
            <label htmlFor="allowSameDay" className="text-sm text-slate-600">السماح بالحجز في نفس اليوم</label>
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

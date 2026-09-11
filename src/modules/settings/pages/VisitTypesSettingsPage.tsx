import { VISIT_TYPES } from "../../../shared/data/visitTypes";

export default function VisitTypesSettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold text-slate-800">أنواع الزيارات</h1>
        <p className="text-sm text-slate-500 mt-0.5">أنواع الزيارات المستخدمة في حجز المواعيد واستقبال العيادات</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col divide-y divide-slate-50">
          {VISIT_TYPES.map((t) => (
            <div key={t.id} className="flex items-center justify-between py-3">
              <span className="text-sm font-medium text-slate-800">{t.label}</span>
              <span className="text-xs text-slate-400 font-mono" dir="ltr">{t.id}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

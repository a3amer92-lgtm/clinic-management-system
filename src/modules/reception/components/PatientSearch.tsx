import { useState } from "react";
import { Search, X, CalendarPlus, Stethoscope, Syringe } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { genderLabel } from "../utils";
import type { Patient } from "../types";

interface PatientSearchProps {
  onBookAppointment: (patient: Patient) => void;
  onClinicReception: (patient: Patient) => void;
  onSurgeryReception: (patient: Patient) => void;
}

export default function PatientSearch({ onBookAppointment, onClinicReception, onSurgeryReception }: PatientSearchProps) {
  const { patients, searchPatients } = useReceptionData();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>(patients);

  function runSearch(value: string) {
    setQuery(value);
    setResults(searchPatients(value));
  }

  function clear() {
    setQuery("");
    setResults(patients);
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
      <h2 className="font-semibold text-slate-800 mb-3">البحث عن مريض</h2>
      <p className="text-xs text-slate-400 mb-3">ابحث بالاسم، رقم الملف، رقم الهاتف، أو الرقم القومي</p>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300"
            placeholder="اكتب اسم المريض أو رقم الملف أو الهاتف..."
            value={query}
            onChange={(e) => runSearch(e.target.value)}
          />
        </div>
        {query && (
          <button onClick={clear} className="flex items-center gap-1.5 text-slate-500 hover:text-slate-700 text-sm font-medium px-3 py-2.5 rounded-xl border border-slate-200 shrink-0">
            <X className="w-4 h-4" /> مسح
          </button>
        )}
      </div>

      <div className="mt-4">
        {results.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">لا توجد نتائج مطابقة</p>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-slate-400 border-b border-slate-100">
                    <th className="py-2 font-semibold">رقم الملف</th>
                    <th className="py-2 font-semibold">اسم المريض</th>
                    <th className="py-2 font-semibold">الهاتف</th>
                    <th className="py-2 font-semibold">الرقم القومي</th>
                    <th className="py-2 font-semibold">الجنس</th>
                    <th className="py-2 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((p) => (
                    <tr key={p.id} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 text-slate-500">{p.fileNumber}</td>
                      <td className="py-3 font-medium text-slate-800">{p.fullName}</td>
                      <td className="py-3 text-slate-500" dir="ltr">{p.phone}</td>
                      <td className="py-3 text-slate-500" dir="ltr">{p.nationalId || "—"}</td>
                      <td className="py-3 text-slate-500">{genderLabel(p.gender)}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-1">
                          <ActionIcon title="حجز موعد" icon={CalendarPlus} onClick={() => onBookAppointment(p)} />
                          <ActionIcon title="استقبال للعيادة" icon={Stethoscope} onClick={() => onClinicReception(p)} />
                          <ActionIcon title="استقبال للعملية" icon={Syringe} onClick={() => onSurgeryReception(p)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-3">
              {results.map((p) => (
                <div key={p.id} className="border border-slate-100 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-medium text-slate-800 text-sm">{p.fullName}</p>
                    <span className="text-xs text-slate-400">ملف {p.fileNumber}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-500 mb-3">
                    <span dir="ltr" className="text-right">{p.phone}</span>
                    <span>{genderLabel(p.gender)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <MobileActionBtn label="حجز موعد" onClick={() => onBookAppointment(p)} />
                    <MobileActionBtn label="استقبال للعيادة" onClick={() => onClinicReception(p)} />
                    <MobileActionBtn label="استقبال للعملية" onClick={() => onSurgeryReception(p)} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ActionIcon({ title, icon: Icon, onClick }: { title: string; icon: typeof CalendarPlus; onClick: () => void }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-primary-50 hover:text-primary-700 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

function MobileActionBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-50 text-slate-600 active:bg-primary-50 active:text-primary-700"
    >
      {label}
    </button>
  );
}

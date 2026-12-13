import { useState } from "react";
import { Search } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import PatientProfileContent from "../components/PatientProfileContent";

export default function PatientFilePage() {
  const { selectedPatientId, setSelectedPatientId, searchPatients, patients } = useReceptionData();
  const [query, setQuery] = useState("");

  const results = query.trim() ? searchPatients(query) : patients;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-page-title text-slate-800">ملف المريض</h1>
        <p className="text-sm text-slate-500 mt-0.5">عرض تفاصيل المريض ومواعيده وزياراته</p>
      </div>

      {!selectedPatientId ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-sm text-slate-500 mb-3">اختر مريضًا لعرض ملفه</p>
          <div className="relative mb-4">
            <Search className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300"
              placeholder="ابحث بالاسم أو رقم الملف..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <ul className="flex flex-col gap-1.5 max-h-80 overflow-y-auto">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => setSelectedPatientId(p.id)}
                  className="w-full text-right px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-between text-sm"
                >
                  <span className="font-medium text-slate-700">{p.fullName}</span>
                  <span className="text-xs text-slate-400">ملف {p.fileNumber}</span>
                </button>
              </li>
            ))}
            {results.length === 0 && <li className="text-sm text-slate-400 text-center py-6">لا توجد نتائج</li>}
          </ul>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
          <button onClick={() => setSelectedPatientId(null)} className="text-xs font-medium text-primary-700 hover:text-primary-800 mb-4">
            ← اختيار مريض آخر
          </button>
          <PatientProfileContent patientId={selectedPatientId} />
        </div>
      )}
    </div>
  );
}

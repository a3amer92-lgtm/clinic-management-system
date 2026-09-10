import { useState } from "react";
import { Search, X, FileText, CalendarPlus, Stethoscope, UserCheck } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { TODAY } from "../data/mockData";
import { calcAge, formatDate, genderLabel } from "../utils";
import type { Patient } from "../types";

interface PatientSearchProps {
  onViewFile: (patientId: string) => void;
  onBookAppointment: (patientId: string) => void;
  onRegisterVisit: (patientId: string) => void;
  title?: string;
}

export default function PatientSearch({ onViewFile, onBookAppointment, onRegisterVisit, title = "المرضى" }: PatientSearchProps) {
  const { patients, searchPatients, doctors, appointments, checkInAppointment } = useReceptionData();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>(patients);

  function runSearch(value: string) {
    setQuery(value);
    setResults(value.trim() ? searchPatients(value) : patients);
  }

  function clear() {
    setQuery("");
    setResults(patients);
  }

  function doctorName(id?: string) {
    return doctors.find((d) => d.id === id)?.name ?? "—";
  }

  function todaysAppointmentFor(patientId: string) {
    return appointments.find((a) =>
      a.patientId === patientId && a.date === TODAY && (a.status === "confirmed" || a.status === "waiting")
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
      <h2 className="font-semibold text-slate-800 mb-3">{title}</h2>
      <p className="text-xs text-slate-400 mb-3">ابحث بالاسم، رقم الملف، رقم الهاتف، أو الرقم القومي</p>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-300 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-100 focus:border-teal-300"
            placeholder="اكتب اسم المريض أو رقم الملف أو الهاتف..."
            value={query}
            onChange={(e) => runSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runSearch(query)}
          />
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => runSearch(query)} className="flex-1 sm:flex-none bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            بحث
          </button>
          {query && (
            <button onClick={clear} className="flex items-center gap-1.5 text-slate-500 hover:text-slate-700 text-sm font-medium px-3 py-2.5 rounded-xl border border-slate-200">
              <X className="w-4 h-4" /> مسح
            </button>
          )}
        </div>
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
                      <th className="py-2 font-medium">رقم الملف</th>
                      <th className="py-2 font-medium">اسم المريض</th>
                      <th className="py-2 font-medium">الهاتف</th>
                      <th className="py-2 font-medium">العمر</th>
                      <th className="py-2 font-medium">الجنس</th>
                      <th className="py-2 font-medium">آخر زيارة</th>
                      <th className="py-2 font-medium">الطبيب الأخير</th>
                      <th className="py-2 font-medium">الحالة</th>
                      <th className="py-2 font-medium">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((p) => {
                      const apt = todaysAppointmentFor(p.id);
                      return (
                        <tr key={p.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-3 text-slate-500">{p.fileNumber}</td>
                          <td className="py-3 font-medium text-slate-800">{p.fullName}</td>
                          <td className="py-3 text-slate-500" dir="ltr">{p.phone}</td>
                          <td className="py-3 text-slate-500">{calcAge(p.birthDate)}</td>
                          <td className="py-3 text-slate-500">{genderLabel(p.gender)}</td>
                          <td className="py-3 text-slate-500">{formatDate(p.lastVisit)}</td>
                          <td className="py-3 text-slate-500">{doctorName(p.lastDoctorId)}</td>
                          <td className="py-3">
                            {apt ? (
                              <span className="text-xs text-sky-700 bg-sky-50 rounded-full px-2 py-1">لديه موعد اليوم</span>
                            ) : (
                              <span className="text-xs text-slate-400">لا يوجد موعد اليوم</span>
                            )}
                          </td>
                          <td className="py-3">
                            <div className="flex items-center gap-1">
                              <ActionIcon title="عرض الملف" icon={FileText} onClick={() => onViewFile(p.id)} />
                              <ActionIcon title="حجز موعد" icon={CalendarPlus} onClick={() => onBookAppointment(p.id)} />
                              <ActionIcon title="تسجيل زيارة" icon={Stethoscope} onClick={() => onRegisterVisit(p.id)} />
                              <ActionIcon
                                title="تسجيل وصول"
                                icon={UserCheck}
                                disabled={!apt}
                                onClick={() => apt && checkInAppointment(apt.id)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden flex flex-col gap-3">
                {results.map((p) => {
                  const apt = todaysAppointmentFor(p.id);
                  return (
                    <div key={p.id} className="border border-slate-100 rounded-xl p-3">
                      <div className="flex items-center justify-between mb-2">
                        <p className="font-medium text-slate-800 text-sm">{p.fullName}</p>
                        <span className="text-xs text-slate-400">ملف {p.fileNumber}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-y-1 text-xs text-slate-500 mb-3">
                        <span dir="ltr" className="text-right">{p.phone}</span>
                        <span>{calcAge(p.birthDate)} سنة — {genderLabel(p.gender)}</span>
                        <span>آخر زيارة: {formatDate(p.lastVisit)}</span>
                        <span>{doctorName(p.lastDoctorId)}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <MobileActionBtn label="عرض الملف" onClick={() => onViewFile(p.id)} />
                        <MobileActionBtn label="حجز موعد" onClick={() => onBookAppointment(p.id)} />
                        <MobileActionBtn label="تسجيل زيارة" onClick={() => onRegisterVisit(p.id)} />
                        <MobileActionBtn label="تسجيل وصول" disabled={!apt} onClick={() => apt && checkInAppointment(apt.id)} />
                      </div>
                    </div>
                  );
                })}
              </div>
          </>
        )}
      </div>
    </div>
  );
}

function ActionIcon({ title, icon: Icon, onClick, disabled }: { title: string; icon: typeof FileText; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-teal-50 hover:text-teal-700 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}

function MobileActionBtn({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-50 text-slate-600 disabled:opacity-40 active:bg-teal-50 active:text-teal-700"
    >
      {label}
    </button>
  );
}

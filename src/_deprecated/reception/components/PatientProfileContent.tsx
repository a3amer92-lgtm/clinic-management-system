import { Phone, CreditCard, Calendar, MapPin, ShieldCheck } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { AppointmentStatusBadge } from "./StatusBadge";
import { calcAge, formatDate, genderLabel } from "../utils";
import { TODAY } from "../data/mockData";
import { VISIT_TYPE_LABELS } from "../types";

export default function PatientProfileContent({ patientId }: { patientId: string }) {
  const { getPatientById, getDoctorById, appointments } = useReceptionData();
  const patient = getPatientById(patientId);

  if (!patient) {
    return <p className="text-sm text-slate-400 text-center py-8">تعذر العثور على بيانات هذا المريض</p>;
  }

  const patientAppointments = appointments
    .filter((a) => a.patientId === patientId)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const upcoming = patientAppointments.filter((a) => a.date >= TODAY && a.status !== "cancelled" && a.status !== "completed");
  const past = patientAppointments.filter((a) => a.date < TODAY || a.status === "completed").reverse().slice(0, 5);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-bold text-slate-800 text-lg">{patient.fullName}</h3>
          <p className="text-xs text-slate-400 mt-0.5">ملف رقم {patient.fileNumber}</p>
        </div>
        <span className="text-xs bg-primary-50 text-primary-700 rounded-full px-3 py-1">
          {calcAge(patient.birthDate)} سنة — {genderLabel(patient.gender)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <InfoRow icon={Phone} label="الهاتف" value={patient.phone} dir="ltr" />
        <InfoRow icon={CreditCard} label="الرقم القومي" value={patient.nationalId} dir="ltr" />
        <InfoRow icon={Calendar} label="آخر زيارة" value={formatDate(patient.lastVisit)} />
        <InfoRow icon={MapPin} label="المنطقة" value={patient.address || "—"} />
        <InfoRow icon={ShieldCheck} label="جهة التأمين" value={patient.insuranceProvider || "بدون تأمين"} />
        <InfoRow icon={Calendar} label="الطبيب المتابع" value={getDoctorById(patient.lastDoctorId ?? "")?.name || "—"} />
      </div>

      <div>
        <h4 className="text-sm font-semibold text-slate-800 mb-2">المواعيد القادمة</h4>
        {upcoming.length === 0 ? (
          <p className="text-xs text-slate-400">لا توجد مواعيد قادمة</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {upcoming.map((a) => (
              <li key={a.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2 text-xs">
                <span className="text-slate-600">{formatDate(a.date)} — {a.time} — {getDoctorById(a.doctorId)?.name}</span>
                <AppointmentStatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h4 className="text-sm font-semibold text-slate-800 mb-2">آخر الزيارات</h4>
        {past.length === 0 ? (
          <p className="text-xs text-slate-400">لا يوجد سجل زيارات سابقة</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {past.map((a) => (
              <li key={a.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2 text-xs">
                <span className="text-slate-600">{formatDate(a.date)} — {getDoctorById(a.doctorId)?.name} — {VISIT_TYPE_LABELS[a.visitType]}</span>
                <AppointmentStatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {patient.notes && (
        <div>
          <h4 className="text-sm font-semibold text-slate-800 mb-2">ملاحظات</h4>
          <p className="text-xs text-slate-500 bg-amber-50 rounded-xl px-3 py-2">{patient.notes}</p>
        </div>
      )}
    </div>
  );
}

function InfoRow({ icon: Icon, label, value, dir }: { icon: typeof Phone; label: string; value: string; dir?: "ltr" }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-400">{label}</p>
        <p className="text-slate-700 font-medium truncate" dir={dir}>{value}</p>
      </div>
    </div>
  );
}

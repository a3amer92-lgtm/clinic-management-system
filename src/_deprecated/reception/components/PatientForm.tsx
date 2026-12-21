import { useState } from "react";
import { useReceptionData } from "../context/ReceptionDataContext";
import type { Gender, MaritalStatus, Patient, PatientInput } from "../types";

interface PatientFormProps {
  onSaved: (patient: Patient, openFile: boolean) => void;
  onCancel?: () => void;
}

const inputClass =
  "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-300";
const labelClass = "block text-xs font-medium text-slate-600 mb-1.5";
const errorClass = "text-xs text-rose-600 mt-1";

const EMPTY: PatientInput = {
  fullName: "", phone: "", nationalId: "", birthDate: "", gender: "male",
  maritalStatus: undefined, phoneAlt: "", email: "", address: "",
  insuranceProvider: "", notes: "",
};

export default function PatientForm({ onSaved, onCancel }: PatientFormProps) {
  const { addPatient } = useReceptionData();
  const [values, setValues] = useState<PatientInput>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function update<K extends keyof PatientInput>(key: K, value: PatientInput[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!values.fullName.trim()) e.fullName = "الاسم بالكامل مطلوب";
    if (!values.phone.trim()) e.phone = "رقم الهاتف مطلوب";
    else if (!/^0\d{9,10}$/.test(values.phone.trim())) e.phone = "رقم هاتف غير صالح";
    if (!values.nationalId.trim()) e.nationalId = "الرقم القومي مطلوب";
    else if (!/^\d{14}$/.test(values.nationalId.trim())) e.nationalId = "الرقم القومي يجب أن يكون 14 رقمًا";
    if (!values.birthDate) e.birthDate = "تاريخ الميلاد مطلوب";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSave(openFile: boolean) {
    if (!validate()) return;
    const patient = addPatient(values);
    onSaved(patient, openFile);
    setValues(EMPTY);
  }

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h4 className="text-sm font-semibold text-slate-800 mb-3">البيانات الأساسية</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className={labelClass}>الاسم بالكامل *</label>
            <input className={inputClass} value={values.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder="مثال: أحمد محمد علي" />
            {errors.fullName && <p className={errorClass}>{errors.fullName}</p>}
          </div>
          <div>
            <label className={labelClass}>رقم الهاتف *</label>
            <input className={inputClass} dir="ltr" value={values.phone} onChange={(e) => update("phone", e.target.value)} placeholder="01xxxxxxxxx" />
            {errors.phone && <p className={errorClass}>{errors.phone}</p>}
          </div>
          <div>
            <label className={labelClass}>الرقم القومي *</label>
            <input className={inputClass} dir="ltr" value={values.nationalId} onChange={(e) => update("nationalId", e.target.value)} placeholder="14 رقمًا" />
            {errors.nationalId && <p className={errorClass}>{errors.nationalId}</p>}
          </div>
          <div>
            <label className={labelClass}>تاريخ الميلاد *</label>
            <input type="date" className={inputClass} dir="ltr" value={values.birthDate} onChange={(e) => update("birthDate", e.target.value)} />
            {errors.birthDate && <p className={errorClass}>{errors.birthDate}</p>}
          </div>
          <div>
            <label className={labelClass}>الجنس *</label>
            <select className={inputClass} value={values.gender} onChange={(e) => update("gender", e.target.value as Gender)}>
              <option value="male">ذكر</option>
              <option value="female">أنثى</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>الحالة الاجتماعية</label>
            <select
              className={inputClass}
              value={values.maritalStatus ?? ""}
              onChange={(e) => update("maritalStatus", (e.target.value || undefined) as MaritalStatus | undefined)}
            >
              <option value="">غير محدد</option>
              <option value="single">أعزب</option>
              <option value="married">متزوج</option>
              <option value="divorced">مطلق</option>
              <option value="widowed">أرمل</option>
            </select>
          </div>
        </div>
      </section>

      <section>
        <h4 className="text-sm font-semibold text-slate-800 mb-3">بيانات التواصل</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>هاتف إضافي</label>
            <input className={inputClass} dir="ltr" value={values.phoneAlt} onChange={(e) => update("phoneAlt", e.target.value)} placeholder="اختياري" />
          </div>
          <div>
            <label className={labelClass}>البريد الإلكتروني</label>
            <input type="email" className={inputClass} dir="ltr" value={values.email} onChange={(e) => update("email", e.target.value)} placeholder="اختياري" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>المنطقة</label>
            <input className={inputClass} value={values.address} onChange={(e) => update("address", e.target.value)} placeholder="اختياري" />
          </div>
        </div>
      </section>

      <section>
        <h4 className="text-sm font-semibold text-slate-800 mb-3">بيانات إضافية</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>جهة التأمين</label>
            <input className={inputClass} value={values.insuranceProvider} onChange={(e) => update("insuranceProvider", e.target.value)} placeholder="اختياري" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>ملاحظات</label>
            <textarea className={inputClass} rows={2} value={values.notes} onChange={(e) => update("notes", e.target.value)} placeholder="اختياري" />
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
        <button
          onClick={() => handleSave(false)}
          className="bg-primary-700 hover:bg-primary-800 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          حفظ المريض
        </button>
        <button
          onClick={() => handleSave(true)}
          className="bg-primary-50 hover:bg-primary-100 text-primary-800 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          حفظ وفتح الملف
        </button>
        {onCancel && (
          <button onClick={onCancel} className="text-slate-500 hover:text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors mr-auto">
            إلغاء
          </button>
        )}
      </div>
    </div>
  );
}

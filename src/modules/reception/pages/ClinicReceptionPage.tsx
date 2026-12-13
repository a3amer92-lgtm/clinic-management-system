import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarClock, CalendarPlus, ClipboardList, FolderOpen, ListOrdered, Plus, Printer, Search, Ticket, User, UserPlus, Volume2, Wallet } from "lucide-react";
import { useReceptionData } from "../context/ReceptionDataContext";
import { useRegisterTodayBookings } from "../../../shared/context/TodayBookingsContext";
import { useWindowDirty } from "../../../shared/windows/WindowManagerContext";
import { TODAY } from "../data/mockData";
import { findVisitsByCode, nextFileNumber, nextVisitNo, visitNoOf } from "../numbering";
import { entryDateOf, registeredByOf } from "../registration";
import { addService, allocatePaid, calcLine, calcTotals, isSettled, paymentsStillCovered, round2, validatePayment } from "../billing";
import { useServicesCatalog } from "../../../shared/context/ServicesCatalogContext";
import { useContracts } from "../../../shared/context/ContractsContext";
import { termsOf } from "../../../shared/data/contracts";
import { formatMoney, priceFor } from "../../../shared/data/servicesCatalog";
import { useAuth } from "../../../auth/AuthContext";
import { listMaster, type MasterRecord } from "../../settings/services/masterDataStore";
import Toast from "../components/Toast";
import ReceptionQueue from "../components/clinic/ReceptionQueue";
import ServicesTabs from "../components/clinic/ServicesTabs";
import {
  CLINIC_RECEPTION_STATUS_LABELS, VISIT_TYPE_LABELS,
  type ClinicReceptionRecord, type ClinicReceptionStatus, type Patient, type VisitPayment, type VisitServiceLine, type VisitType,
} from "../types";
import "./clinicReception.css";

/** خيارات من البيانات التعريفية: الفعال فقط، مع إبقاء القيمة المسجلة ظاهرة حتى لو لم تعد متاحة. */
function masterOptions(list: MasterRecord[], current: string) {
  const names = list.filter((r) => r.active).map((r) => r.name);
  if (current && !names.includes(current)) names.unshift(current);
  return names.map((n) => <option key={n} value={n}>{n}</option>);
}

const STATUS_OPTIONS: ClinicReceptionStatus[] = ["new", "received", "waiting", "withDoctor", "completed", "cancelled"];

interface FormState {
  patientId?: string;
  name: string; mobile: string; gender: string; nationality: string; whatsapp: string;
  dob: string; religion: string; governorate: string; age: string; idNo: string; address: string; area: string;
  specialty: string; doctorId: string; visitType: VisitType; notes: string;
  invoiceNo: string; invoiceDate: string; advance: string;
  contractId: string; priceCategoryId: string;
}

const EMPTY_FORM: FormState = {
  name: "", mobile: "", gender: "", nationality: "", whatsapp: "", dob: "", religion: "",
  governorate: "", age: "", idNo: "", address: "", area: "", specialty: "", doctorId: "", visitType: "new", notes: "",
  invoiceNo: "", invoiceDate: "", advance: "", contractId: "", priceCategoryId: "",
};

/** أرقام عربية/هندية → إنجليزية، وإزالة المسافات والشرطات من الأرقام. */
const toEnDigits = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
const cleanNumber = (v: string) => toEnDigits(v).replace(/[\s\-()]/g, "");
const PHONE_RE = /^\+?\d{8,15}$/;

/** السن بالسنوات من تاريخ الميلاد (فارغ لو التاريخ غير صالح أو في المستقبل). */
function ageFromDob(dob: string): string {
  const d = new Date(dob);
  if (!dob || Number.isNaN(d.getTime())) return "";
  const n = new Date();
  let age = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) age--;
  return age >= 0 && age <= 130 ? String(age) : "";
}

function formFromPatient(p: Patient): FormState {
  return { ...EMPTY_FORM, patientId: p.id, name: p.fullName, mobile: p.phone, idNo: p.nationalId, gender: p.gender ?? "" };
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** كود الزيارة: رقمها الأصلي المحفوظ (تسلسل عام)، أو يُحسب ترتيبها للسجلات القديمة. */
function visitCodeOf(r: ClinicReceptionRecord, all: ClinicReceptionRecord[]): string {
  return visitNoOf(r, all);
}

export default function ClinicReceptionPage() {
  const { patients, doctors, clinicReceptions, addClinicReception, updateClinicReceptionStatus, updateClinicReceptionBilling, getPatientById, searchPatients } = useReceptionData();
  const { services: catalogAll, categories: priceCategories } = useServicesCatalog();
  const { contracts } = useContracts();
  const location = useLocation();
  const { user } = useAuth();
  const prefillPatient = (location.state as { patient?: Patient } | null)?.patient ?? null;

  const [form, setForm] = useState<FormState>(() => (prefillPatient ? formFromPatient(prefillPatient) : EMPTY_FORM));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  // قائمة «حجوزات اليوم»: مخفية افتراضيًا ويتحكم فيها زر الـ Toolbar.
  const [showQueue, setShowQueue] = useState(false);
  const toggleQueue = useCallback(() => setShowQueue((v) => !v), []);
  const [queueQuery, setQueueQuery] = useState("");
  const [queueStatus, setQueueStatus] = useState<ClinicReceptionStatus | "">("");

  const selected = clinicReceptions.find((r) => r.id === selectedId) ?? null;
  const locked = selected !== null; // a queue row is open: fields are view-only, only the status can change
  // ===== الخدمات والحساب المالي (مرتبطان بالزيارة الحالية فقط) =====
  const [draftServices, setDraftServices] = useState<VisitServiceLine[]>([]);
  const [draftPayments, setDraftPayments] = useState<VisitPayment[]>([]);
  // نظام النوافذ: تنبيه قبل إغلاق الشاشة لو بها بيانات استقبال لم تُحفظ.
  useWindowDirty(
    !locked &&
      (draftServices.length > 0 || draftPayments.length > 0 ||
        (Object.keys(EMPTY_FORM) as (keyof FormState)[]).some((k) => form[k] !== EMPTY_FORM[k])),
  );
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payError, setPayError] = useState("");
  const payRef = useRef(false);

  // شروط التعاقد: زيارة محفوظة = اللقطة المحفوظة معها، وزيارة جديدة = التعاقد المختار حاليًا
  const liveContract = contracts.find((c) => c.id === form.contractId);
  const terms = selected ? (selected.contractTerms ?? null) : (liveContract ? termsOf(liveContract) : null);
  const billLines = selected ? (selected.services ?? []) : draftServices;
  const billPayments = selected ? (selected.payments ?? []) : draftPayments;
  const lineCalcs = billLines.map((l) => calcLine(l, terms));
  const totals = calcTotals(billLines, billPayments, terms);
  const paidPerLine = allocatePaid(billLines, terms, totals.paid);
  const activeCatalog = catalogAll.filter((x) => x.active);

  /** يحفظ الخدمات/المدفوعات: في الزيارة المحفوظة مباشرة، وفي الزيارة الجديدة داخل المسودة حتى التسجيل. */
  function commitBilling(nextLines: VisitServiceLine[], nextPayments: VisitPayment[]) {
    if (selected) {
      updateClinicReceptionBilling(selected.id, { services: nextLines, payments: nextPayments, paid: isSettled(calcTotals(nextLines, nextPayments, terms)) });
    } else {
      setDraftServices(nextLines);
      setDraftPayments(nextPayments);
    }
  }

  function onAddService(svc: (typeof catalogAll)[number]) {
    commitBilling(addService(billLines, svc, form.priceCategoryId || undefined), billPayments);
  }

  function onChangeLine(id: string, patch: Partial<Pick<VisitServiceLine, "qty" | "discount" | "price">>) {
    const next = billLines.map((l) => (l.id === id ? { ...l, ...patch, ...(l.priceNature === "open" ? {} : { price: l.price }) } : l));
    if (!paymentsStillCovered(next, billPayments, terms)) { setToast("لا يمكن هذا التعديل: المسدد أكبر من المستحق على المريض"); return; }
    commitBilling(next, billPayments);
  }

  function onRemoveLines(ids: string[]) {
    const next = billLines.filter((l) => !ids.includes(l.id));
    if (!paymentsStillCovered(next, billPayments, terms)) { setToast("لا يمكن الحذف: المسدد أكبر من المستحق على المريض"); return; }
    commitBilling(next, billPayments);
  }

  function onContractChange(id: string) {
    const c = contracts.find((x) => x.id === id);
    if (!paymentsStillCovered(billLines, billPayments, c ? termsOf(c) : null)) { setToast("لا يمكن تغيير التعاقد: المسدد أكبر من حصة المريض الجديدة"); return; }
    set("contractId", id);
  }

  function onPriceCategoryChange(id: string) {
    const next = billLines.map((l) => {
      const svc = catalogAll.find((x) => x.id === l.serviceId);
      return l.priceNature === "open" || !svc ? l : { ...l, price: priceFor(svc, id || undefined) };
    });
    if (!paymentsStillCovered(next, billPayments, terms)) { setToast("لا يمكن تغيير الفئة السعرية: المسدد أكبر من المستحق الجديد"); return; }
    set("priceCategoryId", id);
    setDraftServices(next);
  }

  function openPay() {
    if (totals.remaining <= 0) return;
    setPayAmount(String(totals.remaining)); setPayError(""); setPayOpen(true);
  }

  function submitPayment() {
    if (payRef.current) return;
    const amount = Number(toEnDigits(payAmount).trim());
    const err = validatePayment(amount, totals);
    if (err) { setPayError(err); return; }
    payRef.current = true;
    window.setTimeout(() => { payRef.current = false; }, 800);
    const pay: VisitPayment = { id: `pay_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, amount: round2(amount), at: new Date().toISOString(), by: user?.name ?? "—", method: "cash" };
    commitBilling(billLines, [...billPayments, pay]);
    setPayOpen(false); setPayError("");
    setToast("تم تسجيل السداد");
  }
  const todays = clinicReceptions
    .filter((r) => r.receptionDate === TODAY)
    .sort((a, b) => a.receptionTime.localeCompare(b.receptionTime));

  // أزرار الـ Toolbar (إضافة/حفظ/بحث) والاختصارات تستدعي آخر نسخة من الدوال عبر ref (بدون إعادة تسجيل كل رسم)
  const latest = useRef({ startNew: () => {}, handleSubmit: () => {}, openSearch: () => {}, locked: false });
  const toolbarActions = useMemo(() => ({
    add: () => latest.current.startNew(),
    save: () => latest.current.handleSubmit(),
    search: () => latest.current.openSearch(),
  }), []);

  // عدد الحجوزات يظهر على زر «حجوزات اليوم»
  useRegisterTodayBookings(showQueue, toggleQueue, todays.length, toolbarActions, locked);

  // تركيز تلقائي على «الإسم» عند الفتح وبعد كل استقبال جديد (يتخطى الأجهزة اللمسية)
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(pointer: coarse)").matches) return;
    document.getElementById("f-name")?.focus();
  }, [focusTick]);

  // بحث/تصفية داخل قائمة حجوزات اليوم (لا يغيّر البيانات نفسها)
  const q = queueQuery.trim().toLowerCase();
  const filteredTodays = todays.filter((r) => {
    if (queueStatus && r.status !== queueStatus) return false;
    if (!q) return true;
    const doctorName = doctors.find((d) => d.id === r.doctorId)?.name ?? "";
    return [r.patientName, doctorName, r.phone, r.fileNumber ?? "", r.receptionTime].some((v) => v.toLowerCase().includes(q));
  });
  const queueNumber = (r: ClinicReceptionRecord) => r.queueNo ?? todays.findIndex((x) => x.id === r.id) + 1;

  // ===== شريط المريض: بحث سريع + أرقام تلقائية + آخر زيارة =====
  // حقل «الإسم» هو نفسه حقل البحث الرئيسي: الكتابة فيه تبحث في المرضى (اسم / ملف / رقم قومي / هاتف)
  const [pSearchOpen, setPSearchOpen] = useState(false);
  const [pActive, setPActive] = useState(0);
  const pRaw = toEnDigits(form.name).trim();
  const pQuery = /^[\d\s\-+()]+$/.test(pRaw) ? cleanNumber(pRaw) : pRaw;
  // كود الزيارة: رقم (مثل 5) أو بالبادئة V (مثل V5 / V-5) — يفتح الزيارة نفسها لا المريض فقط
  const pVisitMatch = /^(?:v[\s-]*)?(\d{1,9})$/i.exec(pRaw);
  const pVisitPrefixed = /^v[\s-]*\d+$/i.test(pRaw);
  const pCanSearch = !selected && !form.patientId && (pQuery.length >= 2 || pVisitMatch !== null);
  const pVisitHits = pCanSearch && pVisitMatch ? findVisitsByCode(pVisitMatch[1], clinicReceptions).slice(0, 4) : [];
  const pPatientHits = !pCanSearch || pVisitPrefixed ? []
    : pQuery.length >= 2 ? searchPatients(pQuery).slice(0, 6)
    : patients.filter((p) => p.fileNumber === pQuery);
  type SearchItem = { kind: "visit"; r: ClinicReceptionRecord } | { kind: "patient"; p: Patient };
  const pItems: SearchItem[] = [
    ...pVisitHits.map((r): SearchItem => ({ kind: "visit", r })),
    ...pPatientHits.map((p): SearchItem => ({ kind: "patient", p })),
  ];
  const currentPatient = (selected?.patientId ?? form.patientId) ? getPatientById((selected?.patientId ?? form.patientId) as string) : undefined;
  const nextFileNo = nextFileNumber(patients);
  const visitCodeShown = selected
    ? visitCodeOf(selected, clinicReceptions)
    : nextVisitNo(clinicReceptions);
  const fileNoShown = currentPatient?.fileNumber ?? selected?.fileNumber ?? "";
  const queueNoShown = String(selected ? queueNumber(selected) : todays.length + 1).padStart(2, "0");
  const patientVisits = currentPatient
    ? clinicReceptions.filter((r) => r.patientId === currentPatient.id)
        .sort((a, b) => `${b.receptionDate} ${b.receptionTime}`.localeCompare(`${a.receptionDate} ${a.receptionTime}`))
    : [];
  const lastVisit = patientVisits.find((r) => r.id !== selected?.id) ?? null;
  const lastVisitDoctor = lastVisit ? doctors.find((d) => d.id === lastVisit.doctorId)?.name : undefined;

  // Alt+B يفتح/يقفل القائمة، و Esc أو الضغط خارجها يقفلها
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const plainAlt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      if (plainAlt && e.code === "KeyB") {
        e.preventDefault();
        toggleQueue();
      } else if (plainAlt && e.code === "KeyN") {
        e.preventDefault();
        latest.current.startNew();
      } else if (plainAlt && e.code === "KeyF") {
        e.preventDefault();
        latest.current.openSearch();
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyS") {
        e.preventDefault();
        if (!latest.current.locked) latest.current.handleSubmit();
      } else if (e.key === "Escape") {
        setShowQueue(false);
      }
    }
    function onPointerDown(e: PointerEvent) {
      const t = e.target as Element | null;
      if (t?.closest(".queue-float") || t?.closest('[data-toggle-id="today-bookings"]')) return;
      setShowQueue(false);
    }
    document.addEventListener("keydown", onKeyDown);
    if (showQueue) document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [showQueue, toggleQueue]);

  const specialties = [...new Set(doctors.map((d) => d.specialty))];
  const doctorOptions = form.specialty ? doctors.filter((d) => d.specialty === form.specialty) : doctors;

  const loadLookups = () => ({
    governorates: listMaster("governorates"), areas: listMaster("areas"), nationalities: listMaster("nationalities"),
  });
  const [lookups, setLookups] = useState(loadLookups);
  // النوافذ تبقى حيّة: تتحدث القوائم عند العودة للشاشة.
  useEffect(() => { setLookups(loadLookups()); }, []);
  const governorateId = lookups.governorates.find((g) => g.name === form.governorate)?.id;
  const governorateAreas = lookups.areas.filter((a) => a.governorateId === governorateId);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    // تاريخ الميلاد يحسب السن تلقائيًا
    setForm((f) => (key === "dob" ? { ...f, dob: value as string, age: (value as string) ? ageFromDob(value as string) : f.age } : { ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
  }

  /** Typing a name that matches an existing patient links the reception to that file. */
  function onNameChange(value: string) {
    const match = patients.find((p) => p.fullName === value);
    setForm((f) => (match
      ? { ...f, name: value, patientId: match.id, mobile: f.mobile || match.phone, idNo: f.idNo || match.nationalId, gender: f.gender || (match.gender ?? "") }
      : { ...f, name: value, patientId: undefined }));
    if (errors.name) setErrors((e) => ({ ...e, name: "" }));
  }

  function onDoctorChange(doctorId: string) {
    const doctor = doctors.find((d) => d.id === doctorId);
    setForm((f) => ({ ...f, doctorId, specialty: doctor?.specialty ?? f.specialty }));
    if (errors.doctorId) setErrors((e) => ({ ...e, doctorId: "" }));
  }

  function onSpecialtyChange(specialty: string) {
    setForm((f) => {
      const keep = doctors.find((d) => d.id === f.doctorId)?.specialty === specialty;
      return { ...f, specialty, doctorId: keep ? f.doctorId : "" };
    });
  }

  function selectRecord(r: ClinicReceptionRecord) {
    const patient = r.patientId ? getPatientById(r.patientId) : undefined;
    setSelectedId(r.id);
    setErrors({});
    setForm({
      ...EMPTY_FORM,
      patientId: r.patientId, name: r.patientName, mobile: r.phone, idNo: r.nationalId,
      gender: r.gender ?? patient?.gender ?? "", doctorId: r.doctorId, visitType: r.visitType, notes: r.notes ?? "",
      specialty: doctors.find((d) => d.id === r.doctorId)?.specialty ?? "",
      nationality: r.nationality ?? "", whatsapp: r.whatsapp ?? "", dob: r.dob ?? "", religion: r.religion ?? "",
      governorate: r.governorate ?? "", age: r.age ?? "", address: r.address ?? "", area: r.area ?? "",
      invoiceNo: r.invoiceNo ?? "", invoiceDate: r.invoiceDate ?? "", advance: r.advance ?? "",
      contractId: r.contractId ?? "", priceCategoryId: r.priceCategoryId ?? "",
    });
    setPayOpen(false);
  }

  function startNew() {
    setSelectedId(null);
    setDraftServices([]); setDraftPayments([]); setPayOpen(false);
    setErrors({});
    setForm(EMPTY_FORM);
    setFocusTick((t) => t + 1);
  }

  /** اختيار نتيجة بحث: زيارة (تُفتح الزيارة نفسها) أو مريض (تُحمَّل بياناته لزيارة جديدة). */
  function pickItem(it: { kind: "visit"; r: ClinicReceptionRecord } | { kind: "patient"; p: Patient }) {
    setPSearchOpen(false);
    if (it.kind === "visit") selectRecord(it.r); else pickPatient(it.p);
  }

  function pickPatient(p: Patient) {
    setSelectedId(null);
    setDraftServices([]); setDraftPayments([]); setPayOpen(false);
    setErrors({});
    setForm(formFromPatient(p));
    setPSearchOpen(false);
    window.setTimeout(() => document.getElementById("f-specialty")?.focus(), 0);
  }

  /** «زيارة جديدة»: نفس بيانات المريض الحالي مع تفريغ بيانات الزيارة. */
  function newVisit() {
    if (!currentPatient) return;
    pickPatient(currentPatient);
  }

  function printTicket(r: ClinicReceptionRecord) {
    const doctor = doctors.find((d) => d.id === r.doctorId)?.name ?? "";
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تذكرة دور</title>
<style>body{font-family:"IBM Plex Sans","IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;text-align:center;margin:0;padding:10px;width:72mm}h1{font-size:15px;margin:0 0 4px}
.no{font-size:56px;font-weight:700;margin:6px 0;line-height:1}p{margin:3px 0;font-size:13px}hr{border:0;border-top:1px dashed #000;margin:8px 0}small{font-size:11px}</style></head>
<body><h1>Clinic Management</h1><small>تذكرة دور</small><hr>
<div class="no">${esc(String(queueNumber(r)).padStart(2, "0"))}</div>
<p><b>${esc(r.patientName)}</b></p>${doctor ? `<p>${esc(doctor)}</p>` : ""}
<p>${esc(r.receptionDate)} — ${esc(r.receptionTime)}</p><hr><small>${esc(visitCodeOf(r, clinicReceptions))}${r.fileNumber ? " · ملف " + esc(r.fileNumber) : ""}</small></body></html>`;
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    frame.srcdoc = html;
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => frame.remove(), 2000);
    };
    document.body.appendChild(frame);
  }

  function callPatient(r: ClinicReceptionRecord) {
    if (typeof window.speechSynthesis === "undefined") { setToast("المتصفح لا يدعم النداء الصوتي"); return; }
    const doctor = doctors.find((d) => d.id === r.doctorId)?.name;
    const u = new SpeechSynthesisUtterance(`على المريض ${r.patientName} التوجه إلى ${doctor ? doctor : "الطبيب"}`);
    u.lang = "ar-EG";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setToast(`جاري نداء المريض ${r.patientName}`);
  }

  /** زر «بحث» في الـ Toolbar: يفتح حجوزات اليوم ويركّز على خانة البحث. */
  function openSearch() {
    setShowQueue(true);
    window.setTimeout(() => document.querySelector<HTMLInputElement>(".queue-float .q-search input")?.focus(), 60);
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    const mobile = cleanNumber(form.mobile);
    const whatsapp = cleanNumber(form.whatsapp);
    const idNo = cleanNumber(form.idNo);
    const isEgyptian = !form.nationality.trim() || /مصر|egypt/i.test(form.nationality);
    if (!form.name.trim()) e.name = "اسم المريض مطلوب";
    if (!mobile) e.mobile = "رقم الهاتف مطلوب";
    else if (!PHONE_RE.test(mobile)) e.mobile = "رقم الهاتف غير صحيح";
    if (whatsapp && !PHONE_RE.test(whatsapp)) e.whatsapp = "رقم الواتس غير صحيح";
    if (idNo && isEgyptian && !/^\d{14}$/.test(idNo)) e.idNo = "الرقم القومي يجب أن يكون 14 رقمًا";
    if (!form.doctorId) e.doctorId = "اختر الطبيب";
    setErrors(e);
    if (Object.keys(e).length) {
      // ننقل التركيز لأول حقل به خطأ
      const order: [string, string][] = [["name", "f-name"], ["mobile", "f-mobile"], ["whatsapp", "f-whatsapp"], ["idNo", "f-idno"], ["doctorId", "f-attending"]];
      const first = order.find(([k]) => e[k]);
      if (first) document.getElementById(first[1])?.focus();
    }
    return Object.keys(e).length === 0;
  }

  // يمنع تسجيل استقبال مكرر لو ضُغط «حفظ» (الـ Toolbar أو Ctrl+S) أكثر من مرة بسرعة
  const savingRef = useRef(false);

  function handleSubmit() {
    if (locked || savingRef.current || !validate()) return;
    const patient = form.patientId ? patients.find((p) => p.id === form.patientId) : undefined;
    const phone = patient?.phone ?? cleanNumber(form.mobile);
    const nationalId = patient?.nationalId ?? cleanNumber(form.idNo);

    // تنبيه (غير مانع) لو نفس المريض مسجَّل اليوم بالفعل
    const dup = todays.find((r) => r.status !== "cancelled" && (
      (patient && r.patientId === patient.id) ||
      (phone && cleanNumber(r.phone) === phone) ||
      (nationalId && r.nationalId && cleanNumber(r.nationalId) === nationalId)
    ));
    if (dup && !window.confirm(`المريض «${dup.patientName}» مسجَّل اليوم بالفعل (الساعة ${dup.receptionTime}).\nهل تريد تسجيل استقبال جديد؟`)) return;

    savingRef.current = true;
    window.setTimeout(() => { savingRef.current = false; }, 1000);

    const now = new Date();
    const saved = addClinicReception({
      patientId: patient?.id,
      patientName: patient?.fullName ?? form.name.trim(),
      fileNumber: patient?.fileNumber,
      phone,
      nationalId,
      doctorId: form.doctorId,
      visitType: form.visitType,
      notes: form.notes,
      receptionDate: TODAY,
      receptionTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      gender: form.gender, nationality: form.nationality.trim(), whatsapp: cleanNumber(form.whatsapp), dob: form.dob,
      religion: form.religion.trim(), governorate: form.governorate.trim(), age: toEnDigits(form.age).trim(), address: form.address.trim(), area: form.area,
      invoiceNo: form.invoiceNo.trim(), invoiceDate: form.invoiceDate, advance: toEnDigits(form.advance).trim(),
      contractId: form.contractId || undefined, priceCategoryId: form.priceCategoryId || undefined, contractTerms: terms,
      services: draftServices, payments: draftPayments,
    });
    if (isSettled(totals)) updateClinicReceptionBilling(saved.id, { paid: true });
    setToast("تم تسجيل استقبال المريض بنجاح");
    startNew();
  }

  // آخر نسخة من الدوال للـ Toolbar والاختصارات
  useEffect(() => { latest.current = { startNew, handleSubmit, openSearch, locked }; });

  return (
    <div className="cr">
      <div className="page no-queue">
        {/* ===== البيانات الأساسية ===== */}
        <section className="card a-basic" aria-labelledby="h-basic">
          <div className="card-head">
            <span className="ico"><User aria-hidden="true" /></span>
            <h2 id="h-basic">البيانات الاساسية</h2>
            <span className="pbar-tools">
              <button type="button" className="icon-btn accent" onClick={startNew} title="مريض جديد (Alt+N)" aria-label="مريض جديد"><UserPlus aria-hidden="true" /></button>
              <button type="button" className="icon-btn accent" onClick={newVisit} disabled={!currentPatient} title="زيارة جديدة لنفس المريض" aria-label="زيارة جديدة"><CalendarPlus aria-hidden="true" /></button>
              {selected && (
                <>
                  <button type="button" className="icon-btn" onClick={() => printTicket(selected)} title="طباعة تذكرة دور" aria-label="طباعة تذكرة دور"><Printer aria-hidden="true" /></button>
                  <button type="button" className="icon-btn" onClick={() => callPatient(selected)} title="نداء المريض" aria-label="نداء المريض"><Volume2 aria-hidden="true" /></button>
                </>
              )}
            </span>
          </div>
          <div className="card-body">
            <div className="pbar">
              <div className="pbar-info" style={{ marginTop: 0 }}>
                <span className="id-chip id-chip--visit"><i className="id-chip__ico"><Ticket aria-hidden="true" /></i><span className="id-chip__txt"><b>كود الزيارة</b><bdi>{visitCodeShown}</bdi></span></span>
                <span className="id-chip id-chip--file"><i className="id-chip__ico"><FolderOpen aria-hidden="true" /></i><span className="id-chip__txt"><b>رقم الملف</b>{fileNoShown ? <bdi>{fileNoShown}</bdi> : <bdi className="auto">{nextFileNo} (جديد)</bdi>}</span></span>
                <span className="id-chip id-chip--queue"><i className="id-chip__ico"><ListOrdered aria-hidden="true" /></i><span className="id-chip__txt"><b>رقم الدور</b><bdi>{queueNoShown}</bdi></span></span>
                <span className="id-chip id-chip--date"><i className="id-chip__ico"><CalendarClock aria-hidden="true" /></i><span className="id-chip__txt"><b>تاريخ الدخول</b>{selected ? <bdi>{entryDateOf(selected)}</bdi> : <bdi className="auto">يُسجَّل عند الحفظ</bdi>}</span></span>
                <span className="id-chip id-chip--user"><i className="id-chip__ico"><User aria-hidden="true" /></i><span className="id-chip__txt"><b>المستخدم المسجل</b>{selected ? <bdi className="who">{registeredByOf(selected)}</bdi> : <bdi className="auto who">{user?.name ?? "—"}</bdi>}</span></span>
              </div>
              {currentPatient && (
                <p className="pbar-last">
                  {lastVisit
                    ? <>آخر زيارة: <bdi>{lastVisit.receptionDate} {lastVisit.receptionTime}</bdi>{lastVisitDoctor ? ` · ${lastVisitDoctor}` : ""} · {patientVisits.length} {patientVisits.length === 1 ? "زيارة" : "زيارات"}</>
                    : "لا توجد زيارات سابقة لهذا المريض"}
                </p>
              )}
            </div>
            <fieldset className="fs" disabled={locked}>
              <div className="grid-3">
                <div className="field span-2">
                  <label className="req" htmlFor="f-name">الإسم</label>
                  <div className="name-search">
                    <Search aria-hidden="true" />
                    <input className="ctl" id="f-name" type="text" autoComplete="off"
                      placeholder="ابحث باسم المريض أو رقم الملف أو الرقم القومي أو رقم الهاتف أو كود الزيارة"
                      role="combobox" aria-expanded={pSearchOpen && pCanSearch} aria-controls="cr-patient-results" aria-autocomplete="list"
                      value={form.name}
                      onChange={(e) => { onNameChange(e.target.value); setPSearchOpen(true); setPActive(0); }}
                      onFocus={() => setPSearchOpen(true)}
                      onBlur={() => window.setTimeout(() => setPSearchOpen(false), 150)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown" && pItems.length) { e.preventDefault(); setPSearchOpen(true); setPActive((i) => (i + 1) % pItems.length); }
                        else if (e.key === "ArrowUp" && pItems.length) { e.preventDefault(); setPActive((i) => (i - 1 + pItems.length) % pItems.length); }
                        else if (e.key === "Enter" && pSearchOpen && pItems.length) { e.preventDefault(); pickItem(pItems[Math.min(pActive, pItems.length - 1)]); }
                        else if (e.key === "Escape" && pSearchOpen) { e.stopPropagation(); setPSearchOpen(false); }
                      }}
                      aria-invalid={errors.name ? true : undefined} />
                    {pSearchOpen && pCanSearch && (
                      <ul className="pbar-results" id="cr-patient-results" role="listbox" aria-label="نتائج البحث">
                        {pItems.length === 0 && <li className="pbar-empty">لا توجد نتائج مطابقة (اسم / موبايل / رقم قومي / رقم ملف / كود زيارة) — يمكنك إكمال تسجيل مريض جديد</li>}
                        {pItems.map((it, i) => (
                          <li key={it.kind === "visit" ? `v-${it.r.id}` : `p-${it.p.id}`} role="option" aria-selected={i === pActive}>
                            <button type="button" className={i === pActive ? "active" : undefined}
                              onMouseDown={(e) => { e.preventDefault(); pickItem(it); }} onMouseEnter={() => setPActive(i)}>
                              {it.kind === "visit" ? (
                                <>
                                  <i className="av" aria-hidden="true">#</i>
                                  <div className="rt">
                                    <strong>{it.r.patientName}</strong>
                                    <span>زيارة رقم {visitCodeOf(it.r, clinicReceptions)} · ملف {it.r.fileNumber ?? "—"} · {it.r.receptionDate} {it.r.receptionTime}</span>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <i className="av" aria-hidden="true">{it.p.fullName.trim().charAt(0)}</i>
                                  <div className="rt">
                                    <strong>{it.p.fullName}</strong>
                                    <span>ملف {it.p.fileNumber} · {it.p.phone}{it.p.nationalId ? ` · ${it.p.nationalId}` : ""}</span>
                                  </div>
                                </>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {errors.name && <p className="err">{errors.name}</p>}
                </div>
                <div className="field">
                  <label className="req" htmlFor="f-mobile">رقم موبايل</label>
                  <input className="ctl num" id="f-mobile" type="tel" inputMode="tel" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} aria-invalid={errors.mobile ? true : undefined} />
                  {errors.mobile && <p className="err">{errors.mobile}</p>}
                </div>

                <div className="field">
                  <label htmlFor="f-gender">الجنس</label>
                  <select className="ctl" id="f-gender" value={form.gender} onChange={(e) => set("gender", e.target.value)}>
                    <option value="">اختر الجنس</option>
                    <option value="male">ذكر</option>
                    <option value="female">أنثى</option>
                  </select>
                </div>
                <div className="field"><label htmlFor="f-nationality">الجنسية</label>
                  <select className="ctl" id="f-nationality" value={form.nationality} onChange={(e) => set("nationality", e.target.value)}>
                    <option value="">اختر الجنسية</option>
                    {masterOptions(lookups.nationalities, form.nationality)}
                  </select></div>
                <div className="field"><label htmlFor="f-whatsapp">واتس</label>
                  <input className="ctl num" id="f-whatsapp" type="tel" inputMode="tel" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} aria-invalid={errors.whatsapp ? true : undefined} />
                  {errors.whatsapp && <p className="err">{errors.whatsapp}</p>}</div>

                <div className="field"><label htmlFor="f-dob">تاريخ ميلاد</label>
                  <input className="ctl num" id="f-dob" type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} /></div>
                <div className="field"><label htmlFor="f-religion">الديانة</label>
                  <input className="ctl" id="f-religion" type="text" value={form.religion} onChange={(e) => set("religion", e.target.value)} /></div>
                <div className="field"><label htmlFor="f-governorate">المحافظة</label>
                  <select className="ctl" id="f-governorate" value={form.governorate}
                    onChange={(e) => { const governorate = e.target.value; setForm((f) => ({ ...f, governorate, area: "" })); }}>
                    <option value="">اختر المحافظة</option>
                    {masterOptions(lookups.governorates, form.governorate)}
                  </select></div>

                <div className="field"><label htmlFor="f-age">السن</label>
                  <input className="ctl num" id="f-age" type="text" inputMode="numeric" value={form.age} onChange={(e) => set("age", e.target.value)} /></div>
                <div className="field"><label htmlFor="f-idno">رقم الهوية</label>
                  <input className="ctl num" id="f-idno" type="text" inputMode="numeric" value={form.idNo} onChange={(e) => set("idNo", e.target.value)} aria-invalid={errors.idNo ? true : undefined} />
                  {errors.idNo && <p className="err">{errors.idNo}</p>}</div>
                <div className="field"><label htmlFor="f-area">المنطقة</label>
                  <select className="ctl" id="f-area" value={form.area} disabled={!form.governorate} onChange={(e) => set("area", e.target.value)}>
                    <option value="">اختر المنطقة</option>
                    {masterOptions(governorateAreas, form.area)}
                  </select></div>
                <div className="field" style={{ gridColumn: "1 / -1" }}><label htmlFor="f-address">العنوان</label>
                  <input className="ctl" id="f-address" type="text" value={form.address} onChange={(e) => set("address", e.target.value)} /></div>
              </div>
            </fieldset>
          </div>
        </section>

        {/* ===== حجوزات اليوم ===== */}
        {showQueue && (
          <div className="queue-float" role="dialog" aria-label="حجوزات اليوم">
            <ReceptionQueue
              records={filteredTodays}
              doctors={doctors}
              selectedId={selectedId}
              onSelect={selectRecord}
              numberOf={queueNumber}
              emptyText={q || queueStatus ? "لا توجد حجوزات مطابقة للبحث" : undefined}
              toolbar={
                <div className="q-tools">
                  <div className="q-search">
                    <Search aria-hidden="true" />
                    <input
                      type="search"
                      className="ctl"
                      placeholder="بحث بالاسم أو الطبيب أو الهاتف"
                      aria-label="بحث في حجوزات اليوم"
                      value={queueQuery}
                      onChange={(e) => setQueueQuery(e.target.value)}
                    />
                  </div>
                  <select
                    className="ctl"
                    aria-label="تصفية حجوزات اليوم حسب الحالة"
                    value={queueStatus}
                    onChange={(e) => setQueueStatus(e.target.value as ClinicReceptionStatus | "")}
                  >
                    <option value="">كل الحالات</option>
                    {(Object.keys(CLINIC_RECEPTION_STATUS_LABELS) as ClinicReceptionStatus[]).map((st) => (
                      <option key={st} value={st}>{CLINIC_RECEPTION_STATUS_LABELS[st]}</option>
                    ))}
                  </select>
                </div>
              }
            />
          </div>
        )}

        {/* ===== بيانات الزيارة ===== */}
        <section className="card a-visit" aria-labelledby="h-visit">
          <div className="card-head">
            <span className="ico"><ClipboardList aria-hidden="true" /></span>
            <h2 id="h-visit">بيانات الزيارة</h2>
          </div>
          <div className="card-body">
            
            <fieldset className="fs">
              <div className="grid-2">
                <div className="field"><label htmlFor="f-contract">التعاقد</label>
                  <select className="ctl" id="f-contract" disabled={locked} value={form.contractId} onChange={(e) => onContractChange(e.target.value)}>
                    <option value="">اختر التعاقد</option>
                    {contracts.filter((c) => c.active || c.id === form.contractId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    {selected?.contractTerms && !contracts.some((c) => c.id === selected.contractTerms?.id) && <option value={selected.contractTerms.id}>{selected.contractTerms.name}</option>}
                  </select></div>
                <div className="field"><label htmlFor="f-pricing">الفئة السعرية</label>
                  <select className="ctl" id="f-pricing" disabled={locked} value={form.priceCategoryId} onChange={(e) => onPriceCategoryChange(e.target.value)}>
                    <option value="">اختر الفئة السعرية</option>
                    {priceCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></div>
                <div className="field"><label htmlFor="f-specialty">التخصص</label>
                  <select className="ctl" id="f-specialty" disabled={locked} value={form.specialty} onChange={(e) => onSpecialtyChange(e.target.value)}>
                    <option value="">اختر التخصص الطبي</option>
                    {specialties.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="req" htmlFor="f-attending">طبيب معالج</label>
                  <select className="ctl" id="f-attending" disabled={locked} value={form.doctorId} onChange={(e) => onDoctorChange(e.target.value)} aria-invalid={errors.doctorId ? true : undefined}>
                    <option value="">اختر الطبيب</option>
                    {doctorOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  {errors.doctorId && <p className="err">{errors.doctorId}</p>}
                </div>
                <div className="field"><label htmlFor="f-assistant">طبيب مساعد</label>
                  <select className="ctl" id="f-assistant" disabled={locked} defaultValue=""><option value="">اختر الطبيب</option></select></div>
                <div className="field"><label htmlFor="f-referring">طبيب محول</label>
                  <select className="ctl" id="f-referring" disabled={locked} defaultValue=""><option value="">اختر الطبيب</option></select></div>

                <div className="field"><label htmlFor="f-source">مصدر المعرفة</label>
                  <select className="ctl" id="f-source" disabled={locked} defaultValue=""><option value="">اختر مصدر المعرفة</option></select></div>
                <div className="field"><label htmlFor="f-nursing">التمريض</label>
                  <select className="ctl" id="f-nursing" disabled={locked} defaultValue=""><option value="">اختر التمريض</option></select></div>

                <div className="field">
                  <label htmlFor="f-visit-type">نوع الزيارة</label>
                  <select className="ctl" id="f-visit-type" disabled={locked} value={form.visitType} onChange={(e) => set("visitType", e.target.value as VisitType)}>
                    {Object.entries(VISIT_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </div>

               
<div className="field">
  <label htmlFor="f-status">حالة الاستقبال</label>
  <select
    className="ctl"
    id="f-status"
    value={selected?.status ?? ""}
    disabled={!selected}
    onChange={(e) => {
      if (!selected) return;

      updateClinicReceptionStatus(
        selected.id,
        e.target.value as ClinicReceptionStatus
      );
    }}
  >
    <option value="">اختر حالة الاستقبال</option>
    {STATUS_OPTIONS.map((s) => (
      <option key={s} value={s}>
        {CLINIC_RECEPTION_STATUS_LABELS[s]}
      </option>
    ))}
  </select>
  {!selected && <small className="hint">اختر حجزًا من «حجوزات اليوم» لتغيير حالته</small>}
</div>

                <div className="field notes-full"><label htmlFor="f-notes">ملاحظات</label>
                  <textarea className="ctl" id="f-notes" disabled={locked} rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} /></div>
              </div>
            </fieldset>

            {selected && (
              <div className="visit-actions" style={{ marginTop: 16 }}>
                <button type="button" className="btn-ghost" onClick={startNew}><Plus aria-hidden="true" />استقبال جديد</button>
              </div>
            )}
          </div>
        </section>

        {/* ===== الحساب المالي: يُحسب تلقائيًا من خدمات الزيارة وتعاقدها ومدفوعاتها ===== */}
        <section className="card a-fin" aria-labelledby="h-fin">
          <div className="card-head">
            <span className="ico"><Wallet aria-hidden="true" /></span>
            <h2 id="h-fin">الحساب المالي</h2>
          </div>
          <div className="card-body">
            <div className="fin-item fin-hero c-total">
              <span className="lbl">الإجمالي</span><span className="val">{formatMoney(totals.gross)}</span>
            </div>
            <ul className="fin-list">
              <li className="fin-item c-contract"><span className="lbl">التعاقد</span><span className="val">{formatMoney(totals.contractShare)}</span></li>
              <li className="fin-item c-patient"><span className="lbl">المريض</span><span className="val">{formatMoney(totals.patientShare)}</span></li>
              <li className="fin-item c-discount"><span className="lbl">الخصم</span><span className="val">{formatMoney(totals.discount)}</span></li>
              <li className="fin-item c-paid"><span className="lbl">المسدد</span><span className="val">{formatMoney(totals.paid)}</span></li>
            </ul>
            <button type="button" className={`fin-due${totals.remaining > 0 ? "" : " is-clear"}`} onClick={openPay} disabled={totals.remaining <= 0}
              title={totals.remaining > 0 ? "اضغط لتسديد مبلغ من المريض" : "لا يوجد مبلغ متبقٍ"} aria-expanded={payOpen}>
              <span className="lbl">المتبقي</span><span className="val">{formatMoney(totals.remaining)}</span>
            </button>
            {payOpen && totals.remaining > 0 && (
              <div className="fin-pay" role="group" aria-label="تسديد مبلغ من المريض">
                <label htmlFor="f-pay">المبلغ المسدد من المريض</label>
                <div className="fin-pay-row">
                  <input className="ctl num" id="f-pay" type="text" inputMode="decimal" autoFocus value={payAmount}
                    onChange={(e) => { setPayAmount(e.target.value); setPayError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitPayment(); } else if (e.key === "Escape") { e.stopPropagation(); setPayOpen(false); } }} />
                  <button type="button" className="fin-pay-ok" onClick={submitPayment}>تسديد</button>
                  <button type="button" className="fin-pay-cancel" onClick={() => setPayOpen(false)}>إلغاء</button>
                </div>
                {payError && <p className="err" role="alert">{payError}</p>}
              </div>
            )}

            <div className="sub">بيانات الفاتورة</div>
            <div className="grid-2">
              <div className="field"><label htmlFor="f-inv-no">مسلسل الفاتورة</label><input className="ctl num" id="f-inv-no" type="text" disabled={locked} value={form.invoiceNo} onChange={(e) => set("invoiceNo", e.target.value)} /></div>
              <div className="field"><label htmlFor="f-inv-date">تاريخ الفاتورة</label><input className="ctl num" id="f-inv-date" type="date" disabled={locked} value={form.invoiceDate} onChange={(e) => set("invoiceDate", e.target.value)} /></div>
            </div>

            <div className="sub">الدفعات</div>
            <div className="field"><label htmlFor="f-advance">مقدم تحت الحساب</label><input className="ctl num" id="f-advance" type="text" inputMode="decimal" disabled={locked} value={form.advance} onChange={(e) => set("advance", e.target.value)} /></div>
          </div>
        </section>

        <ServicesTabs
          lines={billLines} calcs={lineCalcs} paidPerLine={paidPerLine} payments={billPayments}
          catalog={activeCatalog} priceCategoryId={form.priceCategoryId || undefined}
          onAddService={onAddService} onChangeLine={onChangeLine} onRemoveLines={onRemoveLines}
        />
      </div>

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}

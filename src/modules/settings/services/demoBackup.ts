/**
 * النسخة التجريبية (Demo Backup): تحميل الملف المنشور والتحقق منه وكتابته في localStorage
 * بنفس أسماء المفاتيح وبنفس صيغة «استعادة نسخة احتياطية».
 */
const APP_ID = "clinic-management-system";
const DATA_PREFIX = "clinic.";
const DEMO_PATH = "demo-backup/clinic-demo-backup.json";
/** لا يبدأ بـ clinic. حتى لا يُعد من بيانات النظام ولا يدخل في النسخ الاحتياطي. */
export const DEMO_DISMISS_KEY = "cms.demoOffer.dismissed";

export interface DemoBackup {
  app: string;
  version: string;
  createdAt: string;
  data: Record<string, unknown>;
}

type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** الشكل المتوقع للمفاتيح المعروفة؛ المفاتيح غير المعروفة تُقبل كما هي. */
function hasValidShape(key: string, value: unknown): boolean {
  if (key.startsWith("clinic.seq.")) return typeof value === "number" && Number.isFinite(value);
  if (key === "clinic.servicesCatalog.v1") return isObject(value) && Array.isArray(value.services) && Array.isArray(value.categories);
  if (key === "clinic.hr.attendance.v1") return isObject(value) && Array.isArray(value.records);
  if (["clinic.hr.attendance.conn.v1", "clinic.hr.employeeCards.v1", "clinic.hr.employeeProfiles.v1", "clinic.hr.permissionSystem.v1", "clinic.hr.leaveTypes.v1", "clinic.hr.payrollSettings.v1", "clinic.hr.payrollItems.v1"].includes(key)) {
    return isObject(value);
  }
  const lists = ["employees", "shifts", "salarySystems", "salarySystems.legacy", "leaveSystems", "leaves", "officialHolidays", "movements", "movementTypes", "permissionSystems", "payrollRuns"];
  const isList = key.startsWith("clinic.master.") || key.startsWith("clinic.org.") || key === "clinic.contracts.v1"
    || lists.some((n) => key === `clinic.hr.${n}.v1`);
  return isList ? Array.isArray(value) : true;
}

/** يعيد النسخة إن كانت سليمة، وإلا يرمي خطأ. */
export function parseDemoBackup(input: unknown): DemoBackup {
  if (!isObject(input) || input.app !== APP_ID) throw new Error("ليست نسخة احتياطية لهذا النظام.");
  const { version, createdAt, data } = input;
  if (typeof version !== "string" || !version) throw new Error("إصدار النسخة غير موجود.");
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt))) throw new Error("تاريخ النسخة غير صالح.");
  if (!isObject(data) || Object.keys(data).length === 0) throw new Error("كائن data غير موجود أو فارغ.");
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith(DATA_PREFIX) || !hasValidShape(key, value)) throw new Error(`بيانات غير صالحة في المفتاح: ${key}`);
  }
  return { app: APP_ID, version, createdAt, data };
}

export function demoBackupUrl(base: string = import.meta.env.BASE_URL): string {
  return `${base}${DEMO_PATH}`;
}

export async function fetchDemoBackup(url: string = demoBackupUrl()): Promise<DemoBackup> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`تعذّر تحميل ملف النسخة التجريبية (${res.status}).`);
  return parseDemoBackup(await res.json());
}

function dataKeys(storage: StorageLike): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(DATA_PREFIX)) keys.push(k);
  }
  return keys;
}

/** بعض الشاشات تكتب قوائم فارغة بمجرد فتحها؛ هذه لا تُعد بيانات للمستخدم. */
function isBlank(v: unknown): boolean {
  if (v === null || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  return isObject(v) && Object.values(v).every(isBlank);
}

export function hasUserData(storage: StorageLike = localStorage): boolean {
  return dataKeys(storage).some((k) => {
    try { return !isBlank(JSON.parse(storage.getItem(k) ?? "null")); } catch { return true; }
  });
}

/** استبدال كامل لبيانات النظام (مفاتيح clinic. فقط). عند فشل الكتابة تُسترجع البيانات السابقة. */
export function applyDemoBackup(backup: DemoBackup, storage: StorageLike = localStorage): void {
  const previous = dataKeys(storage).map((k) => [k, storage.getItem(k) ?? ""] as const);
  const clear = () => dataKeys(storage).forEach((k) => storage.removeItem(k));
  try {
    clear();
    for (const [k, v] of Object.entries(backup.data)) storage.setItem(k, JSON.stringify(v));
  } catch (error) {
    clear();
    previous.forEach(([k, v]) => storage.setItem(k, v));
    throw error;
  }
}

import { loadCardData } from "./employeeCardStore";
import { listEmployees } from "./employeeDirectory";

/** أنظمة المرتبات (جدول salary_systems): تعريف الاسم فقط. كل القيم المالية في كارت الموظف. */
export const SALARY_SYSTEMS_KEY = "clinic.hr.salarySystems.v1";
const KEY = SALARY_SYSTEMS_KEY;

export interface SalarySystem {
  id: string; code: string; name: string; active: boolean;
  createdAt: string; updatedAt: string;
}
export type SalaryErrors = Record<string, string[]>;

export const newSalarySystem = (): SalarySystem => ({
  id: `sal_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, code: "", name: "", active: true,
  createdAt: "", updatedAt: "",
});

export function listSalarySystems(): SalarySystem[] {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(p) ? (p as SalarySystem[]) : [];
  } catch {
    return [];
  }
}

export function validateSalarySystems(list: SalarySystem[]): SalaryErrors {
  const errors: SalaryErrors = {};
  const names = new Set<string>();
  for (const s of list) {
    const name = s.name.replace(/\s+/g, " ").trim();
    if (!name) errors[s.id] = ["اسم النظام مطلوب."];
    else if (names.has(name)) errors[s.id] = ["اسم النظام مكرر."];
    names.add(name);
  }
  return errors;
}

export function writeSalarySystems(list: SalarySystem[]): boolean {
  const old = new Map(listSalarySystems().map((s) => [s.id, s]));
  const now = new Date().toISOString();
  const body = (s: SalarySystem) => JSON.stringify([s.name, s.active]);
  const next = list.map((s) => {
    const n = { ...s, name: s.name.replace(/\s+/g, " ").trim() };
    const o = old.get(s.id);
    return { ...n, createdAt: o?.createdAt || now, updatedAt: o && body(o) === body(n) ? o.updatedAt : now };
  });
  try { localStorage.setItem(KEY, JSON.stringify(next)); return true; } catch { return false; }
}

/** رسالة المنع أو الخطأ، أو null عند نجاح الحذف. */
export function deleteSalarySystem(id: string): string | null {
  const used = listEmployees().filter((e) => loadCardData(e.id).salarySystemId === id).length;
  if (used) return `لا يمكن حذف نظام المرتب لأنه مرتبط بموظفين (${used}). غيّر نظامهم من كارت الموظف أولاً، أو أوقف تفعيله.`;
  try { localStorage.setItem(KEY, JSON.stringify(listSalarySystems().filter((s) => s.id !== id))); return null; } catch { return "تعذّر الحذف."; }
}

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Contract } from "../data/contracts";

const STORAGE_KEY = "clinic.contracts.v1";

/** يقرأ التعاقدات المحفوظة؛ أي بيانات تالفة أو غير موجودة = قائمة فارغة (لا بيانات تجريبية). */
function load(): Contract[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const p = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(p) ? (p as Contract[]) : [];
  } catch {
    return [];
  }
}

let seq = 0;
const newId = () => `ct_${Date.now().toString(36)}${(seq++).toString(36)}`;

interface ContractsValue {
  contracts: Contract[];
  addContract: (d: Omit<Contract, "id" | "createdAt">) => Contract;
  updateContract: (id: string, patch: Partial<Omit<Contract, "id" | "createdAt">>) => void;
  deleteContract: (id: string) => void;
}

const Ctx = createContext<ContractsValue | null>(null);

export function ContractsProvider({ children }: { children: ReactNode }) {
  const [contracts, setContracts] = useState<Contract[]>(load);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(contracts)); } catch { /* التخزين غير متاح: تبقى القائمة في الذاكرة */ }
  }, [contracts]);

  const value: ContractsValue = {
    contracts,
    addContract(d) {
      const c: Contract = { ...d, id: newId(), createdAt: new Date().toISOString() };
      setContracts((p) => [c, ...p]);
      return c;
    },
    updateContract(id, patch) { setContracts((p) => p.map((c) => (c.id === id ? { ...c, ...patch } : c))); },
    deleteContract(id) { setContracts((p) => p.filter((c) => c.id !== id)); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useContracts(): ContractsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useContracts must be used inside ContractsProvider");
  return v;
}

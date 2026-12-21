import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { CatalogService, PriceCategory, ServiceDraft } from "../data/servicesCatalog";

const STORAGE_KEY = "clinic.servicesCatalog.v1";

interface Stored { services: CatalogService[]; categories: PriceCategory[] }

/** يقرأ الدليل المحفوظ؛ أي بيانات تالفة أو غير موجودة = دليل فارغ (لا بيانات تجريبية). */
function load(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { services: [], categories: [] };
    const p = JSON.parse(raw) as Partial<Stored>;
    return { services: Array.isArray(p.services) ? p.services : [], categories: Array.isArray(p.categories) ? p.categories : [] };
  } catch {
    return { services: [], categories: [] };
  }
}

let seq = 0;
const newId = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

interface ServicesCatalogValue {
  services: CatalogService[];
  categories: PriceCategory[];
  addService: (draft: ServiceDraft) => CatalogService;
  updateService: (id: string, patch: Partial<ServiceDraft>) => void;
  deleteService: (id: string) => void;
  /** سعر خدمة في فئة سعرية؛ null يزيل سعر الفئة (فيُستخدم السعر الأساسي). */
  setCategoryPrice: (serviceId: string, categoryId: string, price: number | null) => void;
  addCategory: (name: string) => PriceCategory | null;
  deleteCategory: (id: string) => void;
}

const Ctx = createContext<ServicesCatalogValue | null>(null);

export function ServicesCatalogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Stored>(load);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* التخزين غير متاح: يبقى الدليل في الذاكرة فقط */ }
  }, [state]);

  const value: ServicesCatalogValue = {
    services: state.services,
    categories: state.categories,
    addService(draft) {
      const s: CatalogService = { ...draft, id: newId("svc"), categoryPrices: {}, createdAt: new Date().toISOString() };
      setState((p) => ({ ...p, services: [s, ...p.services] }));
      return s;
    },
    updateService(id, patch) {
      setState((p) => ({ ...p, services: p.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
    },
    deleteService(id) {
      setState((p) => ({ ...p, services: p.services.filter((s) => s.id !== id) }));
    },
    setCategoryPrice(serviceId, categoryId, price) {
      setState((p) => ({
        ...p,
        services: p.services.map((s) => {
          if (s.id !== serviceId) return s;
          const next = { ...s.categoryPrices };
          if (price === null) delete next[categoryId]; else next[categoryId] = price;
          return { ...s, categoryPrices: next };
        }),
      }));
    },
    addCategory(name) {
      const n = name.trim();
      if (!n || state.categories.some((c) => c.name === n)) return null;
      const c: PriceCategory = { id: newId("pc"), name: n };
      setState((p) => ({ ...p, categories: [...p.categories, c] }));
      return c;
    },
    deleteCategory(id) {
      setState((p) => ({
        categories: p.categories.filter((c) => c.id !== id),
        services: p.services.map((s) => {
          if (!(id in s.categoryPrices)) return s;
          const next = { ...s.categoryPrices }; delete next[id];
          return { ...s, categoryPrices: next };
        }),
      }));
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useServicesCatalog(): ServicesCatalogValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useServicesCatalog must be used inside ServicesCatalogProvider");
  return v;
}

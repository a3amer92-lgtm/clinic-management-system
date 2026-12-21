import {
  createContext, useContext, useState, useEffect,
  type ReactNode,
} from "react";
import type { ToolbarAction } from "../ui/Toolbar";

interface ToolbarContextType {
  actions: ToolbarAction[];
  setActions: (actions: ToolbarAction[]) => void;
}

const ToolbarContext = createContext<ToolbarContextType | undefined>(undefined);

export function ToolbarProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ToolbarAction[]>([]);

  return (
    <ToolbarContext.Provider value={{ actions, setActions }}>
      {children}
    </ToolbarContext.Provider>
  );
}

export function useToolbar() {
  const ctx = useContext(ToolbarContext);
  if (!ctx) throw new Error("useToolbar must be used within ToolbarProvider");
  return ctx;
}

/**
 * هوك بسيط لكل صفحة عشان تسجل أزرارها.
 * الأزرار بتتشال تلقائياً لما الصفحة تتغيّر.
 */
export function useToolbarActions(
  actions: ToolbarAction[],
  deps: React.DependencyList = []
) {
  const { setActions } = useToolbar();

  useEffect(() => {
    setActions(actions);
    return () => setActions([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
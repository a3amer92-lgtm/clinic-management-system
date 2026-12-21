import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, Stethoscope, X } from "lucide-react";
import { useAllowedModules } from "../hooks/useAllowedModules";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  closeMobile: () => void;
}

export default function Sidebar({ collapsed, mobileOpen, closeMobile }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const allowedModules = useAllowedModules();
  const segments = location.pathname.split("/").filter(Boolean); // e.g. ["reception","patients","list"]
  const activeModuleId = segments[0];

  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set([activeModuleId]));
  const [expandedScreens, setExpandedScreens] = useState<Set<string>>(new Set());

  function toggleModule(id: string) {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  function toggleScreen(key: string) {
    setExpandedScreens((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }
  function go(path: string) {
    navigate(path);
    closeMobile();
  }

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden" onClick={closeMobile} />}
      <aside
        className={`fixed lg:static top-0 right-0 h-full z-40 bg-white border-l border-slate-200 flex flex-col transition-all duration-200
          ${collapsed ? "lg:w-[76px]" : "lg:w-72"}
          ${mobileOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"}
          w-72`}
      >
        <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-200 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-primary-700 flex items-center justify-center shrink-0">
            <Stethoscope className="w-5 h-5 text-white" strokeWidth={1.75} />
          </div>
          {!collapsed && (
            <div className="leading-tight overflow-hidden">
              <p className="font-bold text-slate-800 text-sm whitespace-nowrap">Clinic Management</p>
              <p className="text-xs text-slate-400 whitespace-nowrap">نظام إدارة العيادات</p>
            </div>
          )}
          <button className="mr-auto lg:hidden text-slate-400" onClick={closeMobile}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 flex flex-col gap-1">
          {allowedModules.map((mod) => {
            const Icon = mod.icon;
            const isActiveModule = activeModuleId === mod.id;
            const hasScreens = mod.screens.length > 0;
            const isExpanded = expandedModules.has(mod.id);

            return (
              <div key={mod.id}>
                <button
                  onClick={() => (hasScreens ? toggleModule(mod.id) : go(`/${mod.id}`))}
                  title={collapsed ? mod.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors
                    ${isActiveModule ? "bg-primary-50 text-primary-700 font-semibold" : "text-slate-700 hover:bg-primary-50 hover:text-primary-700"}`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span className="flex-1 text-right whitespace-nowrap overflow-hidden text-ellipsis">{mod.label}</span>}
                  {!collapsed && hasScreens && (
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                  )}
                </button>

                {!collapsed && hasScreens && isExpanded && (
                  <div className="mr-3 pr-3 border-r border-slate-100 mt-1 flex flex-col gap-0.5">
                    {mod.screens.filter((s) => !s.hidden).map((screen) => {
                      const screenPath = `/${mod.id}/${screen.path ?? screen.id}`;
                      const screenKey = `${mod.id}:${screen.id}`;
                      const hasChildren = !!screen.children;
                      const screenActive = location.pathname === screenPath;
                      const screenExpanded = expandedScreens.has(screenKey);

                      return (
                        <div key={screen.id}>
                          <button
                            onClick={() => (hasChildren ? toggleScreen(screenKey) : go(screenPath))}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors
                              ${screenActive ? "bg-primary-700 text-white font-medium" : "text-slate-600 hover:bg-primary-50 hover:text-primary-700"}`}
                          >
                            <span className="flex-1 text-right whitespace-nowrap overflow-hidden text-ellipsis">{screen.label}</span>
                            {hasChildren && <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${screenExpanded ? "rotate-180" : ""}`} />}
                          </button>

                          {hasChildren && screenExpanded && (
                            <div className="mr-2 pr-3 border-r border-slate-100 flex flex-col gap-0.5 mt-0.5 mb-1">
                              {screen.children!.filter((c) => !c.hidden).map((child) => {
                                const childPath = `/${mod.id}/${screen.id}/${child.id}`;
                                const childActive = location.pathname === childPath;
                                return (
                                  <button
                                    key={child.id}
                                    onClick={() => go(childPath)}
                                    className={`w-full text-right px-3 py-1.5 rounded-lg text-[13px] transition-colors
                                      ${childActive ? "text-primary-700 font-semibold bg-primary-50" : "text-slate-500 hover:text-primary-700 hover:bg-primary-50"}`}
                                  >
                                    {child.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

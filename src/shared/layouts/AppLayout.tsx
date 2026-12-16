import { ReceptionDataProvider } from "../../modules/reception/context/ReceptionDataContext";
import { TodayBookingsProvider } from "../context/TodayBookingsContext";
import { ToolbarProvider } from "../context/ToolbarContext";
import { ServicesCatalogProvider } from "../context/ServicesCatalogContext";
import { ContractsProvider } from "../context/ContractsContext";
import DemoFirstRunPrompt from "../../modules/settings/components/DemoFirstRunPrompt";
import TopNav from "../components/TopNav";
import Header from "../components/Header";
import { WindowManagerProvider } from "../windows/WindowManagerContext";
import WindowHost from "../windows/WindowHost";
import { RecentScreensTracker } from "../../modules/welcome/recentScreens";

export default function AppLayout() {
  return (
    <ServicesCatalogProvider>
    <ContractsProvider>
    <ReceptionDataProvider>
      <TodayBookingsProvider>
      <ToolbarProvider>
      <WindowManagerProvider>
      <div
        dir="rtl"
        className="min-h-screen lg:h-dvh lg:min-h-0 bg-slate-50 dark:bg-slate-950 flex flex-col text-slate-800 dark:text-slate-100 transition-colors"
      >
        <Header />
        <TopNav />
        <RecentScreensTracker />
        <DemoFirstRunPrompt />

        <main className="flex-1 min-h-0 overflow-y-auto px-4 lg:px-6 pb-4 lg:pb-6 pt-2 lg:pt-3 bg-slate-50 dark:bg-slate-950 transition-colors">
          <WindowHost />
        </main>
      </div>
      </WindowManagerProvider>
      </ToolbarProvider>
      </TodayBookingsProvider>
    </ReceptionDataProvider>
    </ContractsProvider>
    </ServicesCatalogProvider>
  );
}
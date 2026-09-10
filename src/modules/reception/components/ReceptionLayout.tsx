import { Outlet } from "react-router-dom";
import { ReceptionDataProvider } from "../context/ReceptionDataContext";
import ReceptionTabs from "./ReceptionTabs";

export default function ReceptionLayout() {
  return (
    <ReceptionDataProvider>
      <div className="flex flex-col gap-4">
        <ReceptionTabs />
        <Outlet />
      </div>
    </ReceptionDataProvider>
  );
}

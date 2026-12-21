import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { ThemeProvider } from "./context/ThemeContext";
import { migrateSalaryData } from "./modules/hr/services/salaryMigration";

migrateSalaryData();

// فتح النظام يبدأ من شاشة الترحيب؛ أما تحديث الصفحة (F5) فيُبقي المستخدم على شاشته.
const [navigationEntry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
if (navigationEntry?.type !== "reload") window.history.replaceState(null, "", "#/workspace");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>
);
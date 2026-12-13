import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import ProtectedRoute from "./auth/ProtectedRoute";
import LoginPage from "./auth/LoginPage";
import AppLayout from "./shared/layouts/AppLayout";
import DashboardPage from "./modules/dashboard/pages/DashboardPage";
import WelcomePage from "./modules/welcome/WelcomePage";

import { settingsRoutes } from "./modules/settings/routes";
import { receptionRoutes } from "./modules/reception/routes";
import { laboratoryRoutes } from "./modules/laboratory/routes";
import { operationsRoutes } from "./modules/operations/routes";
import { inventoryRoutes } from "./modules/inventory/routes";
import { crmRoutes } from "./modules/crm/routes";
import { hrRoutes } from "./modules/hr/routes";
import { cashierRoutes } from "./modules/cashier/routes";
import { reportsRoutes } from "./modules/reports/routes";

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Navigate to="/workspace" replace />} />
            <Route path="/workspace" element={<WelcomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />

            {settingsRoutes}
            {receptionRoutes}
            {laboratoryRoutes}
            {operationsRoutes}
            {inventoryRoutes}
            {crmRoutes}
            {hrRoutes}
            {cashierRoutes}
            {reportsRoutes}

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </HashRouter>
  );
}

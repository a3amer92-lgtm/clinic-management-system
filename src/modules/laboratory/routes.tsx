import { Route, Navigate } from "react-router-dom";
import { findModule } from "../../shared/data/navigation";
import { buildModuleRoutes } from "../../shared/utils/buildModuleRoutes";

/**
 * Routes for the "laboratory" module. Screen labels/ids come from the shared
 * navigation config (single source of truth), so adding a screen there is
 * enough to get a working, navigable route here automatically.
 */
const module = findModule("laboratory")!;
const firstScreenId = module.screens[0]?.id;

export const laboratoryRoutes = (
  <Route path={module.id}>
    {firstScreenId && (
      <Route index element={<Navigate to={firstScreenId} replace />} />
    )}
    {buildModuleRoutes(module.label, module.screens)}
  </Route>
);

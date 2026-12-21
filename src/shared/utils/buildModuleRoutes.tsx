import { Route } from "react-router-dom";
import UnderDevelopment from "../components/UnderDevelopment";
import type { NavScreen } from "../types/navigation";

/**
 * Recursively turns a module's `screens` config into <Route> elements.
 * Every leaf screen renders the shared UnderDevelopment placeholder with the
 * correct breadcrumb text. Replace an individual <Route element={...}> with
 * a real page component as that screen gets built — the sidebar and the URL
 * structure won't need to change.
 */
export function buildModuleRoutes(
  moduleLabel: string,
  screens: NavScreen[],
  parentLabel?: string
) {
  const routes: React.ReactNode[] = [];

  for (const screen of screens) {
    const label = parentLabel ? `${parentLabel} / ${screen.label}` : screen.label;

    if (screen.children?.length) {
      routes.push(
        <Route
          key={screen.id}
          path={screen.id}
          element={<UnderDevelopment moduleLabel={moduleLabel} screenLabel={label} />}
        />
      );
      routes.push(...buildModuleRoutes(moduleLabel, screen.children, screen.label).map((r, i) =>
        // nest under `${screen.id}/${child.id}`
        cloneWithPrefix(r, screen.id, i)
      ));
    } else {
      routes.push(
        <Route
          key={screen.id}
          path={screen.id}
          element={<UnderDevelopment moduleLabel={moduleLabel} screenLabel={label} />}
        />
      );
    }
  }

  return routes;
}

// react-router needs full nested paths; re-key + re-path child routes under their parent segment.
function cloneWithPrefix(routeEl: React.ReactNode, prefix: string, index: number): React.ReactNode {
  const el = routeEl as React.ReactElement<{ path: string; element: React.ReactNode }>;
  return (
    <Route
      key={`${prefix}-${index}`}
      path={`${prefix}/${el.props.path}`}
      element={el.props.element}
    />
  );
}

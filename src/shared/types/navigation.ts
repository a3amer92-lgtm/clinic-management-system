import type { LucideIcon } from "lucide-react";

/** A leaf screen, or a screen that groups child screens (submenu). */
export interface NavScreen {
  /** URL-safe id, unique within its module. Used to build the route path. */
  id: string;
  /** Arabic label shown in the sidebar and breadcrumb. */
  label: string;
  /**
   * Optional route path relative to the module (e.g. "attendance/details").
   * Lets a top-level item keep an existing nested URL while appearing directly
   * in the module menu. Defaults to `id` when omitted.
   */
  path?: string;
  /** اسم الشاشة في الشريط العلوي، عند اختلافه عن اسم القائمة. الافتراضي `label`. */
  pageTitle?: string;
  /** شاشة معرَّفة (مسار وعنوان ونافذة) لكنها لا تظهر في قوائم التنقل. */
  hidden?: boolean;
  /** Present when this screen is a submenu grouping child screens. */
  children?: NavScreen[];
}

/** A top-level module in the sidebar (e.g. الاستقبال, المعمل, ...). */
export interface NavModule {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Empty for modules with a single page (e.g. the dashboard). */
  screens: NavScreen[];
}

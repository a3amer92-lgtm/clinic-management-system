import { MODULES } from "../../../shared/data/navigation";
import { screenGroupsOf, type ScreenGroup } from "../../../shared/utils/screenPaths";

export type { ScreenGroup, ScreenOption } from "../../../shared/utils/screenPaths";

/** شاشات النظام المتاحة للتحديد، مأخوذة من ملف التنقل المركزي (المصدر الوحيد للشاشات). */
export const listScreenGroups = (): ScreenGroup[] => screenGroupsOf(MODULES);

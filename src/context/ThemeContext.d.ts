import type { ReactElement, ReactNode } from "react";

// تعريفات الأنواع لـ ThemeContext.jsx (بدون تغيير أي سلوك)
export function ThemeProvider(props: { children?: ReactNode }): ReactElement;
export function useTheme(): { dark: boolean; setDark: (dark: boolean) => void };

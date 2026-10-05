"use client";

import * as React from "react";
import { THEME_STORAGE_KEY, type ThemeMode } from "@/lib/theme-bootstrap";

export type { ThemeMode };

const STORAGE_KEY = THEME_STORAGE_KEY;

type ThemeContextValue = {
  theme: ThemeMode;
  resolved: "light" | "dark";
  setTheme: (theme: ThemeMode) => void;
};

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

/**
 * Тема. Начальное значение приходит с сервера из настроек, а класс на <html>
 * ставится инлайн-скриптом в layout, чтобы не было вспышки светлого фона.
 */
export function ThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme: ThemeMode;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = React.useState<ThemeMode>(initialTheme);

  React.useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = React.useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Приватный режим — просто не сохраняем.
    }
  }, []);

  const resolved = React.useMemo<"light" | "dark">(() => {
    if (theme !== "system") return theme;
    if (typeof window === "undefined") return "light";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }, [theme]);

  const value = React.useMemo(
    () => ({ theme, resolved, setTheme }),
    [theme, resolved, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme используется вне ThemeProvider");
  return ctx;
}

export function applyTheme(theme: ThemeMode) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
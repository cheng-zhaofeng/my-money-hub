import { useCallback, useEffect, useState } from "react";

/**
 * Theme bootstrap for the Lovable-styled UI.
 *
 * Conventions:
 *  - The single source of truth is the `.light` class on <html>.
 *    Default = dark (no class). Light = `.light` is present.
 *  - Persisted under localStorage key "wb-theme" with values "dark" | "light".
 *  - SSR-safe: the hook returns `"dark"` on the server and only reads
 *    localStorage inside `useEffect`. Components consuming this hook should
 *    be tolerant of a single transient render at the default theme on first
 *    mount, after which `useEffect` runs and applies the persisted value.
 */
export type Theme = "dark" | "light";

const STORAGE_KEY = "wb-theme";

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return raw === "light" ? "light" : "dark";
}

function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("light", theme === "light");
}

export interface UseThemeReturn {
  theme: Theme;
  toggle: () => void;
  setTheme: (theme: Theme) => void;
}

export function useTheme(): UseThemeReturn {
  const [theme, setThemeState] = useState<Theme>("dark");

  // One-shot mount sync: read storage and apply to <html>.
  useEffect(() => {
    const stored = readStoredTheme();
    setThemeState(stored);
    applyTheme(stored);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* private browsing / quota — non-critical, ignore */
      }
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return { theme, toggle, setTheme };
}

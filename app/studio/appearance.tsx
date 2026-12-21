"use client";

import { MonitorIcon, SunIcon, MoonIcon } from "@phosphor-icons/react";
import { ThemeProvider, useTheme } from "next-themes";
import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = () => () => {};

export function AppearanceProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      enableColorScheme
      storageKey="velogra-appearance"
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
}

export function useAppearance() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const dark = mounted && resolvedTheme === "dark";
  const setDark = (next: boolean | ((previous: boolean) => boolean)) =>
    setTheme(
      (typeof next === "function" ? next(dark) : next) ? "dark" : "light",
    );
  return { dark, setDark };
}

export function AppearanceSelect({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const Icon =
    !mounted || theme === "system"
      ? MonitorIcon
      : theme === "dark"
        ? MoonIcon
        : SunIcon;
  return (
    <span className={compact ? "appearance-compact" : undefined}>
      {compact && <Icon size={18} />}
      <select
        className="appearance-select"
        aria-label="Appearance"
        title="System follows your computer’s appearance"
        value={mounted ? (theme ?? "system") : "system"}
        onChange={(event) => setTheme(event.target.value)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </span>
  );
}

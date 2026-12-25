"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type ThemeMode = "auto" | "manual";

interface ThemePreferenceContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const ThemePreferenceContext = createContext<ThemePreferenceContextValue>({
  mode: "auto",
  setMode: () => {},
});

export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() =>
    // Read before the first render: TimeBasedTheme acts on "auto" at once and would overwrite a picked theme.
    typeof window !== "undefined" && localStorage.getItem("theme-mode") === "manual" ? "manual" : "auto",
  );

  const setMode = (newMode: ThemeMode) => {
    setModeState(newMode);
    localStorage.setItem("theme-mode", newMode);
  };

  return (
    <ThemePreferenceContext.Provider value={{ mode, setMode }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useThemePreference() {
  return useContext(ThemePreferenceContext);
}

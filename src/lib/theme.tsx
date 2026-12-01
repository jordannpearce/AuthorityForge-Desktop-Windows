import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemePref = "dark" | "light" | "system";
const KEY = "af.theme";

function resolve(p: ThemePref): "dark" | "light" {
  if (p === "system") return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  return p;
}

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

// Apply before React renders to avoid a flash of the wrong theme.
export function applyInitialTheme() {
  document.documentElement.dataset.theme = resolve(readPref());
}

const Ctx = createContext<{ pref: ThemePref; theme: "dark" | "light"; setPref: (p: ThemePref) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(readPref);
  const [theme, setTheme] = useState<"dark" | "light">(() => resolve(readPref()));

  useEffect(() => {
    const apply = () => {
      const t = resolve(pref);
      setTheme(t);
      document.documentElement.dataset.theme = t;
    };
    apply();
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [pref]);

  const setPref = (p: ThemePref) => {
    localStorage.setItem(KEY, p);
    setPrefState(p);
  };

  return <Ctx.Provider value={{ pref, theme, setPref }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTheme outside ThemeProvider");
  return c;
}

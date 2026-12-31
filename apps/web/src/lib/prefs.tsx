import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

export type RailMode = "full" | "mini" | "hidden";

interface PrefsValue {
  railMode: RailMode;
  setRailMode: (mode: RailMode) => void;
  cycleRail: () => void;
  blur: boolean;
  toggleBlur: () => void;
}

const PrefsContext = createContext<PrefsValue | null>(null);

const RAIL_KEY = "xmo.railMode";
const BLUR_KEY = "xmo.blur";

function readRailMode(): RailMode {
  try {
    const stored = localStorage.getItem(RAIL_KEY);
    return stored === "mini" || stored === "hidden" ? stored : "full";
  } catch {
    return "full";
  }
}

function readBlur(): boolean {
  try {
    return localStorage.getItem(BLUR_KEY) === "on";
  } catch {
    return false;
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [railMode, setRailMode] = useState<RailMode>(readRailMode);
  const [blur, setBlur] = useState<boolean>(readBlur);

  useEffect(() => {
    try {
      localStorage.setItem(RAIL_KEY, railMode);
    } catch {
      // storage unavailable
    }
  }, [railMode]);

  useEffect(() => {
    document.documentElement.dataset.blur = blur ? "on" : "off";
    try {
      localStorage.setItem(BLUR_KEY, blur ? "on" : "off");
    } catch {
      // storage unavailable
    }
  }, [blur]);

  const value: PrefsValue = {
    railMode,
    setRailMode,
    cycleRail: () =>
      setRailMode((mode) => (mode === "full" ? "mini" : mode === "mini" ? "hidden" : "full")),
    blur,
    toggleBlur: () => setBlur((value) => !value),
  };

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error("usePrefs must be used inside PrefsProvider");
  return ctx;
}

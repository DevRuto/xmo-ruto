import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

export type RailMode = "full" | "mini";

interface PrefsValue {
  railMode: RailMode;
  setRailMode: (mode: RailMode) => void;
  toggleRail: () => void;
  blur: boolean;
  toggleBlur: () => void;
  muted: boolean;
  toggleMuted: () => void;
}

const PrefsContext = createContext<PrefsValue | null>(null);

const RAIL_KEY = "xmo.railMode";
const BLUR_KEY = "xmo.blur";
const MUTED_KEY = "xmo.muted";

function readRailMode(): RailMode {
  try {
    return localStorage.getItem(RAIL_KEY) === "mini" ? "mini" : "full";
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

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) !== "off";
  } catch {
    return true;
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [railMode, setRailMode] = useState<RailMode>(readRailMode);
  const [blur, setBlur] = useState<boolean>(readBlur);
  const [muted, setMuted] = useState<boolean>(readMuted);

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

  useEffect(() => {
    try {
      localStorage.setItem(MUTED_KEY, muted ? "on" : "off");
    } catch {
      // storage unavailable
    }
  }, [muted]);

  const value: PrefsValue = {
    railMode,
    setRailMode,
    toggleRail: () => setRailMode((mode) => (mode === "full" ? "mini" : "full")),
    blur,
    toggleBlur: () => setBlur((value) => !value),
    muted,
    toggleMuted: () => setMuted((value) => !value),
  };

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error("usePrefs must be used inside PrefsProvider");
  return ctx;
}

import { useSyncExternalStore } from "react";

const KEY = "chirp_preferences";
const DEFAULTS = { theme: "dark", sounds: true, notifications: true, chirpy: true, enterSends: true };

const read = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return DEFAULTS;
  }
};

let prefs = read();
const listeners = new Set();
const applyTheme = () => {
  document.documentElement.classList.toggle("dark", prefs.theme === "dark");
  document.documentElement.classList.toggle("light", prefs.theme !== "dark");
};
applyTheme();

export const getPrefs = () => prefs;
export const setPrefs = (patch) => {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable: the preference lasts until the page is closed
  }
  applyTheme();
  listeners.forEach((l) => l());
};
export const usePrefs = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getPrefs);

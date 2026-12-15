import { useSyncExternalStore } from "react";

// Your settings, kept in this browser. Every screen reads them through
// useSettings, so a change shows at once everywhere.
export type Settings = {
  sound: boolean;
  // Dots on the squares the picked-up piece may go to.
  hints: boolean;
  // a-h and 1-8 along the board's edges.
  coordinates: boolean;
  // Pieces slide into place.
  animation: boolean;
  // A pawn that reaches the end becomes a queen without asking.
  autoQueen: boolean;
  // Online: plan your next move while the other player thinks.
  premoves: boolean;
  // A "Did you know?" card with chess facts while you play.
  funFacts: boolean;
};

export const DEFAULTS: Settings = {
  sound: true,
  hints: true,
  coordinates: true,
  animation: true,
  autoQueen: false,
  premoves: true,
  funFacts: true,
};

const KEY = "kc-settings";
const listeners = new Set<() => void>();
let current: Settings = read();

function read(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const merged = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      if (typeof saved[key] === "boolean") merged[key] = saved[key];
    }
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

export function getSettings(): Settings {
  return current;
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  current = { ...current, [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private browsing may refuse storage; the setting still holds for now.
  }
  listeners.forEach((listener) => listener());
}

// For tests: forget saved settings.
export function resetSettings() {
  current = { ...DEFAULTS };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

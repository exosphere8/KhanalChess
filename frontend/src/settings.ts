import { useSyncExternalStore } from "react";

// Your settings, kept in this browser. Every screen reads them through
// useSettings, so a change shows at once everywhere.
// The site's colours (style.css). mc1 is the default.
export const THEMES = [
  { id: "mc1", name: "Midnight Croissant 1", note: "Teal and gold" },
  { id: "mc2", name: "Midnight Croissant 2", note: "Dark, gold and cream" },
  { id: "mc3", name: "Midnight Croissant 3", note: "Night blue, starlight and violet" },
  { id: "mc4", name: "Midnight Croissant 4", note: "Forest green, gold and ivory" },
  { id: "mc5", name: "Midnight Croissant 5", note: "Plum, copper and pearl" },
  { id: "halloween", name: "Halloween", note: "Midnight purple, pumpkins and ghosts" },
  { id: "christmas", name: "Christmas", note: "Pine green, falling snow, Santa and his elves" },
] as const;
export type Theme = (typeof THEMES)[number]["id"];

export type Settings = {
  theme: Theme;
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
  theme: "mc1",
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
      if (key !== "theme" && typeof saved[key] === "boolean") merged[key] = saved[key];
    }
    if (THEMES.some((t) => t.id === saved.theme)) merged.theme = saved.theme as Theme;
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

// Show a theme: style.css keys its colours off data-theme on <html>, and
// the phone's address bar takes the page colour.
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg || "#0B4F5C");
}

// Keep the page in the chosen theme, now and whenever it changes.
export function followTheme() {
  let shown = current.theme;
  applyTheme(shown);
  return subscribe(() => {
    if (current.theme !== shown) {
      shown = current.theme;
      applyTheme(shown);
    }
  });
}

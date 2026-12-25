import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const getHash = () => window.location.hash;

// The part of the address after #, which picks the screen (App.tsx).
export const useHash = () => useSyncExternalStore(subscribe, getHash);

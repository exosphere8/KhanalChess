import { useEffect, useRef } from "react";
import { play, soundFor, type Sound } from "./sound";

// A sound for each move shown one step after the last: a move played, a
// move from the other side, or a step forward through the moves.
export function useMoveSounds(sans: (string | null)[], index: number) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = index;
    if (before === null || index !== before + 1) return;
    const san = sans[index];
    if (san) play(soundFor(san));
  }, [index, sans]);
}

// One sound when a game ends while you watch, not when you open a game
// that was already over.
export function useEndSound(result: Sound | null) {
  const seenPlaying = useRef(false);
  useEffect(() => {
    if (result === null) {
      seenPlaying.current = true;
      return;
    }
    if (!seenPlaying.current) return;
    seenPlaying.current = false;
    // After the last move's own knock.
    const timer = setTimeout(() => play(result), 180);
    return () => clearTimeout(timer);
  }, [result]);
}

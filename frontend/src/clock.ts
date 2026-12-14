import type { GameClock } from "./api";

// A clock's face: minutes and seconds, and tenths in the last ten
// seconds. It rounds up, so 0:00 shows only when the time is really gone.
export function formatClock(ms: number): string {
  const left = Math.max(0, ms);
  const tenths = Math.ceil(left / 100);
  if (tenths < 100) return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  const seconds = Math.ceil(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// A side's time left now: the server's figure, less the time since it
// was sent if that side's clock is running. Counting from when it
// arrived, not the server's time of day, keeps a wrong phone clock from
// mattering.
export function timeLeft(clock: GameClock, color: "white" | "black", since: number): number {
  const ms = clock[color];
  return clock.running === color ? Math.max(0, ms - Math.max(0, since)) : ms;
}

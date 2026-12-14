import type { ReactNode } from "react";
import { formatClock } from "./clock";

type Props = {
  name: string;
  active: boolean;
  // Online games: whether the player is here, and a button beside the name.
  online?: boolean;
  // Timed games: the time left, and whether it is running down.
  clock?: { ms: number; running: boolean };
  children?: ReactNode;
};

// A player above or below the board; gold while it is their move.
export default function PlayerBar({ name, active, online, clock, children }: Props) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {online !== undefined && (
        <span className={online ? "presence on" : "presence"}>{online ? "online" : "away"}</span>
      )}
      {children}
      {active && <span className="player-turn">to move</span>}
      {clock && (
        <span
          role="timer"
          aria-label={`${name}'s clock`}
          className={["player-clock", clock.running && "running", clock.ms < 20_000 && "low"].filter(Boolean).join(" ")}
        >
          {formatClock(clock.ms)}
        </span>
      )}
    </div>
  );
}

import type { ReactNode } from "react";

type Props = {
  name: string;
  active: boolean;
  // Online games: whether the player is here, and a button beside the name.
  online?: boolean;
  children?: ReactNode;
};

// A player above or below the board; gold while it is their move.
export default function PlayerBar({ name, active, online, children }: Props) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {online !== undefined && (
        <span className={online ? "presence on" : "presence"}>{online ? "online" : "away"}</span>
      )}
      {children}
      {active && <span className="player-turn">to move</span>}
    </div>
  );
}

import type { ReactNode } from "react";
import { formatClock } from "./clock";
import type { Color } from "./fen";
import Piece, { type PieceType } from "./Pieces";

type Props = {
  name: string;
  active: boolean;
  // The player's rating, beside the name, when the game is rated.
  rating?: number | null;
  // Online games: whether the player is here, and a button beside the name.
  online?: boolean;
  // Timed games: the time left, and whether it is running down.
  clock?: { ms: number; running: boolean };
  // The pieces this player has taken (of the other colour), and how far
  // ahead in material they are, when they are.
  taken?: { pieces: string[]; color: Color; plus: number };
  children?: ReactNode;
};

// Taken pieces in small rows, like a tray beside the name.
function Taken({ pieces, color, plus }: { pieces: string[]; color: Color; plus: number }) {
  if (!pieces.length && plus <= 0) return null;
  return (
    <span className="taken" aria-label={`Has taken ${pieces.length} ${pieces.length === 1 ? "piece" : "pieces"}${plus > 0 ? `, ${plus} ahead` : ""}`}>
      {pieces.map((type, i) => (
        <span key={i} className={i > 0 && pieces[i - 1] === type ? "taken-piece same" : "taken-piece"} aria-hidden="true">
          <Piece type={type as PieceType} color={color} />
        </span>
      ))}
      {plus > 0 && <span className="taken-plus">+{plus}</span>}
    </span>
  );
}

// A player above or below the board; gold while it is their move.
export default function PlayerBar({ name, active, rating, online, clock, taken, children }: Props) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {rating != null && <span className="player-rating" aria-label={`rating ${rating}`}>({rating})</span>}
      {taken && <Taken {...taken} />}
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

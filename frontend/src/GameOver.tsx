import { useEffect } from "react";

export type GameOverAction = { label: string; onClick: () => void; primary?: boolean };

type Props = {
  // "You won!", "KhanalBot wins", "Draw"
  title: string;
  reason: string;
  // "Rating 1216 (+16)", once the server has it.
  rating?: string;
  tone: "win" | "loss" | "draw";
  actions: GameOverAction[];
  onClose: () => void;
};

// The card that shows when a game ends: who won, how, the new rating,
// and what to do next.
export default function GameOver({ title, reason, rating, tone, actions, onClose }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dialog-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`dialog game-over ${tone}`} role="dialog" aria-modal="true" aria-labelledby="game-over-title">
        <button type="button" className="dialog-close" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <p className="game-over-crown" aria-hidden="true">{tone === "win" ? "♛" : tone === "draw" ? "½" : "♚"}</p>
        <h2 id="game-over-title">{title}</h2>
        <p className="dialog-text">{reason}</p>
        {rating && <p className="game-over-rating">{rating}</p>}
        <div className="game-over-actions">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={action.primary ? "btn btn-gold" : "btn"}
              autoFocus={action.primary}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

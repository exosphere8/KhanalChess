import { useEffect, useState } from "react";

export type SideChoice = "w" | "random" | "b";

const LEVELS = ["Easy", "Medium", "Hard"];
const SIDES: [SideChoice, string][] = [["w", "White"], ["random", "Random"], ["b", "Black"]];

type Props = {
  mode: "bot" | "friend";
  level: number;
  side: SideChoice;
  // A game is under way, so starting again ends it.
  inProgress: boolean;
  // False on the first panel of a visit: there is no game to go back to.
  canCancel: boolean;
  // Games against KhanalBot are rated, so leaving one counts as a loss.
  rated?: boolean;
  onStart: (level: number, side: SideChoice) => void;
  onCancel: () => void;
};

// The panel before every game: against the bot, pick the level and your
// colour; against a friend, just confirm.
export default function NewGame({
  mode,
  level,
  side,
  inProgress,
  canCancel,
  rated = false,
  onStart,
  onCancel,
}: Props) {
  const [chosenLevel, setChosenLevel] = useState(level);
  const [chosenSide, setChosenSide] = useState(side);

  useEffect(() => {
    if (!canCancel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canCancel, onCancel]);

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="new-game-title">
        <h2 id="new-game-title">New game</h2>
        {inProgress && (
          <p className="dialog-warn">
            {rated
              ? "This resigns the game you are playing: it counts as a loss."
              : "This ends the game you are playing."}
          </p>
        )}

        {mode === "bot" ? (
          <>
            <p className="dialog-label">KhanalBot's level</p>
            <div className="segmented" role="group" aria-label="Bot level">
              {LEVELS.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={chosenLevel === i + 1}
                  onClick={() => setChosenLevel(i + 1)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="dialog-label">Play as</p>
            <div className="segmented" role="group" aria-label="Play as">
              {SIDES.map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={chosenSide === value}
                  onClick={() => setChosenSide(value)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="dialog-text">
              Rated: KhanalBot plays at 800, 1200 or 1600, and every result moves your rating.
            </p>
          </>
        ) : (
          <p className="dialog-text">Two players, one device. White moves first.</p>
        )}

        <div className="dialog-actions">
          {canCancel ? (
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          ) : (
            <a className="btn" href="#">Back to menu</a>
          )}
          <button
            type="button"
            className="btn btn-gold"
            autoFocus
            onClick={() => onStart(chosenLevel, chosenSide)}
          >
            Start game
          </button>
        </div>
      </div>
    </div>
  );
}

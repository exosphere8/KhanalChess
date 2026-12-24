import { useLayoutEffect } from "react";

type Props = {
  // The position shown and the last one, counted in moves from the start.
  index: number;
  last: number;
  onGo: (index: number) => void;
  // With these, a Play button plays the moves one by one (a game review).
  playing?: boolean;
  onPlay?: () => void;
};

// First, back, forward and latest, under the board, and Play in a review.
// The arrow keys do the same (Home and End too), and the space bar plays
// or pauses, unless you are typing.
export default function MoveNav({ index, last, onGo, playing, onPlay }: Props) {
  // A layout effect, so the listener knows the new position the moment it
  // is drawn: a key pressed just after a game loads (End, say) must already
  // see all of its moves, not the empty board from before.
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === " " && onPlay) {
        // On a button the space bar already presses it.
        if (target instanceof Element && target.closest("button, a")) return;
        event.preventDefault();
        onPlay();
        return;
      }
      let next: number | null = null;
      if (event.key === "ArrowLeft") next = index - 1;
      else if (event.key === "ArrowRight") next = index + 1;
      else if (event.key === "ArrowUp" || event.key === "Home") next = 0;
      else if (event.key === "ArrowDown" || event.key === "End") next = last;
      if (next === null) return;
      event.preventDefault();
      onGo(Math.max(0, Math.min(last, next)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, onGo, onPlay]);

  const button = (label: string, to: number, path: string, disabled: boolean) => (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={() => onGo(to)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
    </button>
  );
  const playLabel = playing ? "Pause" : index >= last ? "Play from the start" : "Play the moves";
  return (
    <nav className="move-nav" aria-label="Go through the moves">
      {button("First position", 0, "M6 5v14M18 5l-8 7 8 7", index === 0)}
      {button("Back one move", index - 1, "M15 5l-7 7 7 7", index === 0)}
      {onPlay && (
        <button
          type="button"
          className={playing ? "play playing" : "play"}
          aria-label={playLabel}
          title={playLabel}
          disabled={last === 0}
          onClick={onPlay}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={playing ? "M8 5v14M16 5v14" : "M7 4.5v15l12-7.5z"} />
          </svg>
        </button>
      )}
      {button("Forward one move", index + 1, "M9 5l7 7-7 7", index >= last)}
      {button("Latest position", last, "M18 5v14M6 5l8 7-8 7", index >= last)}
    </nav>
  );
}

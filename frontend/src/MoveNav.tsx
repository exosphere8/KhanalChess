import { useEffect } from "react";

type Props = {
  // The position shown and the last one, counted in moves from the start.
  index: number;
  last: number;
  onGo: (index: number) => void;
};

// First, back, forward and latest, under the board. The arrow keys do the
// same (Home and End too), unless you are typing.
export default function MoveNav({ index, last, onGo }: Props) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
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
  }, [index, last, onGo]);

  const button = (label: string, to: number, path: string, disabled: boolean) => (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={() => onGo(to)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
    </button>
  );
  return (
    <nav className="move-nav" aria-label="Go through the moves">
      {button("First position", 0, "M6 5v14M18 5l-8 7 8 7", index === 0)}
      {button("Back one move", index - 1, "M15 5l-7 7 7 7", index === 0)}
      {button("Forward one move", index + 1, "M9 5l7 7-7 7", index >= last)}
      {button("Latest position", last, "M18 5v14M6 5l8 7-8 7", index >= last)}
    </nav>
  );
}

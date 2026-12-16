import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  moves: string[];
  // The move whose position the board shows (0 is the first move, -1 the
  // start); the last move when left out.
  current?: number;
  // Lets the player click a move to see the board after it.
  onPick?: (index: number) => void;
  // A badge after a move, such as its grade in a game report, and words
  // for it ("mistake") in the move's label.
  marks?: (ReactNode | null)[];
  markNames?: (string | null)[];
};

// The moves so far in pairs, "1. e4 e5", scrolled to the one shown.
export default function MoveList({ moves, current = moves.length - 1, onPick, marks, markNames }: Props) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const shown = el.querySelector<HTMLElement>(".move.current");
    // Scroll the list itself, never the page, to the move shown.
    if (shown && current < moves.length - 1) {
      el.scrollLeft = Math.max(0, shown.offsetLeft - el.clientWidth / 2);
      el.scrollTop = Math.max(0, shown.offsetTop - el.clientHeight / 2);
    } else {
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = el.scrollWidth;
    }
  }, [moves.length, current]);

  const rows: [string, string | undefined][] = [];
  for (let i = 0; i < moves.length; i += 2) rows.push([moves[i], moves[i + 1]]);

  const move = (san: string, index: number) => {
    const className = index === current ? "move current" : "move";
    return onPick ? (
      <button
        type="button"
        className={className}
        aria-label={`${Math.floor(index / 2) + 1}${index % 2 ? "..." : "."} ${san}${markNames?.[index] ? `, ${markNames[index]}` : ""}`}
        aria-current={index === current || undefined}
        onClick={() => onPick(index)}
      >
        {san}
        {marks?.[index]}
      </button>
    ) : (
      <span className={className}>{san}</span>
    );
  };

  return (
    <section className="panel moves-panel" aria-label="Moves">
      <h2 className="panel-title">Moves</h2>
      {rows.length === 0 ? (
        <p className="panel-empty">No moves yet.</p>
      ) : (
        <ol className="moves" ref={list}>
          {rows.map(([white, black], row) => (
            <li key={row}>
              <span className="move-no">{row + 1}.</span>
              {move(white, row * 2)}
              {black && move(black, row * 2 + 1)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

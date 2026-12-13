import { useEffect, useRef } from "react";

// The moves so far in pairs, "1. e4 e5", scrolled to the newest.
export default function MoveList({ moves }: { moves: string[] }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = el.scrollWidth;
    }
  }, [moves.length]);

  const rows: [string, string | undefined][] = [];
  for (let i = 0; i < moves.length; i += 2) rows.push([moves[i], moves[i + 1]]);
  const last = moves.length - 1;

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
              <span className={row * 2 === last ? "move current" : "move"}>{white}</span>
              {black && <span className={row * 2 + 1 === last ? "move current" : "move"}>{black}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

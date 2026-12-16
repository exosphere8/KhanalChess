import type { MouseEvent } from "react";
import type { Grade } from "./report";

// Moves worth a dot on the graph.
const DOTS: Grade[] = ["brilliant", "great", "mistake", "miss", "blunder"];

// White's chances over the game: the light part is White's share, the
// dark part Black's. Dots mark the big moments; click to go there.
export default function EvalGraph({
  white,
  grades,
  current,
  onPick,
}: {
  // White's chance, 0 to 100, in every position from the start.
  white: number[];
  grades: Grade[];
  // The position shown, or null when it is not in the game.
  current: number | null;
  onPick: (position: number) => void;
}) {
  const last = Math.max(1, white.length - 1);
  const x = (i: number) => (i / last) * 100;
  const y = (chance: number) => 100 - chance;
  const curve = white.map((c, i) => `${x(i).toFixed(2)},${y(c).toFixed(2)}`).join(" L");
  const area = `M0,100 L${curve} L100,100 Z`;

  function pick(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    onPick(Math.max(0, Math.min(last, Math.round(ratio * last))));
  }

  return (
    <svg className="eval-graph" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="How the game went: White's winning chances, move by move" onClick={pick}>
      <rect className="eval-graph-black" x="0" y="0" width="100" height="100" />
      <path className="eval-graph-white" d={area} />
      <line className="eval-graph-middle" x1="0" y1="50" x2="100" y2="50" vectorEffect="non-scaling-stroke" />
      {current !== null && (
        <line className="eval-graph-now" x1={x(current)} y1="0" x2={x(current)} y2="100" vectorEffect="non-scaling-stroke" />
      )}
      {grades.map((grade, move) =>
        DOTS.includes(grade) ? (
          <line
            key={move}
            className={`eval-graph-dot dot-${grade}`}
            x1={x(move + 1)}
            y1={y(white[move + 1])}
            x2={x(move + 1)}
            y2={y(white[move + 1])}
            vectorEffect="non-scaling-stroke"
          />
        ) : null,
      )}
    </svg>
  );
}

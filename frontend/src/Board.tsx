import { colorOf, squareName, type Squares } from "./fen";

const GLYPHS: Record<string, string> = {
  k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟",
};
const NAMES: Record<string, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};

type BoardProps = {
  squares: Squares;
  selected: number | null;
  lastMove: [number, number] | null;
  disabled: boolean;
  onSquare: (index: number) => void;
};

export default function Board({ squares, selected, lastMove, disabled, onSquare }: BoardProps) {
  return (
    <div className="board" role="grid" aria-label="Chess board">
      {squares.map((piece, index) => {
        const dark = (Math.floor(index / 8) + index) % 2 === 1;
        const color = colorOf(piece);
        const classes = ["square", dark ? "dark" : "light"];
        if (index === selected) classes.push("selected");
        if (lastMove?.includes(index)) classes.push("last");
        const label = color
          ? `${squareName(index)}, ${color === "w" ? "white" : "black"} ${NAMES[piece.toLowerCase()]}`
          : squareName(index);
        return (
          <button
            key={index}
            type="button"
            className={classes.join(" ")}
            aria-label={label}
            aria-pressed={index === selected}
            disabled={disabled}
            onClick={() => onSquare(index)}
          >
            {color && (
              <span className={`piece ${color === "w" ? "white" : "black"}`} aria-hidden="true">
                {GLYPHS[piece.toLowerCase()]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

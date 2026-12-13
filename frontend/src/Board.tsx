import { colorOf, squareName, type Squares } from "./fen";
import Piece, { PieceDefs, type PieceType } from "./Pieces";

const NAMES: Record<string, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};

type BoardProps = {
  squares: Squares;
  selected: number | null;
  lastMove: [number, number] | null;
  flipped: boolean;
  disabled: boolean;
  onSquare: (index: number) => void;
};

export default function Board({ squares, selected, lastMove, flipped, disabled, onSquare }: BoardProps) {
  return (
    <div className="board" role="grid" aria-label="Chess board">
      <PieceDefs />
      {squares.map((_, position) => {
        // position is where the square is drawn; index is the square itself.
        const index = flipped ? 63 - position : position;
        const piece = squares[index];
        const dark = (Math.floor(index / 8) + index) % 2 === 1;
        const color = colorOf(piece);
        const name = squareName(index);
        const classes = ["square", dark ? "dark" : "light"];
        if (index === selected) classes.push("selected");
        if (lastMove?.includes(index)) classes.push("last");
        const label = color
          ? `${name}, ${color === "w" ? "white" : "black"} ${NAMES[piece.toLowerCase()]}`
          : name;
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
            {position % 8 === 0 && <span className="coord rank" aria-hidden="true">{name[1]}</span>}
            {position >= 56 && <span className="coord file" aria-hidden="true">{name[0]}</span>}
            {color && <Piece type={piece.toLowerCase() as PieceType} color={color} />}
          </button>
        );
      })}
    </div>
  );
}

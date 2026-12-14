import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { colorOf, squareName, type Squares } from "./fen";
import Piece, { PieceDefs, type PieceType } from "./Pieces";

const NAMES: Record<string, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};

// A move to slide on screen: from and to as board indexes.
export type Glide = { from: number; to: number };

type BoardProps = {
  squares: Squares;
  selected: number | null;
  lastMove: [number, number] | null;
  // Where the selected piece may go, and which of those are captures.
  targets: Set<number>;
  // The king's square when the side to move is in check.
  check: number | null;
  // Pieces that should slide into place, and a key that changes per move.
  glides: Glide[];
  moveKey: number;
  flipped: boolean;
  disabled: boolean;
  // Squares whose piece the player may pick up and drag.
  canDrag: (index: number) => boolean;
  onSquare: (index: number) => void;
  // A drag has started on this square: select its piece.
  onPick: (index: number) => void;
  onDrop: (from: number, to: number) => void;
};

// How far the pointer must travel before a press becomes a drag.
const DRAG_START = 5;

export default function Board(props: BoardProps) {
  const { squares, selected, lastMove, targets, check, glides, moveKey, flipped, disabled } = props;
  const board = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const press = useRef<{ index: number; x: number; y: number; dragging: boolean } | null>(null);
  const skipClick = useRef(false);
  const pointer = useRef({ x: 0, y: 0 });
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  // Row and column on screen, so slides and drags follow a flipped board.
  const screen = (index: number) => {
    const position = flipped ? 63 - index : index;
    return { row: Math.floor(position / 8), col: position % 8 };
  };

  function moveGhost(x: number, y: number) {
    const rect = board.current!.getBoundingClientRect();
    const size = rect.width / 8;
    ghost.current!.style.transform = `translate3d(${x - rect.left - size / 2}px, ${y - rect.top - size / 2}px, 0)`;
  }

  // The ghost piece appears under the pointer on the first frame of a drag.
  useLayoutEffect(() => {
    if (dragFrom !== null && ghost.current) moveGhost(pointer.current.x, pointer.current.y);
  }, [dragFrom]);

  function onPointerDown(event: PointerEvent, index: number) {
    // A new press: a click left over from the last drag no longer counts.
    skipClick.current = false;
    if (disabled || event.button !== 0 || !props.canDrag(index)) return;
    press.current = { index, x: event.clientX, y: event.clientY, dragging: false };
  }

  function onPointerMove(event: PointerEvent) {
    const p = press.current;
    if (!p) return;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (!p.dragging) {
      if (Math.hypot(event.clientX - p.x, event.clientY - p.y) < DRAG_START) return;
      p.dragging = true;
      board.current!.setPointerCapture(event.pointerId);
      setDragFrom(p.index);
      props.onPick(p.index);
    }
    if (ghost.current) moveGhost(event.clientX, event.clientY);
  }

  function onPointerUp(event: PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p?.dragging) return;
    skipClick.current = true;
    setDragFrom(null);
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-index]");
    const to = target ? Number(target.dataset.index) : -1;
    if (to >= 0 && to !== p.index) props.onDrop(p.index, to);
  }

  function onClick(index: number) {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    props.onSquare(index);
  }

  const dragPiece = dragFrom !== null ? squares[dragFrom] : "";

  return (
    <div
      ref={board}
      className={dragFrom !== null ? "board dragging" : "board"}
      role="grid"
      aria-label="Chess board"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        press.current = null;
        setDragFrom(null);
      }}
    >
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
        if (index === check) classes.push("check");
        const label = color
          ? `${name}, ${color === "w" ? "white" : "black"} ${NAMES[piece.toLowerCase()]}`
          : name;

        // A piece that just arrived starts where it came from and slides in.
        const glide = glides.find((g) => g.to === index);
        let style: Record<string, string> | undefined;
        if (glide) {
          const a = screen(glide.from);
          const b = screen(glide.to);
          style = { "--dx": `${(a.col - b.col) * 100}%`, "--dy": `${(a.row - b.row) * 100}%` };
        }

        return (
          <button
            key={index}
            type="button"
            data-index={index}
            className={classes.join(" ")}
            aria-label={label}
            aria-pressed={index === selected}
            disabled={disabled}
            onClick={() => onClick(index)}
            onPointerDown={(event) => onPointerDown(event, index)}
          >
            {position % 8 === 0 && <span className="coord rank" aria-hidden="true">{name[1]}</span>}
            {position >= 56 && <span className="coord file" aria-hidden="true">{name[0]}</span>}
            {color && index !== dragFrom && (
              <span
                key={glide ? `${moveKey}` : "still"}
                className={glide ? "piece-wrap glide" : "piece-wrap"}
                style={style}
              >
                <Piece type={piece.toLowerCase() as PieceType} color={color} />
              </span>
            )}
            {targets.has(index) && (
              <span className={color ? "hint capture" : "hint"} aria-hidden="true" />
            )}
          </button>
        );
      })}
      {dragFrom !== null && colorOf(dragPiece) && (
        <div ref={ghost} className="drag-ghost" aria-hidden="true">
          <Piece type={dragPiece.toLowerCase() as PieceType} color={colorOf(dragPiece)!} />
        </div>
      )}
    </div>
  );
}

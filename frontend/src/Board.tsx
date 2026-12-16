import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { colorOf, squareName, type Squares } from "./fen";
import Piece, { PieceDefs, type PieceType } from "./Pieces";
import { useSettings } from "./settings";

const NAMES: Record<string, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};

// A move to slide on screen: from and to as board indexes.
export type Glide = { from: number; to: number };

// An arrow drawn on the board, from one square to another.
export type Arrow = { from: number; to: number };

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
  // A move planned for when it is your turn, shown in its own colour.
  premove?: [number, number] | null;
  // Squares to point out, as a puzzle hint does.
  marked?: number[];
  // Arrows the game draws, such as a suggested move.
  arrows?: Arrow[];
  // A badge in the corner of a square, such as a move's grade.
  badge?: { square: number; node: ReactNode } | null;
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
  const { squares, selected, lastMove, targets, check, moveKey, flipped, disabled } = props;
  const settings = useSettings();
  const glides = settings.animation ? props.glides : [];
  // Your own notes on the board: right-click a square to ring it, or
  // right-drag from one square to another to draw an arrow. A left click,
  // or the next move, clears them.
  const [rings, setRings] = useState<number[]>([]);
  const [drawn, setDrawn] = useState<Arrow[]>([]);
  const [noteKey, setNoteKey] = useState(moveKey);
  const rightFrom = useRef<number | null>(null);
  if (noteKey !== moveKey) {
    setNoteKey(moveKey);
    setRings([]);
    setDrawn([]);
  }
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

  function squareAt(x: number, y: number): number {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-index]");
    return target ? Number(target.dataset.index) : -1;
  }

  function onRightUp(event: PointerEvent) {
    const from = rightFrom.current;
    rightFrom.current = null;
    if (from === null) return;
    const to = squareAt(event.clientX, event.clientY);
    if (to < 0) return;
    if (to === from) {
      setRings((list) => (list.includes(to) ? list.filter((i) => i !== to) : [...list, to]));
    } else {
      setDrawn((list) =>
        list.some((a) => a.from === from && a.to === to)
          ? list.filter((a) => !(a.from === from && a.to === to))
          : [...list, { from, to }],
      );
    }
  }

  function onPointerDown(event: PointerEvent, index: number) {
    if (event.button === 2) {
      rightFrom.current = index;
      return;
    }
    if (event.button === 0 && (rings.length || drawn.length)) {
      setRings([]);
      setDrawn([]);
    }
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
    if (event.button === 2) {
      onRightUp(event);
      return;
    }
    const p = press.current;
    press.current = null;
    if (!p?.dragging) return;
    skipClick.current = true;
    setDragFrom(null);
    const to = squareAt(event.clientX, event.clientY);
    if (to >= 0 && to !== p.index) props.onDrop(p.index, to);
  }

  function onClick(index: number) {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    if (disabled) return;
    props.onSquare(index);
  }

  // Square centres in a 0-8 grid, for the arrows.
  const centre = (index: number) => {
    const { row, col } = screen(index);
    return { x: col + 0.5, y: row + 0.5 };
  };
  const arrows = [
    ...(props.arrows ?? []).map((a) => ({ ...a, kind: "game" })),
    ...drawn.map((a) => ({ ...a, kind: "mine" })),
  ];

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
        rightFrom.current = null;
        setDragFrom(null);
      }}
      onContextMenu={(event) => event.preventDefault()}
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
        if (props.premove?.includes(index)) classes.push("premove");
        if (props.marked?.includes(index)) classes.push("marked");
        if (rings.includes(index)) classes.push("ringed");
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
            aria-disabled={disabled || undefined}
            onClick={() => onClick(index)}
            onPointerDown={(event) => onPointerDown(event, index)}
          >
            {settings.coordinates && position % 8 === 0 && (
              <span className="coord rank" aria-hidden="true">{name[1]}</span>
            )}
            {settings.coordinates && position >= 56 && (
              <span className="coord file" aria-hidden="true">{name[0]}</span>
            )}
            {color && index !== dragFrom && (
              <span
                key={glide ? `${moveKey}` : "still"}
                className={glide ? "piece-wrap glide" : "piece-wrap"}
                style={style}
              >
                <Piece type={piece.toLowerCase() as PieceType} color={color} />
              </span>
            )}
            {props.badge?.square === index && <span className="square-badge">{props.badge.node}</span>}
            {settings.hints && targets.has(index) && (
              <span className={color ? "hint capture" : "hint"} aria-hidden="true" />
            )}
          </button>
        );
      })}
      {arrows.length > 0 && (
        <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
          <defs>
            <marker id="kc-arrow-mine" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto">
              <path d="M0 0L10 5L0 10Z" className="arrow-head mine" />
            </marker>
            <marker id="kc-arrow-game" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto">
              <path d="M0 0L10 5L0 10Z" className="arrow-head game" />
            </marker>
          </defs>
          {arrows.map((arrow) => {
            const a = centre(arrow.from);
            const b = centre(arrow.to);
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            // Stop short so the head sits inside the target square.
            const end = { x: b.x - ((b.x - a.x) / length) * 0.38, y: b.y - ((b.y - a.y) / length) * 0.38 };
            return (
              <line
                key={`${arrow.kind}-${arrow.from}-${arrow.to}`}
                className={`arrow ${arrow.kind}`}
                x1={a.x}
                y1={a.y}
                x2={end.x}
                y2={end.y}
                markerEnd={`url(#kc-arrow-${arrow.kind})`}
              />
            );
          })}
        </svg>
      )}
      {dragFrom !== null && colorOf(dragPiece) && (
        <div ref={ghost} className="drag-ghost" aria-hidden="true">
          <Piece type={dragPiece.toLowerCase() as PieceType} color={colorOf(dragPiece)!} />
        </div>
      )}
    </div>
  );
}

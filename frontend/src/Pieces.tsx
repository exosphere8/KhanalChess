// The KhanalChess piece set: flat shapes in the style of the bishop logo,
// drawn as SVG so every browser shows the same pieces (font chess symbols
// turn into emoji on some systems). Each piece sits on a 45x45 grid.
import type { ReactNode } from "react";
import type { Color } from "./fen";

export type PieceType = "k" | "q" | "r" | "b" | "n" | "p";

// Slim Staunton-like proportions: narrow bodies on a small base, so the
// pieces sit lightly on their squares.
const BASE = <rect x="13.5" y="34" width="18" height="4" rx="1.6" />;

const SHAPES: Record<PieceType, (detail: string) => ReactNode> = {
  p: () => (
    <>
      <circle cx="22.5" cy="14" r="4" />
      <rect x="18.7" y="18.4" width="7.6" height="2.2" rx="1.1" />
      <path d="M19.8 20.6c0 5.2-1.6 8.5-3.8 13.4h13c-2.2-4.9-3.8-8.2-3.8-13.4z" />
      {BASE}
    </>
  ),
  r: () => (
    <>
      <path d="M15.5 9.5h3v2.6h2.6V9.5h2.8v2.6h2.6V9.5h3v6h-14z" />
      <path d="M16.5 15.5h12l-1.2 2.4h-9.6z" />
      <rect x="18" y="17.9" width="9" height="11.4" />
      <path d="M17.2 29.3h10.6l1.4 4.7h-13.4z" />
      {BASE}
    </>
  ),
  n: (detail) => (
    <>
      <path d="M17 34c0-5.8 2.2-8.8 5-11.2-2 .5-3.7 1.4-5.3 2.8l-1.9-2.8c1.6-4 4.2-7.8 8.2-9.6l.6-3.2 2.4 2.7c4.6 1.2 7 6.2 7 11.8 0 3.6-.8 6.4-1.7 9.5z" />
      <circle cx="22.3" cy="15.4" r="1.1" fill={detail} stroke="none" />
      {BASE}
    </>
  ),
  b: (detail) => (
    <>
      <circle cx="22.5" cy="8" r="2.1" />
      <path d="M22.5 10.2c4.3 3.1 6.6 7 6.6 10.2s-2.8 5.6-6.6 6.1c-3.8-.5-6.6-2.9-6.6-6.1s2.3-7.1 6.6-10.2z" />
      <path d="M24.8 15.2 21.2 19.6" stroke={detail} strokeWidth="1.6" />
      <rect x="18" y="26.6" width="9" height="2.2" rx="1.1" />
      <path d="M19.4 28.8h6.2l1.8 5.2h-9.8z" />
      {BASE}
    </>
  ),
  q: () => (
    <>
      {[[14, 13.2], [18.3, 11], [22.5, 10.2], [26.7, 11], [31, 13.2]].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="1.5" />
      ))}
      <path d="M14 14.8l2.9 9.2 1.6-11.2 2.3 10.4 1.7-11.4 1.7 11.4 2.3-10.4 1.6 11.2 2.9-9.2-2.2 13h-12.6z" />
      <rect x="16.2" y="27.8" width="12.6" height="2.2" rx="1.1" />
      <path d="M17 30h11l1.4 4h-13.8z" />
      {BASE}
    </>
  ),
  k: () => (
    <>
      <path d="M21.5 4.5h2v2.4h2.4v2h-2.4V12.6h-2V8.9h-2.4v-2h2.4z" />
      <path d="M22.5 12.6c-4.4 0-8.2 2.2-8.2 6.4 0 3.4 2 5.9 2.8 8.6h10.8c.8-2.7 2.8-5.2 2.8-8.6 0-4.2-3.8-6.4-8.2-6.4z" />
      <rect x="17" y="27.6" width="11" height="2.2" rx="1.1" />
      <path d="M17.6 29.8h9.8l1.4 4.2h-12.6z" />
      {BASE}
    </>
  ),
};

// In Teal & Gold, white is gold and black is diamond silver, from the gold
// bike and the diamond unicorn on exosphere8.github.io/nischalkh-site. Each
// theme sets its own piece colours (style.css).
const COLORS: Record<Color, { fill: string; stroke: string; detail: string }> = {
  w: { fill: "url(#kc-gold)", stroke: "var(--piece-w-line)", detail: "var(--piece-w-detail)" },
  b: { fill: "url(#kc-diamond)", stroke: "var(--piece-b-line)", detail: "var(--piece-b-detail)" },
};

// The two gradients, drawn once per board and shared by every piece.
export function PieceDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="kc-gold" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "var(--piece-w-hi)" }} />
          <stop offset="0.45" style={{ stopColor: "var(--piece-w-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--piece-w-lo)" }} />
        </linearGradient>
        <linearGradient id="kc-diamond" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "var(--piece-b-hi)" }} />
          <stop offset="0.45" style={{ stopColor: "var(--piece-b-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--piece-b-lo)" }} />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Piece({ type, color }: { type: PieceType; color: Color }) {
  const { fill, stroke, detail } = COLORS[color];
  return (
    <svg className="piece" viewBox="0 0 45 45" aria-hidden="true" focusable="false">
      <g fill={fill} stroke={stroke} strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round">
        {SHAPES[type](detail)}
      </g>
    </svg>
  );
}

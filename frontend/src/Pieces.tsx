// The KhanalChess piece set: flat shapes in the style of the bishop logo,
// drawn as SVG so every browser shows the same pieces (font chess symbols
// turn into emoji on some systems). Each piece sits on a 45x45 grid.
import type { ReactNode } from "react";
import type { Color } from "./fen";

export type PieceType = "k" | "q" | "r" | "b" | "n" | "p";

const BASE = <rect x="10.5" y="33.5" width="24" height="5" rx="2" />;

const SHAPES: Record<PieceType, (detail: string) => ReactNode> = {
  p: () => (
    <>
      <circle cx="22.5" cy="13" r="5" />
      <rect x="17" y="18.5" width="11" height="3" rx="1.5" />
      <path d="M18.5 21.5c0 5.5-2.5 8.5-5 12h18c-2.5-3.5-5-6.5-5-12z" />
      {BASE}
    </>
  ),
  r: () => (
    <>
      <path d="M12 9h4.5v3.5H20V9h5v3.5h3.5V9H33v7H12z" />
      <path d="M14 16h17l-1.5 3h-14z" />
      <rect x="16" y="19" width="13" height="11" />
      <path d="M15.5 30h14l2 3.5h-18z" />
      {BASE}
    </>
  ),
  n: (detail) => (
    <>
      <path d="M14 33.5c0-6.5 3-9.5 6-12-2.5.5-4.5 1.5-6.5 3L11 21.5c2-4.5 5-9 10-11l.5-3.5 3 3c5.5 1 8.5 6.5 8.5 13 0 4-1 7-2 10.5z" />
      <circle cx="20" cy="15" r="1.3" fill={detail} stroke="none" />
      {BASE}
    </>
  ),
  b: (detail) => (
    <>
      <circle cx="22.5" cy="7.5" r="2.5" />
      <path d="M22.5 10c5.5 3.5 8.5 8 8.5 11.5S27.5 27.5 22.5 28C17.5 27.5 14 25 14 21.5S17 13.5 22.5 10z" />
      <path d="M25.5 15 21 20.5" stroke={detail} strokeWidth="2" />
      <rect x="16.5" y="28" width="12" height="2.5" rx="1.2" />
      <path d="M18.5 30.5h8l1.5 3h-11z" />
      {BASE}
    </>
  ),
  q: () => (
    <>
      {[[11, 13], [16.75, 10.5], [22.5, 9.5], [28.25, 10.5], [34, 13]].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="1.9" />
      ))}
      <path d="M11 15l3.5 10 2.25-12.5 2.75 11.5 3-12.5 3 12.5 2.75-11.5L30.5 25 34 15l-2.5 14h-18z" />
      <rect x="13" y="29" width="19" height="2.5" rx="1.2" />
      <path d="M14 31.5h17l1 2h-19z" />
      {BASE}
    </>
  ),
  k: () => (
    <>
      <path d="M21.25 4h2.5v2.75h2.75v2.5h-2.75V12.5h-2.5V9.25H18.5v-2.5h2.75z" />
      <path d="M22.5 12.5c-5.5 0-10.5 2.5-10.5 7.5 0 4 2.5 7 3.5 9h14c1-2 3.5-5 3.5-9 0-5-5-7.5-10.5-7.5z" />
      <rect x="14.5" y="29" width="16" height="2.5" rx="1.2" />
      <path d="M15 31.5h15l1 2H14z" />
      {BASE}
    </>
  ),
};

// White is gold and black is diamond silver, from the gold bike and the
// diamond unicorn on exosphere8.github.io/nischalkh-site.
const COLORS: Record<Color, { fill: string; stroke: string; detail: string }> = {
  w: { fill: "url(#kc-gold)", stroke: "#5E3D10", detail: "#5E3D10" },
  b: { fill: "url(#kc-diamond)", stroke: "#06323C", detail: "#0E5C6A" },
};

// The two gradients, drawn once per board and shared by every piece.
export function PieceDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="kc-gold" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#FFE7B0" />
          <stop offset="0.45" stopColor="#F4B03E" />
          <stop offset="1" stopColor="#A8701C" />
        </linearGradient>
        <linearGradient id="kc-diamond" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.45" stopColor="#CFEFFF" />
          <stop offset="1" stopColor="#8BA9B5" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Piece({ type, color }: { type: PieceType; color: Color }) {
  const { fill, stroke, detail } = COLORS[color];
  return (
    <svg className="piece" viewBox="0 0 45 45" aria-hidden="true" focusable="false">
      <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
        {SHAPES[type](detail)}
      </g>
    </svg>
  );
}

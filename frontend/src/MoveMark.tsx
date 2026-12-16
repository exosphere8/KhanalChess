import type { ReactNode } from "react";
import { GRADE_NAMES, type Grade } from "./report";

// A move's grade as a small coloured badge: the usual chess signs (!!, !,
// ?!, ?, ??) or a little drawing, so no font has to have the symbol.
const SIGNS: Record<Grade, ReactNode> = {
  brilliant: "!!",
  great: "!",
  best: <path className="fill" d="M8 2.2l1.75 3.55 3.9.57-2.83 2.76.67 3.9L8 11.14 4.51 12.98l.67-3.9L2.35 6.32l3.9-.57z" />,
  excellent: <path d="M4 8.4l2.6 2.6 5.4-6" />,
  good: <path d="M4.5 8.6l2.4 2.3 4.6-5.2" />,
  book: <path d="M3 4.2c1.9-.7 3.6-.5 5 .7 1.4-1.2 3.1-1.4 5-.7v7.9c-1.9-.7-3.6-.5-5 .7-1.4-1.2-3.1-1.4-5-.7zM8 4.9v7.9" />,
  inaccuracy: "?!",
  mistake: "?",
  miss: <path d="M5 5l6 6M11 5l-6 6" />,
  blunder: "??",
};

export default function MoveMark({ grade }: { grade: Grade }) {
  const sign = SIGNS[grade];
  return (
    <span className={`mark mark-${grade}`} role="img" aria-label={GRADE_NAMES[grade]} title={GRADE_NAMES[grade]}>
      {typeof sign === "string" ? sign : <svg viewBox="0 0 16 16" aria-hidden="true">{sign}</svg>}
    </span>
  );
}

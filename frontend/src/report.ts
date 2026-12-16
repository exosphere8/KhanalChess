// Game reports: the engine's view of every position, turned into winning
// chances, a grade for every move and an accuracy for each player. The
// server keeps only the engine's view (View), so the grading can improve
// without analysing games again.
import { Chess, type Square } from "chess.js";
import type { Color } from "./fen";

// The engine's view of one position, from White's side: a score in
// centipawns or moves to mate (positive when White mates), the best move,
// and the second best move's score. All null when the game is over there.
export type View = {
  cp: number | null;
  mate: number | null;
  best: string | null;
  cp2: number | null;
  mate2: number | null;
};

export type ReportData = { engine: string; depth: number; positions: View[] };

export type Grade =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "book"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder";

export const GRADES: Grade[] = [
  "brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder",
];

export const GRADE_NAMES: Record<Grade, string> = {
  brilliant: "Brilliant",
  great: "Great",
  best: "Best",
  excellent: "Excellent",
  good: "Good",
  book: "Book",
  inaccuracy: "Inaccuracy",
  mistake: "Mistake",
  miss: "Miss",
  blunder: "Blunder",
};

// A score's chance of winning for White, 0 to 100: Lichess's curve, where
// +1.0 is about 59% and +3.0 about 75%.
export function chanceOf(cp: number | null, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 100 : 0;
  const capped = Math.max(-1000, Math.min(1000, cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
}

// How a finished position ended, read from the board.
function ending(fen: string): "mate" | "draw" | null {
  const board = new Chess(fen);
  if (board.isCheckmate()) return "mate";
  if (board.isStalemate() || board.isInsufficientMaterial() || board.isDrawByFiftyMoves()) return "draw";
  return null;
}

// White's chance in each position.
export function chances(fens: string[], views: View[]): number[] {
  return fens.map((fen, i) => {
    const end = ending(fen);
    if (end === "mate") return fen.split(" ")[1] === "w" ? 0 : 100;
    if (end === "draw") return 50;
    return chanceOf(views[i]?.cp ?? null, views[i]?.mate ?? null);
  });
}

// Lichess's accuracy of one move from the mover's chances before and after.
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, raw));
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Does the move give material away on purpose? The piece moved can be
// taken, and what it gets back is worth at least two pawns less.
export function isSacrifice(fen: string, uci: string): boolean {
  const board = new Chess(fen);
  let move;
  try {
    move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return false;
  }
  const worth = VALUES[move.promotion ?? move.piece];
  const gained = move.captured ? VALUES[move.captured] : 0;
  const takers = board.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
  if (worth < 2 || takers.length === 0) return false;
  const cheapest = takers.reduce((low, m) => (VALUES[m.piece] < VALUES[low.piece] ? m : low));
  board.move(cheapest.san);
  const back = board.moves({ verbose: true }).some((m) => m.to === (move.to as Square) && m.captured);
  const net = gained - worth + (back ? VALUES[cheapest.piece] : 0);
  return net <= -2;
}

export type Graded = {
  grade: Grade;
  // Mover's chance before and after, 0 to 100.
  before: number;
  after: number;
  accuracy: number;
  // The engine's best move here, when another move was played.
  best: string | null;
};

// Grades every move of a game. fens holds the start and the position after
// each move; book tells whether a position is a named opening.
export function gradeMoves(fens: string[], moves: string[], views: View[], book: (fen: string) => boolean): Graded[] {
  const white = chances(fens, views);
  const graded: Graded[] = [];
  let inBook = true;
  for (let i = 0; i < moves.length; i++) {
    const mover: Color = fens[i].split(" ")[1] as Color;
    const mine = (c: number) => (mover === "w" ? c : 100 - c);
    const before = mine(white[i]);
    const after = mine(white[i + 1]);
    const loss = Math.max(0, before - after);
    const view = views[i];
    const played = moves[i];
    const isBest = view?.best === played;
    inBook = inBook && i < 30 && book(fens[i + 1]);

    let grade: Grade;
    if (inBook) grade = "book";
    else if (isBest) grade = "best";
    else if (loss < 2) grade = "excellent";
    else if (loss < 5) grade = "good";
    else if (loss < 10) grade = "inaccuracy";
    else if (loss < 20) grade = "mistake";
    else grade = "blunder";

    if (!inBook) {
      // The second best move's chance, when there was a second move.
      const second = view && (view.cp2 !== null || view.mate2 !== null) ? mine(chanceOf(view.cp2, view.mate2)) : null;
      // Brilliant: a sound sacrifice, in a game not already won, or one
      // that forces mate.
      const mates = view?.mate != null && (mover === "w" ? view.mate > 0 : view.mate < 0);
      if ((isBest || loss < 2) && (before < 97 || (isBest && mates)) && after >= 50 && isSacrifice(fens[i], played)) {
        grade = "brilliant";
      }
      // Great: the only good move, at a moment that mattered.
      else if (isBest && second !== null && before - second >= 15 && before < 97 && before > 10) grade = "great";
      // Miss: the other side just went wrong, and this move let it go.
      else if (
        loss >= 10 &&
        after >= 30 &&
        i > 0 &&
        graded[i - 1] &&
        ["mistake", "blunder", "miss"].includes(graded[i - 1].grade)
      ) {
        grade = "miss";
      }
    }
    graded.push({
      grade,
      before,
      after,
      accuracy: moveAccuracy(before, after),
      best: !isBest && grade !== "book" ? (view?.best ?? null) : null,
    });
  }
  return graded;
}

function deviation(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

// A player's accuracy over the game, as Lichess works it out: the average
// of a mean weighted by how sharp the game was and a harmonic mean, so one
// big mistake counts for more than many small ones.
export function gameAccuracy(white: number[], graded: Graded[], side: Color, firstMover: Color = "w"): number | null {
  const size = Math.max(2, Math.min(8, Math.floor(white.length / 10)));
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, white.length) - 2; i++) windows.push(white.slice(0, size));
  for (let i = 0; i + size <= white.length; i++) windows.push(white.slice(i, i + size));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, deviation(w))));
  const mine = graded
    .map((g, i) => ({ accuracy: g.accuracy, weight: weights[i] ?? 0.5, color: (i % 2 === 0) === (firstMover === "w") ? "w" : "b" }))
    .filter((m) => m.color === side);
  if (mine.length === 0) return null;
  const weighted = mine.reduce((a, m) => a + m.accuracy * m.weight, 0) / mine.reduce((a, m) => a + m.weight, 0);
  const harmonic = mine.length / mine.reduce((a, m) => a + 1 / Math.max(m.accuracy, 0.5), 0);
  return (weighted + harmonic) / 2;
}

// "+0.4", "-1.2", "#3" (White mates in 3) or "-#2", from White's side.
export function scoreText(cp: number | null, mate: number | null): string {
  if (mate !== null) return `${mate < 0 ? "-" : ""}#${Math.abs(mate)}`;
  const pawns = (cp ?? 0) / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}

// The engine's look at a position, from the side to move, made White's.
export function toView(fen: string, best: { move: string; cp: number | null; mate: number | null }, second: { cp: number | null; mate: number | null } | null): View {
  const sign = fen.split(" ")[1] === "w" ? 1 : -1;
  const flip = (n: number | null) => (n === null ? null : n * sign);
  return { cp: flip(best.cp), mate: flip(best.mate), best: best.move, cp2: flip(second?.cp ?? null), mate2: flip(second?.mate ?? null) };
}

export const EMPTY_VIEW: View = { cp: null, mate: null, best: null, cp2: null, mate2: null };

// Is the game over in this position (no engine needed)?
export function isOver(fen: string): boolean {
  return ending(fen) !== null;
}

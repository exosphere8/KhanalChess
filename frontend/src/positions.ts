import { Chess, type Move } from "chess.js";
import type { Glide } from "./Board";
import { squareIndex, START_FEN, type Color } from "./fen";

// Chess helpers shared by the game screens: positions to show, and how a
// game ended.

export type Position = {
  fen: string;
  lastMove: [number, number] | null;
  san: string | null;
  // The move that led here in UCI (e2e4, e7e8q), for PGN and analysis.
  uci?: string;
  // Pieces that slide into place when this position is shown.
  glides: Glide[];
};

export type Outcome = { winner: Color | null; reason: string };

export const START: Position = { fen: START_FEN, lastMove: null, san: null, glides: [] };

// The position after a move. A dragged piece is already where it lands, so
// only clicked and the other side's moves slide; in castling the rook
// always slides.
export function after(move: Move, fen: string, slide: boolean): Position {
  const from = squareIndex(move.from);
  const to = squareIndex(move.to);
  const glides: Glide[] = slide ? [{ from, to }] : [];
  const rank = move.to[1];
  if (move.flags.includes("k")) glides.push({ from: squareIndex(`h${rank}`), to: squareIndex(`f${rank}`) });
  if (move.flags.includes("q")) glides.push({ from: squareIndex(`a${rank}`), to: squareIndex(`d${rank}`) });
  return { fen, lastMove: [from, to], san: move.san, uci: move.from + move.to + (move.promotion ?? ""), glides };
}

// Every position of a game, from its moves in UCI, without slides. A game
// may start from another position (the analysis board), given as a FEN.
export function replay(moves: string[], fen: string = START_FEN): Position[] {
  const game = new Chess(fen);
  const positions = [fen === START_FEN ? START : { ...START, fen: game.fen() }];
  for (const uci of moves) {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    positions.push(after(move, game.fen(), false));
  }
  return positions;
}

// One more move on a position, sliding in. Throws if the move is not legal.
export function playOn(fen: string, uci: string): { position: Position; game: Chess; move: Move } {
  const game = new Chess(fen);
  const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { position: after(move, game.fen(), true), game, move };
}

// The server's reasons for the end of a game, as players read them.
export const REASONS: Record<string, string> = {
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  "insufficient material": "Insufficient material",
  "threefold repetition": "Threefold repetition",
  "fivefold repetition": "Fivefold repetition",
  "fifty moves": "Fifty-move rule",
  "seventyfive moves": "Seventy-five-move rule",
  resignation: "Resignation",
  agreement: "Draw agreed",
  abandoned: "Opponent left",
  timeout: "Out of time",
  "timeout vs insufficient material": "Out of time, but no mating material",
};

// How the game ended, if it has. The server checks the same rules.
export function outcomeOf(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { winner: chess.turn() === "w" ? "b" : "w", reason: "Checkmate" };
  if (chess.isStalemate()) return { winner: null, reason: "Stalemate" };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: "Insufficient material" };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: "Fifty-move rule" };
  return null;
}

const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ["q", "r", "b", "n", "p"];

// Pieces each side has taken, most valuable first, and how far ahead in
// material White is (negative when Black is ahead).
export function material(fen: string): { w: string[]; b: string[]; diff: number } {
  const placement = fen.split(" ")[0];
  const count: Record<string, number> = {};
  for (const ch of placement) if (/[pnbrqPNBRQ]/.test(ch)) count[ch] = (count[ch] ?? 0) + 1;
  const taken = { w: [] as string[], b: [] as string[] };
  let diff = 0;
  for (const type of ORDER) {
    const white = count[type.toUpperCase()] ?? 0;
    const black = count[type] ?? 0;
    diff += (white - black) * VALUE[type];
    for (let i = black; i < START_COUNT[type]; i++) taken.w.push(type);
    for (let i = white; i < START_COUNT[type]; i++) taken.b.push(type);
  }
  return { ...taken, diff };
}

// A game in PGN, the format every chess program reads.
export function toPgn(
  moves: string[],
  tags: { white: string; black: string; result: "1-0" | "0-1" | "1/2-1/2" | "*"; date?: Date; event?: string; termination?: string },
): string {
  const game = new Chess();
  for (const uci of moves) game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const date = tags.date ?? new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  game.setHeader("Event", tags.event ?? "KhanalChess game");
  game.setHeader("Site", "https://khanalchess.com");
  game.setHeader("Date", `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`);
  game.setHeader("White", tags.white);
  game.setHeader("Black", tags.black);
  game.setHeader("Result", tags.result);
  if (tags.termination) game.setHeader("Termination", tags.termination);
  // chess.js adds the result after the moves.
  return game.pgn({ maxWidth: 80 });
}

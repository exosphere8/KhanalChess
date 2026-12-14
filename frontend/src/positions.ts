import { Chess, type Move } from "chess.js";
import type { Glide } from "./Board";
import { squareIndex, START_FEN, type Color } from "./fen";

// Chess helpers shared by the game screens: positions to show, and how a
// game ended.

export type Position = {
  fen: string;
  lastMove: [number, number] | null;
  san: string | null;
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
  return { fen, lastMove: [from, to], san: move.san, glides };
}

// Every position of a game, from its moves in UCI, without slides.
export function replay(moves: string[]): Position[] {
  const game = new Chess();
  const positions = [START];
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

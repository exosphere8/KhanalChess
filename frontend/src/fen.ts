// Reads only what the board needs from a FEN string: where the pieces are
// and whose turn it is. The rules themselves stay in the backend.
export const START_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export type Color = "w" | "b";

// 64 squares from a8 to h1, row by row. "" is an empty square; otherwise
// the FEN letter: uppercase is white, lowercase is black.
export type Squares = string[];

export function parseFen(fen: string): { squares: Squares; turn: Color } {
  const [placement, turn] = fen.split(" ");
  const squares: Squares = [];
  for (const char of placement.replaceAll("/", "")) {
    if (char >= "1" && char <= "8") {
      squares.push(...Array<string>(Number(char)).fill(""));
    } else {
      squares.push(char);
    }
  }
  return { squares, turn: turn === "b" ? "b" : "w" };
}

export const colorOf = (piece: string): Color | null =>
  piece === "" ? null : piece === piece.toUpperCase() ? "w" : "b";

// Index 0 is a8, index 63 is h1.
export const squareName = (index: number): string =>
  "abcdefgh"[index % 8] + String(8 - Math.floor(index / 8));

// The board index of a square name such as "e4".
export const squareIndex = (name: string): number =>
  (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);

// The move in UCI, the format POST /move takes. A pawn that reaches the
// last rank becomes a queen for now.
export function toUci(squares: Squares, from: number, to: number): string {
  const piece = squares[from].toLowerCase();
  const lastRank = to < 8 || to >= 56;
  return squareName(from) + squareName(to) + (piece === "p" && lastRank ? "q" : "");
}

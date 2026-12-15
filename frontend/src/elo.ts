// The same rating maths as the server (backend/games.py), so the screen can
// say what a game is worth before it ends.
export const K = 32; // the most one game can move a rating
export const FLOOR = 100; // a rating never drops below this

// Python's round() goes to the even number on a tie (0.5 -> 0, 1.5 -> 2).
// Doing the same keeps the preview equal to what the server will give.
function roundHalfEven(x: number): number {
  const floor = Math.floor(x);
  const diff = x - floor;
  if (Math.abs(diff - 0.5) > 1e-9) return Math.round(x);
  return floor % 2 === 0 ? floor : floor + 1;
}

// Rating points won (or lost, if negative) for one game.
export function eloChange(rating: number, opponent: number, score: number): number {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  const change = roundHalfEven(K * (score - expected));
  return Math.max(FLOOR, rating + change) - rating;
}

export type Stakes = { win: number; draw: number; loss: number };

// What a win, a draw and a loss would do to your rating.
export function stakes(rating: number, opponent: number): Stakes {
  return {
    win: eloChange(rating, opponent, 1),
    draw: eloChange(rating, opponent, 0.5),
    loss: eloChange(rating, opponent, 0),
  };
}

// "+16", "0", "−16" (a real minus sign).
export function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${-n}`;
  return "0";
}

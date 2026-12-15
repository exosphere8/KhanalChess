import { signed, stakes } from "./elo";

// What this rated game can do to your rating, before it ends.
export default function RatingStakes({ rating, opponent }: { rating: number; opponent: number }) {
  const s = stakes(rating, opponent);
  return (
    <div className="stakes" role="group" aria-label="What this game can do to your rating">
      <span className="stakes-title">Your rating {rating}</span>
      <span className="stakes-item win">Win <b>{signed(s.win)}</b></span>
      <span className="stakes-item draw">Draw <b>{signed(s.draw)}</b></span>
      <span className="stakes-item loss">Loss <b>{signed(s.loss)}</b></span>
    </div>
  );
}

import type { Color } from "./fen";
import Piece from "./Pieces";

const PROMOTIONS = ["q", "r", "b", "n"] as const;
const NAMES = { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" };

// The four pieces a pawn can become, over the board.
export default function PromotionPicker({
  color,
  onPick,
  onCancel,
}: {
  color: Color;
  onPick: (piece: string) => void;
  onCancel: () => void;
}) {
  return (
    <div className="promotion" role="dialog" aria-label="Promote the pawn to">
      {PROMOTIONS.map((type) => (
        <button key={type} type="button" aria-label={NAMES[type]} onClick={() => onPick(type)}>
          <Piece type={type} color={color} />
        </button>
      ))}
      <button type="button" className="promotion-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

import type { ReactNode } from "react";
import Avatar from "./Avatar";

type Props = {
  id: number;
  name: string;
  rating: number;
  rank?: number;
  record?: { wins: number; losses: number; draws: number };
  mine?: boolean;
  children?: ReactNode;
};

// One player in a list: rank, initials, name (a link to their page),
// rating and record, then actions on the right.
export default function PlayerRow({ id, name, rating, rank, record, mine, children }: Props) {
  return (
    <li className={mine ? "player-row mine" : "player-row"}>
      {rank !== undefined && <span className="rank">{rank}</span>}
      <Avatar name={name} size="sm" />
      <span className="row-main">
        <a className="row-name" href={mine ? "#profile" : `#player/${id}`}>
          {name}
        </a>
        <span className="row-meta">
          {rating}
          {record && (
            <>
              {" · "}
              <abbr title="wins, losses, draws">
                {record.wins}/{record.losses}/{record.draws}
              </abbr>
            </>
          )}
        </span>
      </span>
      {children && <span className="row-actions">{children}</span>}
    </li>
  );
}

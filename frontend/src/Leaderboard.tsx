import { useEffect, useState } from "react";
import { getLeaderboard, type FriendStatus, type RankedPlayer } from "./api";
import FriendButton from "./FriendButton";
import PlayerRow from "./PlayerRow";
import Screen from "./Screen";

type Board = { players: RankedPlayer[]; me: RankedPlayer | null };

// Everyone who has finished a rated game, best rating first.
export default function Leaderboard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    getLeaderboard().then(
      (found) => live && setBoard(found),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  function update(id: number, friend_status: FriendStatus) {
    setBoard((b) => b && { ...b, players: b.players.map((p) => (p.id === id ? { ...p, friend_status } : p)) });
  }

  const row = (p: RankedPlayer) => (
    <PlayerRow
      key={p.id}
      id={p.id}
      name={p.display_name}
      rating={p.rating}
      rank={p.rank}
      record={p}
      mine={p.friend_status === "self"}
    >
      {p.friend_status !== "self" && (
        <FriendButton
          id={p.id}
          name={p.display_name}
          status={p.friend_status}
          onChange={(status) => update(p.id, status)}
        />
      )}
    </PlayerRow>
  );

  const meShown = board?.players.some((p) => p.friend_status === "self");

  return (
    <Screen title="Leaderboard" back={null}>
      <section className="card">
        {failed && <p className="screen-note">Could not load the leaderboard. Try again later.</p>}
        {!board && !failed && <p className="screen-note">Loading…</p>}
        {board && board.players.length === 0 && (
          <p className="screen-note">Nobody is ranked yet. Finish a game against KhanalBot to be first.</p>
        )}
        {board && board.players.length > 0 && (
          <ol className="player-list ranked">
            {board.players.map(row)}
            {board.me && !meShown && (
              <>
                <li className="gap" aria-hidden="true">⋯</li>
                {row(board.me)}
              </>
            )}
          </ol>
        )}
        {board && !board.me && board.players.length > 0 && (
          <p className="screen-note">Finish a rated game against KhanalBot to get on the board.</p>
        )}
      </section>
    </Screen>
  );
}

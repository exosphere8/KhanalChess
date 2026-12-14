import { useEffect, useState } from "react";
import { getFriends, searchPlayers, type FriendLists, type FriendStatus, type Player } from "./api";
import ChallengeButton from "./ChallengeButton";
import FriendButton from "./FriendButton";
import PlayerRow from "./PlayerRow";
import Screen from "./Screen";

type Tab = "friends" | "requests" | "find";

// Find players by name and add them, as you type.
function FindPlayers({ onChanged }: { onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Player[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setFound(null);
      return;
    }
    let live = true;
    // Wait for a pause in typing before asking the server.
    const timer = setTimeout(() => {
      searchPlayers(q).then(
        ({ players }) => {
          if (!live) return;
          setFound(players);
          setFailed(false);
        },
        () => live && setFailed(true),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  function update(id: number, friend_status: FriendStatus) {
    setFound((players) => players?.map((p) => (p.id === id ? { ...p, friend_status } : p)) ?? null);
    onChanged();
  }

  return (
    <>
      <label className="search">
        <span className="visually-hidden">Search players by name</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
        <input
          type="search"
          placeholder="Search players by name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
      </label>
      {failed && <p className="screen-note">Could not search right now. Try again.</p>}
      {found?.length === 0 && <p className="screen-note">Nobody by that name yet.</p>}
      {found && found.length > 0 && (
        <ul className="player-list">
          {found.map((p) => (
            <PlayerRow key={p.id} id={p.id} name={p.display_name} rating={p.rating} record={p}>
              <FriendButton
                id={p.id}
                name={p.display_name}
                status={p.friend_status}
                onChange={(status) => update(p.id, status)}
              />
            </PlayerRow>
          ))}
        </ul>
      )}
      <p className="screen-note">
        Or share your friend code from <a href="#profile">your profile</a>.
      </p>
    </>
  );
}

// Your friends, the requests waiting for you, and finding new players.
export default function Friends() {
  const [lists, setLists] = useState<FriendLists | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("friends");
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let live = true;
    getFriends().then(
      (found) => live && setLists(found),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [version]);

  const waiting = lists?.incoming.length ?? 0;
  const tabs: [Tab, string][] = [
    ["friends", "Friends"],
    ["requests", waiting ? `Requests (${waiting})` : "Requests"],
    ["find", "Find players"],
  ];

  const row = (friend: FriendLists["friends"][number], status: FriendStatus) => (
    <PlayerRow
      key={friend.id}
      id={friend.id}
      name={friend.display_name}
      rating={friend.rating}
      online={status === "friends" ? friend.online : undefined}
    >
      <span className="friend-actions">
        {status === "friends" && <ChallengeButton id={friend.id} name={friend.display_name} />}
        <FriendButton id={friend.id} name={friend.display_name} status={status} onChange={reload} />
      </span>
    </PlayerRow>
  );

  return (
    <Screen title="Friends" back={null}>
      <div className="segmented tabs" role="tablist" aria-label="Friends">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="card" role="tabpanel">
        {failed && <p className="screen-note">Could not load your friends. Try again later.</p>}
        {!lists && !failed && tab !== "find" && <p className="screen-note">Loading…</p>}

        {lists && tab === "friends" &&
          (lists.friends.length ? (
            <ul className="player-list">{lists.friends.map((f) => row(f, "friends"))}</ul>
          ) : (
            <p className="screen-note">
              No friends yet. <button type="button" className="link" onClick={() => setTab("find")}>Find players</button> or share your friend code.
            </p>
          ))}

        {lists && tab === "requests" && (
          <>
            <h2 className="card-title">Waiting for you</h2>
            {lists.incoming.length ? (
              <ul className="player-list">{lists.incoming.map((f) => row(f, "incoming"))}</ul>
            ) : (
              <p className="screen-note">No requests right now.</p>
            )}
            <h2 className="card-title">Sent by you</h2>
            {lists.outgoing.length ? (
              <ul className="player-list">{lists.outgoing.map((f) => row(f, "outgoing"))}</ul>
            ) : (
              <p className="screen-note">You have no requests waiting.</p>
            )}
          </>
        )}

        {tab === "find" && <FindPlayers onChanged={reload} />}
      </section>
    </Screen>
  );
}

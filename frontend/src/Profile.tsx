import { useEffect, useState, type FormEvent } from "react";
import { ApiError, getPlayer, renameMe, type Player, type User } from "./api";
import Avatar from "./Avatar";
import ChallengeButton from "./ChallengeButton";
import FriendButton from "./FriendButton";
import QrCode from "./QrCode";
import Screen from "./Screen";

// The link a friend opens to see you and add you.
export const playerLink = (id: number) => `${window.location.origin}/#player/${id}`;

function Stats({ player }: { player: Player }) {
  const stats: [string, number][] = [
    ["Rating", player.rating],
    ["Wins", player.wins],
    ["Losses", player.losses],
    ["Draws", player.draws],
  ];
  return (
    <dl className="stats">
      {stats.map(([label, value]) => (
        <div key={label} className={label === "Rating" ? "stat stat-rating" : "stat"}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Loads one player; null while loading, "missing" when there is none.
function usePlayer(id: number) {
  const [player, setPlayer] = useState<Player | null | "missing">(null);
  useEffect(() => {
    let live = true;
    getPlayer(id).then(
      (found) => live && setPlayer(found),
      () => live && setPlayer("missing"),
    );
    return () => {
      live = false;
    };
  }, [id]);
  return [player, setPlayer] as const;
}

// Your own page: name, rating, record, and a QR code that opens your page
// on a friend's phone.
// "15 March 2027".
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function Profile({ me, onRenamed }: { me: User; onRenamed: (user: User) => void }) {
  const [player, setPlayer] = usePlayer(me.id);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me.display_name);
  const [error, setError] = useState("");
  const [shared, setShared] = useState("");
  const link = playerLink(me.id);

  const waitUntil = me.next_name_change_at ? new Date(me.next_name_change_at) : null;
  const canRename = waitUntil === null || waitUntil.getTime() <= Date.now();

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const user = await renameMe(name);
      onRenamed(user);
      setPlayer((current) => (current && current !== "missing" ? { ...current, display_name: user.display_name } : current));
      setEditing(false);
    } catch (failure) {
      const next =
        failure instanceof ApiError && failure.status === 403
          ? (failure.detail as { next_name_change_at?: string } | null)?.next_name_change_at
          : undefined;
      setError(
        failure instanceof ApiError && failure.status === 400
          ? "Use 3 to 24 letters, digits, spaces, dots, dashes or underscores."
          : next
            ? `You changed your name recently. You can change it again on ${longDate(next)}.`
            : "Could not save your name. Try again.",
      );
    }
  }

  async function share() {
    const data = { title: "KhanalChess", text: `Add ${me.display_name} on KhanalChess`, url: link };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(link);
      setShared("Link copied.");
    } catch {
      // Closing the share sheet lands here too; nothing to say.
    }
  }

  return (
    <Screen title="Your profile">
      <section className="card profile-card">
        <Avatar name={me.display_name} size="lg" />
        {editing ? (
          <form className="rename" onSubmit={save}>
            <label htmlFor="name">Your name on KhanalChess</label>
            <input
              id="name"
              value={name}
              maxLength={24}
              autoFocus
              autoComplete="nickname"
              onChange={(event) => setName(event.target.value)}
            />
            <p className="rename-note">Choose carefully: after this change, your next one is 90 days away.</p>
            <div className="rename-actions">
              <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" className="btn btn-gold">Save</button>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
          </form>
        ) : (
          <>
            <h2 className="profile-name">{me.display_name}</h2>
            <button
              type="button"
              className="chip"
              disabled={!canRename}
              onClick={() => { setName(me.display_name); setEditing(true); }}
            >
              Change name
            </button>
            <p className="rename-note">
              {canRename
                ? "You can change your name now. After a change, the next one is 90 days later."
                : `You can change your name again on ${longDate(me.next_name_change_at!)}.`}
            </p>
          </>
        )}
        {player && player !== "missing" && <Stats player={player} />}
      </section>

      <section className="card qr-card">
        <h2 className="card-title">Your friend code</h2>
        <QrCode text={link} label={`QR code for ${link}`} />
        <p className="card-note">
          A friend scans this with their phone camera to open your page and add you.
        </p>
        <button type="button" className="btn btn-gold" onClick={() => void share()}>
          Share my link
        </button>
        <p className="card-note" aria-live="polite">{shared}</p>
      </section>

      <nav className="screen-links" aria-label="More">
        <a className="btn" href="#friends">Friends</a>
        <a className="btn" href="#leaderboard">Leaderboard</a>
      </nav>
    </Screen>
  );
}

// Another player's page, where you can add them.
export function PlayerPage({ id }: { id: number }) {
  const [player, setPlayer] = usePlayer(id);

  return (
    <Screen title="Player">
      {player === null && <p className="screen-note">Loading…</p>}
      {player === "missing" && <p className="screen-note">There is no such player.</p>}
      {player && player !== "missing" && (
        <section className="card profile-card">
          <Avatar name={player.display_name} size="lg" />
          <h2 className="profile-name">{player.display_name}</h2>
          {player.friend_status === "self" ? (
            <a className="chip" href="#profile">This is you</a>
          ) : (
            <span className="friend-actions">
              {player.friend_status === "friends" && (
                <ChallengeButton id={player.id} name={player.display_name} />
              )}
              <FriendButton
                id={player.id}
                name={player.display_name}
                status={player.friend_status}
                onChange={(friend_status) => setPlayer({ ...player, friend_status })}
              />
            </span>
          )}
          <Stats player={player} />
        </section>
      )}
    </Screen>
  );
}

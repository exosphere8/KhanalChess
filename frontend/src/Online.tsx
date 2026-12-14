import { useCallback, useEffect, useState } from "react";
import {
  acceptChallenge,
  ApiError,
  challengeLink,
  closeChallenge,
  createChallenge,
  getChallenge,
  getChallenges,
  getFriends,
  getOnlineGames,
  type Challenge,
  type ChallengeColor,
  type Friend,
  type OnlineGame,
  type TimeControl,
  type User,
  TIME_CONTROLS,
} from "./api";
import Avatar from "./Avatar";
import PlayerRow from "./PlayerRow";
import QrCode from "./QrCode";
import Screen from "./Screen";
import { useLive, type LiveMessage } from "./live";

const COLORS: [ChallengeColor, string][] = [["white", "White"], ["random", "Random"], ["black", "Black"]];

// "5+3" reads as "5 min + 3 s"; no clock reads as untimed.
export function clockName(clock: TimeControl | null): string {
  if (!clock) return "No clock";
  const [minutes, seconds] = clock.split("+");
  return `${minutes} min + ${seconds} s`;
}

// "You play Black" from the challenger's colour, for the one accepting.
function yourColor(color: ChallengeColor): string {
  if (color === "random") return "Colours are picked at random.";
  return `You play ${color === "white" ? "Black" : "White"}.`;
}

function problem(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Too many challenges or games at once. Finish some first.";
    if (error.status === 404) return "That challenge is no longer open.";
    if (error.status === 403) return "You can only challenge your friends.";
  }
  return "That did not work. Try again.";
}

// Share a challenge link: the phone's share sheet, or copy it.
function ShareLink({ challenge }: { challenge: Challenge }) {
  const [note, setNote] = useState("");
  const link = challengeLink(challenge.code);
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "KhanalChess", text: "Play chess with me on KhanalChess", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setNote("Link copied.");
    } catch {
      // Closing the share sheet lands here too.
    }
  }
  return (
    <div className="share-link">
      <QrCode text={link} label={`QR code for the challenge link ${link}`} />
      <p className="card-note">Anyone signed in who opens this link plays you. It works for a day.</p>
      <input className="link-box" readOnly value={link} aria-label="Challenge link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn btn-gold" onClick={() => void share()}>
        Share the link
      </button>
      <p className="card-note" aria-live="polite">{note}</p>
    </div>
  );
}

// Online play: challenge a friend, invite anyone with a link, answer
// challenges, and carry on your games.
export default function Online() {
  const [color, setColor] = useState<ChallengeColor>("random");
  const [clock, setClock] = useState<TimeControl | null>(null);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [challenges, setChallenges] = useState<{ incoming: Challenge[]; outgoing: Challenge[] } | null>(null);
  const [games, setGames] = useState<OnlineGame[] | null>(null);
  const [link, setLink] = useState<Challenge | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let alive = true;
    Promise.all([getFriends(), getChallenges(), getOnlineGames()]).then(
      ([f, c, g]) => {
        if (!alive) return;
        setFriends(f.friends);
        setChallenges(c);
        setGames(g.games);
      },
      () => alive && setMessage("Could not load online play. Try again later."),
    );
    return () => {
      alive = false;
    };
  }, [version]);

  // Challenges and games change while you look: keep the lists fresh, and
  // open the game when someone accepts your challenge.
  const onLive = useCallback((msg: LiveMessage) => {
    if (msg.type === "challenge_accepted") {
      window.location.hash = `#online/${(msg.game as OnlineGame).id}`;
      return;
    }
    if (["challenge", "challenge_closed", "game"].includes(msg.type)) reload();
  }, []);
  useLive(onLive);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(problem(error));
    } finally {
      setBusy(false);
    }
  }

  const challengeFriend = (friend: Friend) =>
    run(async () => {
      await createChallenge(friend.id, color, clock);
      setMessage(`Challenge sent to ${friend.display_name}.`);
      reload();
    });

  const makeLink = () =>
    run(async () => {
      setLink(await createChallenge(null, color, clock));
      reload();
    });

  const accept = (code: string) =>
    run(async () => {
      const game = await acceptChallenge(code);
      window.location.hash = `#online/${game.id}`;
    });

  const close = (code: string) =>
    run(async () => {
      await closeChallenge(code);
      if (link?.code === code) setLink(null);
      reload();
    });

  const waiting = new Set(challenges?.outgoing.map((c) => c.opponent?.id).filter(Boolean));

  return (
    <Screen title="Play online" back="#new">
      <p className="message" aria-live="polite">{message}</p>

      {challenges && challenges.incoming.length > 0 && (
        <section className="card">
          <h2 className="card-title">Challenges for you</h2>
          <ul className="player-list">
            {challenges.incoming.map((c) => (
              <PlayerRow key={c.code} id={c.challenger.id} name={c.challenger.display_name} rating={c.challenger.rating}>
                <span className="friend-actions">
                  {c.clock && <span className="friend-state">{c.clock}</span>}
                  <button type="button" className="chip chip-gold" disabled={busy} onClick={() => void accept(c.code)}>
                    Accept
                  </button>
                  <button type="button" className="chip" disabled={busy} onClick={() => void close(c.code)}>
                    Decline
                  </button>
                </span>
              </PlayerRow>
            ))}
          </ul>
        </section>
      )}

      {games && games.length > 0 && (
        <section className="card">
          <h2 className="card-title">Your games</h2>
          <ul className="player-list">
            {games.map((g) => (
              <GameRow key={g.id} game={g} />
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="card-title">New game</h2>
        <p className="dialog-label">Play as</p>
        <div className="segmented" role="group" aria-label="Play as">
          {COLORS.map(([value, name]) => (
            <button key={value} type="button" aria-pressed={color === value} onClick={() => setColor(value)}>
              {name}
            </button>
          ))}
        </div>
        <p className="dialog-label">Clock</p>
        <div className="segmented segmented-5" role="group" aria-label="Clock">
          {[null, ...TIME_CONTROLS].map((value) => (
            <button
              key={value ?? "none"}
              type="button"
              aria-pressed={clock === value}
              aria-label={clockName(value)}
              onClick={() => setClock(value)}
            >
              {value ?? "None"}
            </button>
          ))}
        </div>

        <h3 className="sub-title">Challenge a friend</h3>
        {friends === null && <p className="screen-note">Loading…</p>}
        {friends?.length === 0 && (
          <p className="screen-note">
            No friends yet. <a href="#friends">Find players</a>, or send a link below.
          </p>
        )}
        {friends && friends.length > 0 && (
          <ul className="player-list">
            {friends.map((f) => (
              <PlayerRow key={f.id} id={f.id} name={f.display_name} rating={f.rating} online={f.online}>
                {waiting.has(f.id) ? (
                  <span className="friend-state">Challenge sent</span>
                ) : (
                  <button
                    type="button"
                    className="chip chip-gold"
                    disabled={busy}
                    onClick={() => void challengeFriend(f)}
                    aria-label={`Challenge ${f.display_name}`}
                  >
                    Challenge
                  </button>
                )}
              </PlayerRow>
            ))}
          </ul>
        )}

        <h3 className="sub-title">Or invite anyone with a link</h3>
        {link ? (
          <ShareLink challenge={link} />
        ) : (
          <button type="button" className="btn btn-wide-inline" disabled={busy} onClick={() => void makeLink()}>
            Make a challenge link
          </button>
        )}
      </section>

      {challenges && challenges.outgoing.length > 0 && (
        <section className="card">
          <h2 className="card-title">Waiting for an answer</h2>
          <ul className="player-list">
            {challenges.outgoing.map((c) => (
              <li key={c.code} className="player-row">
                {c.opponent ? <Avatar name={c.opponent.display_name} size="sm" /> : <span className="avatar avatar-sm" aria-hidden="true">🔗</span>}
                <span className="row-main">
                  <span className="row-name">{c.opponent ? c.opponent.display_name : "Challenge link"}</span>
                  <span className="row-meta">
                    {c.opponent ? "Challenged" : "Anyone with the link"} · {clockName(c.clock)}
                  </span>
                </span>
                <button type="button" className="chip" disabled={busy} onClick={() => void close(c.code)}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Screen>
  );
}

// One unfinished game, with whose move it is.
function GameRow({ game }: { game: OnlineGame }) {
  return (
    <li className="player-row">
      <span className="row-main">
        <a className="row-name" href={`#online/${game.id}`}>
          {game.white.display_name} vs {game.black.display_name}
        </a>
        <span className="row-meta">
          Move {Math.floor(game.moves.length / 2) + 1} · {game.turn === "white" ? game.white.display_name : game.black.display_name} to move
        </span>
      </span>
      <a className="chip chip-gold" href={`#online/${game.id}`}>
        Open
      </a>
    </li>
  );
}

// The page a challenge link opens.
export function JoinChallenge({ code, me }: { code: string; me: User }) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getChallenge(code).then(
      (found) => alive && setChallenge(found),
      () => alive && setMessage("This challenge does not exist or is not for you."),
    );
    return () => {
      alive = false;
    };
  }, [code]);

  async function accept() {
    setBusy(true);
    try {
      const game = await acceptChallenge(code);
      window.location.hash = `#online/${game.id}`;
    } catch (error) {
      setMessage(problem(error));
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    try {
      await closeChallenge(code);
      window.location.hash = "#online";
    } catch (error) {
      setMessage(problem(error));
      setBusy(false);
    }
  }

  const mine = challenge?.challenger.id === me.id;
  const open = challenge?.status === "open";

  return (
    <Screen title="Challenge" back="#online">
      {!challenge && <p className="screen-note">{message || "Loading…"}</p>}
      {challenge && (
        <section className="card profile-card">
          <Avatar name={challenge.challenger.display_name} size="lg" />
          {mine ? (
            <>
              <h2 className="profile-name">Your challenge</h2>
              {open ? (
                <>
                  <ShareLink challenge={challenge} />
                  <button type="button" className="chip" disabled={busy} onClick={() => void decline()}>
                    Cancel it
                  </button>
                </>
              ) : (
                <p className="screen-note">This challenge is {challenge.status}.</p>
              )}
            </>
          ) : (
            <>
              <h2 className="profile-name">{challenge.challenger.display_name}</h2>
              <p className="row-meta">Rating {challenge.challenger.rating}</p>
              {open ? (
                <>
                  <p className="card-note">
                    challenges you to a rated {challenge.clock ? `${clockName(challenge.clock)} ` : ""}game.{" "}
                    {yourColor(challenge.color)}
                  </p>
                  <div className="rename-actions">
                    {challenge.opponent ? (
                      <button type="button" className="btn" disabled={busy} onClick={() => void decline()}>
                        Decline
                      </button>
                    ) : (
                      <a className="btn" href="#">Not now</a>
                    )}
                    <button type="button" className="btn btn-gold" disabled={busy} onClick={() => void accept()}>
                      Accept
                    </button>
                  </div>
                </>
              ) : challenge.status === "accepted" && challenge.game_id && challenge.opponent?.id === me.id ? (
                <a className="btn btn-gold" href={`#online/${challenge.game_id}`}>Open the game</a>
              ) : (
                <p className="screen-note">This challenge is no longer open.</p>
              )}
            </>
          )}
          <p className="message" aria-live="polite">{message}</p>
        </section>
      )}
    </Screen>
  );
}

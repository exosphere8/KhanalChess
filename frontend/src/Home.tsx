import { useEffect, useState } from "react";
import { getHome, getOnlineGames, getPlayer, type Home as HomeData, type OnlineGame, type PastGame, type Player, type User } from "./api";
import Avatar from "./Avatar";
import Icon from "./icons";
import { PlansNotice } from "./plans";

const joinedOn = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const SIGN = { won: "+", lost: "−", drawn: "=" } as const;
const RESULT = { won: "Won", lost: "Lost", drawn: "Draw" } as const;

// One finished game: who against, how it went and what it did to your
// rating. Online games open their final position.
function PastRow({ game }: { game: PastGame }) {
  const change = game.rating_change;
  const name = (
    <>
      {game.opponent.display_name}
      {game.opponent.rating !== null && <span className="row-rating"> ({game.opponent.rating})</span>}
    </>
  );
  return (
    <li className="history-row">
      <span className="history-kind" title={game.kind === "bot" ? "KhanalBot" : game.clock ?? "Online, no clock"}>
        <Icon name={game.kind === "bot" ? "bot" : game.clock ? "clock" : "globe"} />
      </span>
      <span className="row-main">
        <a className="row-name" href={`#review/${game.kind}/${game.id}`} aria-label={`Review your game against ${game.opponent.display_name}`}>
          {name}
        </a>
        <span className="row-meta">
          {game.kind === "bot" ? "KhanalBot" : game.clock ? `Online · ${game.clock}` : "Online"}
        </span>
      </span>
      <span className={`result result-${game.result}`} aria-label={RESULT[game.result]}>
        {SIGN[game.result]}
      </span>
      <span className="history-change">{change === null ? "" : `${change > 0 ? "+" : ""}${change}`}</span>
    </li>
  );
}

// The Home tab: you, your numbers, games waiting for you and your history.
export default function Home({ me }: { me: User }) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [home, setHome] = useState<HomeData | null>(null);
  const [playing, setPlaying] = useState<OnlineGame[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getPlayer(me.id), getHome()]).then(
      ([p, h]) => {
        if (!alive) return;
        setPlayer(p);
        setHome(h);
      },
      () => alive && setFailed(true),
    );
    getOnlineGames().then(
      ({ games }) => alive && setPlaying(games),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [me.id]);

  const stats: [string, number | string][] = [
    ["Rating", player?.rating ?? "…"],
    ["Wins", player?.wins ?? "…"],
    ["Losses", player?.losses ?? "…"],
    ["Draws", player?.draws ?? "…"],
  ];

  return (
    <main className="screen home">
      <section className="home-banner">
        <div className="home-who">
          <Avatar name={me.display_name} size="lg" />
          <div className="home-name">
            <h1>{me.display_name}</h1>
            <a className="home-edit" href="#profile">Your profile</a>
          </div>
        </div>
        <dl className="home-facts">
          <div>
            <dt>Joined</dt>
            <dd>{home ? joinedOn(home.joined) : "…"}</dd>
          </div>
          <div>
            <dt>Friends</dt>
            <dd>{home?.friends ?? "…"}</dd>
          </div>
          <div>
            <dt>Games</dt>
            <dd>{home?.total_games ?? "…"}</dd>
          </div>
        </dl>
        <div className="home-actions">
          <a className="btn home-add" href="#friends">
            <Icon name="addFriend" /> Add friends
          </a>
          <a className="btn home-qr" href="#profile" aria-label="Your QR code">
            <Icon name="qr" />
          </a>
        </div>
      </section>

      <a className="btn btn-play" href="#new">Play</a>

      <PlansNotice />

      <a className="card daily-puzzle" href="#puzzles/daily">
        <Icon name="puzzle" />
        <span>
          <strong>Daily puzzle</strong>
          <small>One puzzle for everyone today. Then keep going in Puzzles.</small>
        </span>
        <Icon name="chevron" className="icon menu-chevron" />
      </a>

      {playing.length > 0 && (
        <section className="card">
          <h2 className="card-title">Your games</h2>
          <ul className="player-list">
            {playing.map((g) => {
              const mine = g.white.id === me.id ? "white" : "black";
              const them = mine === "white" ? g.black : g.white;
              return (
                <li key={g.id} className="player-row">
                  <Avatar name={them.display_name} size="sm" />
                  <span className="row-main">
                    <a className="row-name" href={`#online/${g.id}`}>{them.display_name}</a>
                    <span className="row-meta">{g.turn === mine ? "Your move" : "Their move"}{g.clock ? ` · ${g.clock.control}` : ""}</span>
                  </span>
                  <a className={g.turn === mine ? "chip chip-gold" : "chip"} href={`#online/${g.id}`}>Open</a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Ratings</h2>
        <dl className="stats">
          {stats.map(([label, value]) => (
            <div key={label} className={label === "Rating" ? "stat stat-rating" : "stat"}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card">
        <h2 className="card-title">
          Game history {home && home.total_games > 0 && <span className="count">{home.total_games}</span>}
        </h2>
        {failed && <p className="screen-note">Could not load your games. Try again later.</p>}
        {home && home.games.length === 0 && (
          <p className="screen-note">No finished games yet. <a href="#new">Play your first one</a>.</p>
        )}
        {home && home.games.length > 0 && (
          <ul className="player-list">
            {home.games.map((g) => (
              <PastRow key={`${g.kind}-${g.id}`} game={g} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

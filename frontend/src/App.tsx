import { useEffect, useState, useSyncExternalStore } from "react";
import About from "./About";
import { API_URL, getMe, getPlayer, logout, type Player, type User } from "./api";
import Avatar from "./Avatar";
import Friends from "./Friends";
import Game from "./Game";
import Leaderboard from "./Leaderboard";
import { live } from "./live";
import Logo from "./Logo";
import Unicorn from "./Unicorn";
import Notices from "./Notices";
import Online, { JoinChallenge } from "./Online";
import OnlineGame from "./OnlineGame";
import { PlayerPage, Profile } from "./Profile";

// The hash picks the screen (#play, #play-friend, #online, #online/3,
// #join/<code>, #profile, #friends, #leaderboard, #player/12, #about), so
// the back button works without a router.
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const getHash = () => window.location.hash;

// A player or challenge link opened before signing in, kept for after.
const PENDING = "kc-after-sign-in";
const PLAYER = /^#player\/(\d{1,15})$/;
const JOIN = /^#join\/([\w-]{8,40})$/;
const ONLINE_GAME = /^#online\/(\d{1,15})$/;

// Your name, rating and record on the menu; it opens your profile.
function ProfileCard({ me }: { me: User }) {
  const [player, setPlayer] = useState<Player | null>(null);

  useEffect(() => {
    let live = true;
    getPlayer(me.id).then(
      (found) => live && setPlayer(found),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [me.id]);

  return (
    <a className="profile-link" href="#profile" aria-label={`Your profile: ${me.display_name}`}>
      <Avatar name={me.display_name} />
      <span className="profile-link-text">
        <span className="profile-link-name">{me.display_name}</span>
        <span className="profile-link-meta">
          {player
            ? `Rating ${player.rating} · ${player.wins}W ${player.losses}L ${player.draws}D`
            : "Your profile"}
        </span>
      </span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </a>
  );
}

export default function App() {
  const hash = useSyncExternalStore(subscribe, getHash);
  // undefined while we ask the server, null when nobody is signed in.
  const [me, setMe] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    getMe().then(setMe, () => setMe(null));
  }, []);

  const player = PLAYER.exec(hash);
  const join = JOIN.exec(hash);
  const onlineGame = ONLINE_GAME.exec(hash);
  const linkHash = player?.[0] ?? join?.[0] ?? null;

  // The live socket is open while someone is signed in.
  useEffect(() => {
    if (me) live.start();
    else if (me === null) live.stop();
  }, [me]);

  // Signed out on a player link: remember it for after sign-in. Signed in
  // with no screen open: go to the remembered link.
  useEffect(() => {
    if (me === null && linkHash) localStorage.setItem(PENDING, linkHash);
    if (!me) return;
    const pending = localStorage.getItem(PENDING);
    if (pending === null) return;
    localStorage.removeItem(PENDING);
    if ((PLAYER.test(pending) || JOIN.test(pending)) && !window.location.hash) {
      window.location.hash = pending;
    }
  }, [me, linkHash]);

  const screen = pickScreen();
  if (screen) {
    return (
      <>
        {me && <Notices me={me} hash={hash} />}
        {screen}
      </>
    );
  }

  function pickScreen() {
    if (hash === "#about") return <About />;
    if (!me) return null;
    if (hash === "#play" || hash === "#play-friend") {
      return <Game mode={hash === "#play" ? "bot" : "friend"} playerName={me.display_name} />;
    }
    if (hash === "#online") return <Online />;
    if (onlineGame) return <OnlineGame key={onlineGame[1]} id={Number(onlineGame[1])} me={me} />;
    if (join) return <JoinChallenge key={join[1]} code={join[1]} me={me} />;
    if (hash === "#profile") return <Profile me={me} onRenamed={setMe} />;
    if (hash === "#friends") return <Friends />;
    if (hash === "#leaderboard") return <Leaderboard />;
    if (player) return <PlayerPage key={player[1]} id={Number(player[1])} />;
    return null;
  }

  async function signOut() {
    await logout();
    setMe(null);
  }

  const signIn = `${API_URL}/auth/google/login`;

  return (
    <>
    {me && <Notices me={me} hash={hash} />}
    <main className="menu">
      {me === null ? <Unicorn /> : <Logo />}
      <h1>KhanalChess</h1>
      <p className="tagline">A minimalistic chess game.</p>
      {me === undefined && <p className="tagline">Loading…</p>}
      {me === null && (
        <>
          <a className="btn btn-play btn-sign-in" href={signIn}>
            Sign in to play
          </a>
          <p className="note">
            {join
              ? "Sign in to accept this challenge."
              : player
              ? "Sign in to see this player and add them as a friend."
              : "Sign in with your Google account to play KhanalBot or a friend."}
          </p>
        </>
      )}
      {me && (
        <>
          <ProfileCard me={me} />
          <a className="btn btn-play" href="#play">
            Play
          </a>
          <a className="btn btn-wide" href="#online">
            Play online
          </a>
          <a className="btn btn-wide" href="#play-friend">
            Play a friend on this device
          </a>
          <nav className="menu-pair" aria-label="Players">
            <a className="btn" href="#friends">
              Friends
            </a>
            <a className="btn" href="#leaderboard">
              Leaderboard
            </a>
          </nav>
        </>
      )}
      <nav className="links" aria-label="Account and info">
        {me && (
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        )}
        <a className="btn" href="#about">
          About Us
        </a>
      </nav>
    </main>
    </>
  );
}

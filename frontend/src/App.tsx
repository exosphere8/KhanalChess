import { useEffect, useState, useSyncExternalStore } from "react";
import About from "./About";
import Analysis from "./Analysis";
import { API_URL, getMe, logout, type User } from "./api";
import Friends from "./Friends";
import Game from "./Game";
import Home from "./Home";
import Leaderboard from "./Leaderboard";
import { live } from "./live";
import Logo from "./Logo";
import More from "./More";
import Notices from "./Notices";
import Online, { JoinChallenge } from "./Online";
import OnlineGame from "./OnlineGame";
import PlayMenu from "./PlayMenu";
import Puzzles from "./Puzzles";
import Settings from "./Settings";
import { PlayerPage, Profile } from "./Profile";
import TabBar from "./TabBar";

// The hash picks the screen (# home, #new, #play, #play-friend, #online,
// #online/3, #join/<code>, #profile, #friends, #leaderboard, #player/12,
// #puzzles, #puzzles/daily, #puzzles/7, #review/bot/4, #review/online/9,
// #review/bot/4/report (the review from the end of a game, which starts
// the report by itself),
// #analysis, #analysis/e2e4.e7e5, #settings, #more, #about), so the back
// button works without a router.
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
const REVIEW = /^#review\/(bot|online)\/(\d{1,15})(\/report)?$/;
const ANALYSIS = /^#analysis(?:\/((?:[a-h][1-8][a-h][1-8][qrbn]?)(?:\.[a-h][1-8][a-h][1-8][qrbn]?){0,599}))?$/;
const PUZZLES = /^#puzzles(?:\/(daily|\d{1,9}))?$/;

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
  const review = REVIEW.exec(hash);
  const analysis = ANALYSIS.exec(hash);
  const puzzles = PUZZLES.exec(hash);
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
  // The board fills the screen in a game; everywhere else the tab bar shows.
  const inGame =
    hash === "#play" || hash === "#play-friend" || onlineGame !== null || review !== null || analysis !== null;
  if (screen) {
    return (
      <>
        {me && <Notices me={me} hash={hash} />}
        {me && !inGame ? (
          <div className="with-tabs">
            {screen}
            <TabBar hash={hash} />
          </div>
        ) : (
          screen
        )}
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
    if (hash === "#new") return <PlayMenu />;
    if (review) {
      return (
        <Analysis
          key={hash}
          source={{ kind: review[1] as "bot" | "online", id: Number(review[2]) }}
          me={me}
          autoStart={review[3] !== undefined}
        />
      );
    }
    if (analysis) {
      return <Analysis key={hash} source={{ kind: "free", moves: analysis[1] ? analysis[1].split(".") : [] }} me={me} />;
    }
    if (puzzles) {
      const which = puzzles[1] === undefined ? "next" : puzzles[1] === "daily" ? "daily" : Number(puzzles[1]);
      return <Puzzles key={hash} which={which} />;
    }
    if (hash === "#settings") return <Settings me={me} onDeleted={() => setMe(null)} />;
    if (hash === "#more") return <More onSignOut={signOut} />;
    return <Home me={me} />;
  }

  async function signOut() {
    await logout();
    setMe(null);
  }

  const signIn = `${API_URL}/auth/google/login`;

  return (
    <>
    <main className="menu">
      <div className="hover-bishop">
        <Logo title="KhanalChess bishop" />
        <span className="bishop-shadow" aria-hidden="true" />
      </div>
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
      <nav className="links" aria-label="Account and info">
        <a className="btn" href="#about">
          About Us
        </a>
      </nav>
    </main>
    </>
  );
}

import { useEffect, useState, useSyncExternalStore } from "react";
import About from "./About";
import { API_URL, getMe, logout, type User } from "./api";
import Game from "./Game";
import Logo from "./Logo";

// The hash picks the screen (#play, #play-friend, #about), so the back
// button works without a router.
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const getHash = () => window.location.hash;

export default function App() {
  const hash = useSyncExternalStore(subscribe, getHash);
  // undefined while we ask the server, null when nobody is signed in.
  const [me, setMe] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    getMe().then(setMe, () => setMe(null));
  }, []);

  if (hash === "#about") return <About />;
  if (me && (hash === "#play" || hash === "#play-friend")) {
    return <Game mode={hash === "#play" ? "bot" : "friend"} playerName={me.display_name} />;
  }

  async function signOut() {
    await logout();
    setMe(null);
  }

  const signIn = `${API_URL}/auth/google/login`;

  return (
    <main className="menu">
      <Logo />
      <h1>KhanalChess</h1>
      <p className="tagline">A minimalistic chess game.</p>
      {me === undefined && <p className="tagline">Loading…</p>}
      {me === null && (
        <>
          <a className="btn btn-play" href={signIn}>
            Sign in to play
          </a>
          <p className="note">Sign in with your Google account to play KhanalBot or a friend.</p>
        </>
      )}
      {me && (
        <>
          <p className="welcome">Welcome, {me.display_name}</p>
          <a className="btn btn-play" href="#play">
            Play
          </a>
          <a className="btn btn-wide" href="#play-friend">
            Play a friend on this device
          </a>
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
  );
}

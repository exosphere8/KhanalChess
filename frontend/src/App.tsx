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
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            Sign in to play
          </a>
          <p className="note">Sign in with your Google account to play KhanalBot or a friend.</p>
        </>
      )}
      {me && (
        <>
          <p className="welcome">Welcome, {me.display_name}</p>
          <a className="btn btn-play" href="#play">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            PLAY
          </a>
          <a className="btn btn-wide" href="#play-friend">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.5a5 5 0 0 1 5 5.5" /></svg>
            Play a friend on this device
          </a>
        </>
      )}
      <nav className="links" aria-label="Account and info">
        {me && (
          <button type="button" className="btn" onClick={signOut}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M16 16l4-4-4-4M20 12H10" /></svg>
            Sign out
          </button>
        )}
        <a className="btn" href="#about">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>
          About Us
        </a>
      </nav>
    </main>
  );
}

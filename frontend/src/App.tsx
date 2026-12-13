import { useSyncExternalStore } from "react";
import { API_URL } from "./api";
import Game from "./Game";
import Logo from "./Logo";

// #play shows the game; anything else shows the menu. The hash keeps the
// back button working without a router.
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const getHash = () => window.location.hash;

export default function App() {
  const hash = useSyncExternalStore(subscribe, getHash);
  if (hash === "#play") {
    return <Game />;
  }

  return (
    <main className="menu">
      <Logo />
      <h1>KhanalChess</h1>
      <p className="tagline">A minimalistic chess game.</p>
      <a className="btn btn-play" href="#play">PLAY</a>
      <nav className="links" aria-label="Account and info">
        <a className="btn" href={`${API_URL}/auth/google/login`}>
          Continue with Google
        </a>
        <a className="btn" href="#">About Us</a>
      </nav>
    </main>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { TIME_CONTROLS, type OnlineGame, type TimeControl } from "./api";
import Icon from "./icons";
import { live, useLive, useLiveStatus, type LiveMessage } from "./live";
import { clockName } from "./Online";

const SAVED = "kc-clock";

function savedClock(): TimeControl {
  const saved = localStorage.getItem(SAVED);
  return (TIME_CONTROLS as readonly string[]).includes(saved ?? "") ? (saved as TimeControl) : "10+0";
}

// The Play tab: pick a clock and press Start game to meet a random
// opponent, or choose another way to play.
export default function PlayMenu() {
  const [clock, setClock] = useState<TimeControl>(savedClock);
  const [picking, setPicking] = useState(false);
  const [searching, setSearching] = useState<number | null>(null); // since when
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState("");
  const status = useLiveStatus();
  const seeking = useRef(false);

  const onLive = useCallback((msg: LiveMessage) => {
    if (msg.type === "matched") {
      seeking.current = false;
      window.location.hash = `#online/${(msg.game as OnlineGame).id}`;
    } else if (msg.type === "error" && seeking.current && !msg.game) {
      seeking.current = false;
      setSearching(null);
      setMessage("Could not start a game: finish some of your games first.");
    }
  }, []);
  useLive(onLive);

  // Leaving the screen, or losing the connection, leaves the queue.
  useEffect(() => () => {
    if (seeking.current) live.send({ type: "unseek" });
  }, []);
  useEffect(() => {
    if (status !== "open" && seeking.current) {
      seeking.current = false;
      setSearching(null);
      setMessage("The connection dropped. Press Start game again.");
    }
  }, [status]);

  useEffect(() => {
    if (searching === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [searching]);

  function pick(value: TimeControl) {
    setClock(value);
    setPicking(false);
    localStorage.setItem(SAVED, value);
  }

  function start() {
    setMessage("");
    if (!live.send({ type: "seek", clock })) {
      setMessage("Not connected. Wait a moment and try again.");
      return;
    }
    seeking.current = true;
    const at = Date.now();
    setSearching(at);
    setNow(at);
  }

  function cancel() {
    live.send({ type: "unseek" });
    seeking.current = false;
    setSearching(null);
  }

  const waited = searching === null ? 0 : Math.max(0, Math.floor((now - searching) / 1000));

  return (
    <main className="screen play-menu">
      <header className="screen-bar">
        <span className="icon-btn" aria-hidden="true" />
        <h1>New game</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      <div className="clock-pick">
        <button
          type="button"
          className="clock-current"
          aria-expanded={picking}
          aria-controls="clock-options"
          disabled={searching !== null}
          onClick={() => setPicking(!picking)}
        >
          <Icon name="clock" />
          <span>{clockName(clock)}</span>
          <Icon name="down" className="icon clock-chevron" />
        </button>
        {picking && (
          <div id="clock-options" className="clock-options" role="group" aria-label="Clock">
            {TIME_CONTROLS.map((value) => (
              <button key={value} type="button" aria-pressed={value === clock} onClick={() => pick(value)}>
                <strong>{value}</strong>
                <span>{clockName(value)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {searching === null ? (
        <button type="button" className="btn btn-play" onClick={start}>
          Start game
        </button>
      ) : (
        <div className="searching" role="status">
          <span className="searching-dot" aria-hidden="true" />
          <span>
            Finding an opponent for {clock}… <span className="searching-time">{waited}s</span>
          </span>
          <button type="button" className="chip" onClick={cancel}>
            Cancel
          </button>
        </div>
      )}
      <p className="message" aria-live="polite">{message}</p>

      <nav className="menu-list" aria-label="Other ways to play">
        <a href="#online">
          <Icon name="friends" />
          <span>Play a friend online</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#play">
          <Icon name="bot" />
          <span>Play KhanalBot</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#play-friend">
          <Icon name="device" />
          <span>Play on this device</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
      </nav>
      <p className="card-note">Start game pairs you with the next player who picks the same clock. Every game is rated.</p>
    </main>
  );
}

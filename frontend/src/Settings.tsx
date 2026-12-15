import { useState } from "react";
import { ApiError, deleteAccount, type User } from "./api";
import Icon from "./icons";
import Screen from "./Screen";
import { setSetting, THEMES, useSettings, type Settings as SettingsShape } from "./settings";
import { play } from "./sound";

type Switch = Exclude<keyof SettingsShape, "theme">;

const SWITCHES: { key: Switch; label: string; note: string }[] = [
  { key: "sound", label: "Sounds", note: "Moves, captures, checks, the end of a game, and your clock running low." },
  { key: "hints", label: "Show legal moves", note: "Dots where the piece you pick up may go." },
  { key: "coordinates", label: "Board coordinates", note: "a to h and 1 to 8 along the edges." },
  { key: "animation", label: "Piece animation", note: "Pieces slide into place." },
  { key: "premoves", label: "Premoves", note: "In online games, plan your next move while the other player thinks." },
  { key: "funFacts", label: "Fun facts while playing", note: "A \"Did you know?\" card about chess records, champions and big numbers." },
  { key: "autoQueen", label: "Always promote to a queen", note: "No question when a pawn reaches the end." },
];

// Your settings, and deleting your account.
export default function Settings({ me, onDeleted }: { me: User; onDeleted: () => void }) {
  const settings = useSettings();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
      onDeleted();
      window.location.hash = "#";
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Your sign-in has ended. Sign in again, then delete."
          : "Could not delete your account. Try again.",
      );
      setBusy(false);
    }
  }

  return (
    <Screen title="Settings" back="#more">
      <h2 className="menu-heading" id="theme-heading">Theme</h2>
      <div className="theme-list" role="radiogroup" aria-labelledby="theme-heading">
        {THEMES.map((theme) => (
          <label key={theme.id} className={settings.theme === theme.id ? "theme-option chosen" : "theme-option"}>
            <input
              type="radio"
              name="theme"
              value={theme.id}
              checked={settings.theme === theme.id}
              onChange={() => setSetting("theme", theme.id)}
            />
            {/* A small sample, drawn in that theme's own colours. */}
            <span className="theme-sample" data-theme={theme.id} aria-hidden="true">
              <span className="sample-board">
                <i /><i /><i /><i />
              </span>
              <span className="sample-pieces">
                <i className="w" /><i className="b" />
              </span>
              <span className="sample-button" />
            </span>
            <span className="theme-text">
              <strong>{theme.name}</strong>
              <small>{theme.note}</small>
            </span>
          </label>
        ))}
      </div>

      <h2 className="menu-heading">Board and sound</h2>
      <ul className="settings-list">
        {SWITCHES.map((item) => (
          <li key={item.key}>
            <label className="switch-row">
              <span>
                <strong>{item.label}</strong>
                <small>{item.note}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={settings[item.key]}
                onChange={(event) => {
                  setSetting(item.key, event.target.checked);
                  if (item.key === "sound" && event.target.checked) play("move");
                }}
              />
            </label>
          </li>
        ))}
      </ul>

      <h2 className="menu-heading">Account</h2>
      <section className="card danger-zone">
        <h3>Delete account</h3>
        <p className="card-note">
          This deletes {me.display_name}, your Google sign-in link, your ratings, KhanalBot games, puzzles, friends and
          challenges, for good. Games you are playing online count as resigned. Finished online games stay for the
          other players, shown against "Deleted player".
        </p>
        <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
          <Icon name="trash" />
          Delete my account
        </button>
      </section>

      {asking && (
        <div className="dialog-backdrop" onClick={(event) => event.target === event.currentTarget && !busy && setAsking(false)}>
          <form
            className="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            onSubmit={(event) => {
              event.preventDefault();
              if (typed === "DELETE") void remove();
            }}
          >
            <h2 id="delete-title">Delete account?</h2>
            <p className="dialog-text">This cannot be undone. Type DELETE to confirm.</p>
            <input
              className="dialog-input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-label="Type DELETE to confirm"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
            />
            {error && <p className="dialog-warn" role="alert">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="btn" disabled={busy} onClick={() => setAsking(false)}>
                Keep it
              </button>
              <button type="submit" className="btn btn-danger" disabled={typed !== "DELETE" || busy}>
                {busy ? "Deleting…" : "Delete"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Screen>
  );
}

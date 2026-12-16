import { useState } from "react";

// Free and Pro plans, as the server has them (backend/puzzles.py and
// backend/analyses.py).
export const FREE_PER_DAY = 5;
export const FREE_REPORTS = 3;
export const PRO_REPORTS = 10;
export const PLANS_START = "1 January 2027";
// The notice stays on Home until it is closed, or until the end of January.
const NOTICE_UNTIL = Date.UTC(2027, 1, 1);
const DISMISSED = "kc-plans-notice-closed";

function closed(): boolean {
  try {
    return localStorage.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
}

// A card on Home: two plans are coming on 1 January.
export function PlansNotice({ now = Date.now() }: { now?: number }) {
  const [hidden, setHidden] = useState(closed);
  if (hidden || now >= NOTICE_UNTIL) return null;
  const close = () => {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      // Private browsing may refuse storage; it still closes for now.
    }
    setHidden(true);
  };
  return (
    <section className="card plans-notice" aria-labelledby="plans-title">
      <p className="plans-kicker">Notice</p>
      <h2 id="plans-title" className="card-title">Free and Pro, from {PLANS_START}</h2>
      <p>Starting 1 January, KhanalChess will have two plans:</p>
      <ul className="plans-list">
        <li>
          <strong>Free</strong>
          <span>
            {FREE_PER_DAY} puzzles a day, plus the daily puzzle, and {FREE_REPORTS} game reports a day.
          </span>
        </li>
        <li>
          <strong>Pro</strong>
          <span>Unlimited puzzles, and {PRO_REPORTS} game reports a day.</span>
        </li>
      </ul>
      <button type="button" className="chip chip-gold" onClick={close}>Got it</button>
    </section>
  );
}

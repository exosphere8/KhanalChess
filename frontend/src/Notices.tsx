import { useCallback, useEffect, useState } from "react";
import { acceptChallenge, closeChallenge, type Challenge, type OnlineGame, type User } from "./api";
import { useLive, type LiveMessage } from "./live";

type Action = { label: string; gold?: boolean; run: () => void | Promise<void> };
type Notice = { key: string; text: string; actions: Action[]; fades?: boolean };

const FADE_AFTER = 8000;

// Live news on every screen: a challenge for you, an answer to yours, and
// "your move" in an online game you are not looking at.
export default function Notices({ me, hash }: { me: User; hash: string }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const drop = useCallback((key: string) => setNotices((list) => list.filter((n) => n.key !== key)), []);
  const push = useCallback(
    (notice: Notice) => setNotices((list) => [...list.filter((n) => n.key !== notice.key), notice].slice(-3)),
    [],
  );
  const open = (path: string) => () => {
    window.location.hash = path;
  };

  const onLive = useCallback(
    (msg: LiveMessage) => {
      if (msg.type === "challenge") {
        const c = msg.challenge as Challenge;
        // The game screen shows its own rematch offer.
        if (c.rematch_of !== null && hash === `#online/${c.rematch_of}`) return;
        const key = `c-${c.code}`;
        push({
          key,
          text: c.rematch_of !== null
            ? `${c.challenger.display_name} wants a rematch.`
            : `${c.challenger.display_name} challenges you to a ${c.clock ? `${c.clock} ` : ""}game.`,
          actions: [
            {
              label: "Accept",
              gold: true,
              run: async () => {
                drop(key);
                try {
                  const game = await acceptChallenge(c.code);
                  window.location.hash = `#online/${game.id}`;
                } catch {
                  push({ key, text: "That challenge is no longer open.", actions: [], fades: true });
                }
              },
            },
            {
              label: "Decline",
              run: async () => {
                drop(key);
                await closeChallenge(c.code).catch(() => {});
              },
            },
          ],
        });
      } else if (msg.type === "challenge_closed") {
        const c = msg.challenge as Challenge;
        drop(`c-${c.code}`);
        if (c.challenger.id === me.id && c.status === "declined" && c.opponent) {
          push({ key: `d-${c.code}`, text: `${c.opponent.display_name} declined your challenge.`, actions: [], fades: true });
        }
      } else if (msg.type === "challenge_accepted") {
        const game = msg.game as OnlineGame;
        const by = msg.by as User;
        if (hash !== "#online" && !hash.startsWith("#join/")) {
          push({
            key: `g-${game.id}`,
            text: `${by.display_name} accepted your challenge.`,
            actions: [{ label: "Play", gold: true, run: open(`#online/${game.id}`) }],
          });
        }
      } else if (msg.type === "game") {
        const game = msg.game as OnlineGame;
        const last = msg.last as { by: number } | undefined;
        if (!last || last.by === me.id || hash === `#online/${game.id}`) return;
        const them = game.white.id === me.id ? game.black : game.white;
        push({
          key: `g-${game.id}`,
          text: game.status === "finished" ? `Your game against ${them.display_name} is over.` : `Your move against ${them.display_name}.`,
          actions: [{ label: "Open", gold: true, run: open(`#online/${game.id}`) }],
        });
      }
    },
    [drop, push, hash, me.id],
  );
  useLive(onLive);

  // Opening a game clears its notice.
  useEffect(() => {
    const match = /^#online\/(\d+)$/.exec(hash);
    if (match) drop(`g-${match[1]}`);
  }, [hash, drop]);

  // Short news fades by itself.
  useEffect(() => {
    const fading = notices.filter((n) => n.fades);
    if (!fading.length) return;
    const timer = setTimeout(() => fading.forEach((n) => drop(n.key)), FADE_AFTER);
    return () => clearTimeout(timer);
  }, [notices, drop]);

  if (!notices.length) return null;
  return (
    <div className="notices" role="status" aria-live="polite">
      {notices.map((n) => (
        <div key={n.key} className="notice">
          <span className="notice-text">{n.text}</span>
          {n.actions.map((a) => (
            <button key={a.label} type="button" className={a.gold ? "chip chip-gold" : "chip"} onClick={() => void a.run()}>
              {a.label}
            </button>
          ))}
          <button type="button" className="notice-close" aria-label="Dismiss" onClick={() => drop(n.key)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

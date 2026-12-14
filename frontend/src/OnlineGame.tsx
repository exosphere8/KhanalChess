import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  askRematch,
  closeChallenge,
  getChallenges,
  getOnlineGame,
  getPlayer,
  type Challenge,
  type FriendStatus,
  type OnlineGame as Game,
  type User,
} from "./api";
import Board from "./Board";
import Chat, { type ChatMessage } from "./Chat";
import ConfirmDialog from "./ConfirmDialog";
import { colorOf, parseFen, squareIndex, squareName, type Color } from "./fen";
import FriendButton from "./FriendButton";
import { timeLeft } from "./clock";
import { live, useLive, useLiveStatus, type LiveMessage } from "./live";
import MoveList from "./MoveList";
import PlayerBar from "./PlayerBar";
import { after, playOn, REASONS, replay, type Position } from "./positions";
import PromotionPicker from "./PromotionPicker";

// How long the other player must be gone before you may claim the win.
// The server checks the same time.
const AWAY_BEFORE_CLAIM = 60_000;

type Line = { id: number; from: number; name: string; text: string };

const side = (color: "white" | "black"): Color => (color === "white" ? "w" : "b");

// A game against another player on another device. Your move shows at
// once and goes to the server over the live socket; the server checks it
// and sends the new position to both players.
export default function OnlineGame({ id, me }: { id: number; me: User }) {
  const [game, setGame] = useState<Game | null>(null);
  const [missing, setMissing] = useState(false);
  const [history, setHistory] = useState<Position[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<{ from: number; to: number; slide: boolean } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [presence, setPresence] = useState({ white: false, black: false });
  const [awaySince, setAwaySince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [chat, setChat] = useState<Line[]>([]);
  const [confirmResign, setConfirmResign] = useState(false);
  const [friendStatus, setFriendStatus] = useState<FriendStatus | null>(null);
  // The open rematch for this game, asked by either player.
  const [rematch, setRematch] = useState<Challenge | null>(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  // When the clock last came from the server, and a tick to redraw it.
  const [clockAt, setClockAt] = useState(0);
  const [tick, setTick] = useState(0);
  const lastFlag = useRef(0);
  const status = useLiveStatus();
  // The moves on screen, to tell a new move from a full refresh; null
  // until the first state arrives.
  const shown = useRef<string[] | null>(null);
  // The moves the server has confirmed, to go back to if a move is refused.
  const confirmed = useRef<string[]>([]);

  const myColor = game ? (game.white.id === me.id ? "white" : "black") : null;
  const theirColor = myColor === "white" ? "black" : "white";
  const opponent = game && myColor ? game[theirColor] : null;

  // Show the server's game: slide in one new move, or redraw the board.
  const show = useCallback((next: Game) => {
    const moves = next.moves;
    const old = shown.current;
    const oneMore =
      old !== null && moves.length === old.length + 1 && old.every((uci, i) => uci === moves[i]);
    if (old === null) {
      setHistory(replay(moves));
    } else if (oneMore) {
      setHistory((positions) => {
        const last = positions[positions.length - 1];
        return [...positions, playOn(last.fen, moves[moves.length - 1]).position];
      });
    } else if (moves.length !== old.length || moves.some((uci, i) => uci !== old[i])) {
      setHistory(replay(moves));
    }
    shown.current = moves;
    confirmed.current = moves;
    const at = Date.now();
    setClockAt(at);
    setTick(at);
    setGame(next);
    setPending(false);
  }, []);

  // First the game over plain HTTPS, then live updates over the socket.
  useEffect(() => {
    let alive = true;
    getOnlineGame(id).then(
      (found) => {
        if (!alive) return;
        show(found);
        setFlipped(found.black.id === me.id);
        getPlayer(found.white.id === me.id ? found.black.id : found.white.id).then(
          (p) => alive && setFriendStatus(p.friend_status),
          () => {},
        );
      },
      (error) => {
        if (!alive) return;
        if (error instanceof ApiError && error.status === 404) setMissing(true);
        else setMessage("Could not load the game. Check your connection.");
      },
    );
    live.join(id);
    return () => {
      alive = false;
      live.leave(id);
    };
  }, [id, me.id, show]);

  // After the game, pick up a rematch asked while this screen was closed.
  const finished = game?.status === "finished";
  useEffect(() => {
    if (!finished) return;
    let alive = true;
    getChallenges().then(
      ({ incoming, outgoing }) => {
        const open = [...incoming, ...outgoing].find((c) => c.rematch_of === id);
        if (alive && open) setRematch(open);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [finished, id]);

  const onLive = useCallback(
    (msg: LiveMessage) => {
      if (msg.type === "challenge" || msg.type === "challenge_closed") {
        const c = msg.challenge as Challenge;
        if (c.rematch_of !== id) return;
        if (msg.type === "challenge") setRematch(c);
        else {
          setRematch(null);
          if (c.challenger.id === me.id && c.status === "declined") setMessage(`${c.opponent?.display_name} declined the rematch.`);
        }
        return;
      }
      if (msg.type === "challenge_accepted") {
        if (rematch && msg.code === rematch.code) window.location.hash = `#online/${(msg.game as Game).id}`;
        return;
      }
      if (msg.game !== id && (msg.game as Game | undefined)?.id !== id) return;
      if (msg.type === "game") {
        show(msg.game as Game);
        setPresence(msg.presence as { white: boolean; black: boolean });
        setMessage("");
      } else if (msg.type === "presence") {
        setPresence(msg.presence as { white: boolean; black: boolean });
      } else if (msg.type === "presence_left") {
        setPresence((p) => (game && msg.user === game.white.id ? { ...p, white: false } : { ...p, black: false }));
      } else if (msg.type === "chat_history") {
        setChat(msg.messages as Line[]);
      } else if (msg.type === "chat") {
        setChat((lines) => [...lines, msg as unknown as Line]);
      } else if (msg.type === "error") {
        setMessage(String(msg.detail));
        if (pending) {
          // The move was refused: go back to the server's board.
          setPending(false);
          shown.current = confirmed.current;
          setHistory(replay(confirmed.current));
        }
      }
    },
    [id, me.id, show, game, pending, rematch],
  );
  useLive(onLive);

  // Rematch asks the other player, or accepts when they asked first.
  async function onRematch() {
    setRematchBusy(true);
    try {
      const answer = await askRematch(id);
      if (answer.game) window.location.hash = `#online/${answer.game.id}`;
      else if (answer.challenge) setRematch(answer.challenge);
      setMessage("");
    } catch (error) {
      const tooMany = error instanceof ApiError && error.status === 429;
      setMessage(tooMany ? "Too many challenges are waiting. Try again later." : "Could not ask for a rematch.");
    } finally {
      setRematchBusy(false);
    }
  }

  async function dropRematch() {
    if (!rematch) return;
    const code = rematch.code;
    setRematch(null);
    await closeChallenge(code).catch(() => {});
  }

  // When the other player is away, count the time for Claim win.
  const opponentHere = theirColor ? presence[theirColor] : false;
  useEffect(() => {
    if (opponentHere) {
      setAwaySince(null);
      return;
    }
    setAwaySince((since) => since ?? Date.now());
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [opponentHere]);

  // A running clock redraws ten times a second. When the side to move
  // reaches zero, ask the server to check: it keeps the real time.
  const running = game?.status === "playing" ? (game.clock?.running ?? null) : null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTick(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (!running || !game?.clock || status !== "open") return;
    if (timeLeft(game.clock, running, tick - clockAt) > 0) return;
    if (tick - lastFlag.current < 1000) return;
    lastFlag.current = tick;
    live.send({ type: "flag", game: id });
  }, [running, game, tick, clockAt, status, id]);

  const current = history[history.length - 1];
  const chess = useMemo(() => (current ? new Chess(current.fen) : null), [current]);

  const targets = useMemo(() => {
    if (selected === null || !chess) return new Set<number>();
    const moves = chess.moves({ square: squareName(selected) as never, verbose: true });
    return new Set(moves.map((m) => squareIndex(m.to)));
  }, [chess, selected]);

  if (missing) {
    return (
      <main className="screen">
        <p className="screen-note">There is no such game, or it is not yours.</p>
        <a className="btn" href="#online">Back</a>
      </main>
    );
  }
  if (!game || !current || !chess || !myColor || !opponent) {
    return (
      <main className="screen">
        <p className="screen-note">{message || "Loading the game…"}</p>
      </main>
    );
  }

  const { squares, turn } = parseFen(current.fen);
  const over = game.status === "finished";
  const myTurn = turn === side(myColor);
  const locked = over || pending || !myTurn || status !== "open" || promotion !== null;
  const check = chess.inCheck() ? squares.indexOf(turn === "w" ? "K" : "k") : null;

  function play(from: number, to: number, slide: boolean, promote?: string) {
    if (!chess) return;
    const next = new Chess(current.fen);
    let move;
    try {
      move = next.move({ from: squareName(from), to: squareName(to), promotion: promote });
    } catch {
      setSelected(null);
      return;
    }
    const uci = move.from + move.to + (move.promotion ?? "");
    const seen = shown.current ?? [];
    const sent = live.send({ type: "move", game: id, move: uci, ply: seen.length });
    setSelected(null);
    if (!sent) {
      setMessage("Not connected. Wait a moment and try again.");
      return;
    }
    // Show it now; the server's answer confirms it or takes it back.
    setHistory((positions) => [...positions, after(move, next.fen(), slide)]);
    shown.current = [...seen, uci];
    setPending(true);
    setMessage("");
    setConfirmResign(false);
  }

  function attempt(from: number, to: number, slide: boolean) {
    const options = chess!.moves({ square: squareName(from) as never, verbose: true });
    const move = options.find((m) => squareIndex(m.to) === to);
    if (!move) {
      setSelected(null);
      return;
    }
    if (move.promotion) setPromotion({ from, to, slide });
    else play(from, to, slide);
  }

  function onSquare(index: number) {
    if (locked) return;
    if (colorOf(squares[index]) === turn) {
      setSelected(index === selected ? null : index);
      return;
    }
    if (selected !== null) attempt(selected, index, true);
  }

  function action(message: LiveMessage) {
    if (!live.send(message)) setMessage("Not connected. Wait a moment and try again.");
  }

  // After "Are you sure?", resign and go back home.
  function resign() {
    setConfirmResign(false);
    if (live.send({ type: "resign", game: id })) window.location.hash = "#";
    else setMessage("Not connected. Wait a moment and try again.");
  }

  const names = { white: game.white.display_name, black: game.black.display_name };
  const top = flipped ? "white" : "black";
  const bottom = flipped ? "black" : "white";
  const theyOffered = game.draw_offer === theirColor;
  const iOffered = game.draw_offer === myColor;
  const theyAskedRematch = rematch !== null && rematch.challenger.id !== me.id;
  const canClaim = !over && !opponentHere && awaySince !== null && now - awaySince >= AWAY_BEFORE_CLAIM;

  const myChange = game[`${myColor}_change`];
  let statusLine: string;
  if (over) {
    const reason = REASONS[game.reason ?? ""] ?? "Game over";
    const who = game.winner === null ? "a draw" : game.winner === myColor ? "you win" : `${opponent.display_name} wins`;
    statusLine = `${reason}: ${who}`;
  } else if (status !== "open") statusLine = "Reconnecting…";
  else if (pending) statusLine = "Sending your move…";
  else statusLine = myTurn ? "Your move" : `${opponent.display_name} to move`;

  const lines: ChatMessage[] = chat.map((line) => ({
    id: line.id,
    from: line.from === me.id ? "you" : "them",
    text: line.text,
  }));

  const bar = (color: "white" | "black") => (
    <PlayerBar
      name={names[color]}
      active={!over && turn === side(color)}
      online={presence[color]}
      clock={game.clock ? { ms: timeLeft(game.clock, color, tick - clockAt), running: game.clock.running === color } : undefined}
    >
      {color === theirColor && friendStatus && friendStatus !== "friends" && friendStatus !== "self" && (
        <FriendButton id={opponent.id} name={opponent.display_name} status={friendStatus} onChange={setFriendStatus} />
      )}
    </PlayerBar>
  );

  return (
    <main className="game">
      <header className="game-bar">
        <a className="icon-btn" href="#online" aria-label="Back to online play">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <h1>KhanalChess</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      <section className="board-col">
        {bar(top)}
        <div className="board-wrap">
          <Board
            squares={squares}
            selected={selected}
            lastMove={current.lastMove}
            targets={targets}
            check={check}
            glides={current.glides}
            moveKey={history.length}
            flipped={flipped}
            disabled={locked}
            canDrag={(index) => !locked && colorOf(squares[index]) === turn}
            onSquare={onSquare}
            onPick={(index) => setSelected(index)}
            onDrop={(from, to) => attempt(from, to, false)}
          />
          {promotion && (
            <PromotionPicker
              color={turn}
              onPick={(type) => {
                const p = promotion;
                setPromotion(null);
                play(p.from, p.to, p.slide, type);
              }}
              onCancel={() => {
                setPromotion(null);
                setSelected(null);
              }}
            />
          )}
        </div>
        {bar(bottom)}
      </section>

      <section className="side">
        <p className="status" role="status">{statusLine}</p>
        {over && myChange !== null && (
          <p className="rating-note">
            Rating {game[myColor].rating} ({myChange >= 0 ? "+" : ""}{myChange})
          </p>
        )}
        <p className="message" aria-live="polite">{message}</p>
        {theyOffered && !over && (
          <div className="offer" role="alert">
            <span>{opponent.display_name} offers a draw.</span>
            <button type="button" className="chip chip-gold" onClick={() => action({ type: "draw", game: id, action: "accept" })}>
              Accept
            </button>
            <button type="button" className="chip" onClick={() => action({ type: "draw", game: id, action: "decline" })}>
              Decline
            </button>
          </div>
        )}
        {canClaim && (
          <div className="offer" role="alert">
            <span>{opponent.display_name} has left the game.</span>
            <button type="button" className="chip chip-gold" onClick={() => action({ type: "claim", game: id })}>
              Claim the win
            </button>
          </div>
        )}
        {over && rematch && (
          <div className="offer" role="alert">
            {theyAskedRematch ? (
              <>
                <span>{opponent.display_name} wants a rematch.</span>
                <button type="button" className="chip chip-gold" disabled={rematchBusy} onClick={() => void onRematch()}>
                  Accept
                </button>
                <button type="button" className="chip" onClick={() => void dropRematch()}>
                  Decline
                </button>
              </>
            ) : (
              <>
                <span>Rematch asked. Waiting for {opponent.display_name}.</span>
                <button type="button" className="chip" onClick={() => void dropRematch()}>
                  Cancel
                </button>
              </>
            )}
          </div>
        )}
        <nav className="actions" aria-label="Game actions">
          {over ? (
            <button
              type="button"
              className="action-new"
              disabled={rematchBusy || (rematch !== null && !theyAskedRematch)}
              onClick={() => void onRematch()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5" /></svg>
              {theyAskedRematch ? "Accept rematch" : rematch ? "Rematch asked" : "Rematch"}
            </button>
          ) : (
            <button
              type="button"
              className="action-new"
              disabled={iOffered || status !== "open"}
              onClick={() => action({ type: "draw", game: id, action: "offer" })}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M5 7h14M5 17h14" /></svg>
              {iOffered ? "Draw offered" : "Offer draw"}
            </button>
          )}
          <button type="button" onClick={() => setFlipped(!flipped)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
            Flip
          </button>
          {over ? (
            <button type="button" onClick={() => (window.location.hash = "#online")}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              New game
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmResign(true)} disabled={status !== "open"}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
              Resign
            </button>
          )}
        </nav>
        {confirmResign && !over && (
          <ConfirmDialog
            title="Resign?"
            text={`Are you sure you want to resign? ${opponent.display_name} wins and both ratings move.`}
            confirm="Resign"
            cancel="Keep playing"
            onConfirm={resign}
            onCancel={() => setConfirmResign(false)}
          />
        )}
        <MoveList moves={history.slice(1).map((p) => p.san ?? "")} />
        <Chat
          messages={lines}
          playerName={me.display_name}
          otherName={opponent.display_name}
          note="Sent over an encrypted connection and never saved."
          onSend={(text) => action({ type: "chat", game: id, text })}
        />
      </section>
    </main>
  );
}

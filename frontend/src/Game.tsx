import { Chess, type Move } from "chess.js";
import { useMemo, useRef, useState } from "react";
import { ApiError, postBotMove, postMove } from "./api";
import Board, { type Glide } from "./Board";
import Chat, { type ChatMessage } from "./Chat";
import { colorOf, parseFen, squareIndex, squareName, START_FEN, type Color } from "./fen";
import MoveList from "./MoveList";
import NewGame, { type SideChoice } from "./NewGame";
import Piece from "./Pieces";
import { botLine, botReply, eventFor, type BotEvent } from "./quips";

export type Mode = "bot" | "friend";

type Position = {
  fen: string;
  lastMove: [number, number] | null;
  san: string | null;
  // Pieces that slide into place when this position is shown.
  glides: Glide[];
};

type Outcome = { winner: Color | null; reason: string };

const START: Position = { fen: START_FEN, lastMove: null, san: null, glides: [] };
const LEVELS = ["Easy", "Medium", "Hard"];
const PROMOTIONS = ["q", "r", "b", "n"] as const;
const PROMOTION_NAMES = { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" };

// The position after a move. A dragged piece is already where it lands, so
// only clicked and bot moves slide; in castling the rook always slides.
function after(move: Move, fen: string, slide: boolean): Position {
  const from = squareIndex(move.from);
  const to = squareIndex(move.to);
  const glides: Glide[] = slide ? [{ from, to }] : [];
  const rank = move.to[1];
  if (move.flags.includes("k")) glides.push({ from: squareIndex(`h${rank}`), to: squareIndex(`f${rank}`) });
  if (move.flags.includes("q")) glides.push({ from: squareIndex(`a${rank}`), to: squareIndex(`d${rank}`) });
  return { fen, lastMove: [from, to], san: move.san, glides };
}

// How the game ended, if it has. The server checks the same rules.
function outcomeOf(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { winner: chess.turn() === "w" ? "b" : "w", reason: "Checkmate" };
  if (chess.isStalemate()) return { winner: null, reason: "Stalemate" };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: "Insufficient material" };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: "Fifty-move rule" };
  return null;
}

function PlayerBar({ name, active }: { name: string; active: boolean }) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {active && <span className="player-turn">to move</span>}
    </div>
  );
}

// One game, against KhanalBot or a friend on the same device. Moves show at
// once; the server checks each one and has the final word.
export default function Game({ mode, playerName }: { mode: Mode; playerName: string }) {
  const [history, setHistory] = useState<Position[]>([START]);
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [thinking, setThinking] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [level, setLevel] = useState(2);
  const [side, setSide] = useState<Color>("w");
  const [sideChoice, setSideChoice] = useState<SideChoice>("w");
  // The New game panel: open before a bot game, and after New game.
  const [panel, setPanel] = useState<"first" | "again" | null>(mode === "bot" ? "first" : null);
  const [promotion, setPromotion] = useState<{ from: number; to: number; slide: boolean } | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const nextId = useRef(0);

  const current = history[history.length - 1];
  const chess = useMemo(() => new Chess(current.fen), [current.fen]);
  const { squares, turn } = parseFen(current.fen);
  const outcome = outcomeOf(chess);
  const gameOver = outcome !== null;
  const botsTurn = mode === "bot" && turn !== side;
  const locked = botsTurn || gameOver || thinking || panel !== null || promotion !== null;

  // Where the selected piece may go, worked out on the spot for instant hints.
  const targets = useMemo(() => {
    if (selected === null) return new Set<number>();
    const moves = chess.moves({ square: squareName(selected) as never, verbose: true });
    return new Set(moves.map((m) => squareIndex(m.to)));
  }, [chess, selected]);
  const check = chess.inCheck() ? squares.indexOf(turn === "w" ? "K" : "k") : null;

  function say(from: ChatMessage["from"], text: string) {
    const id = nextId.current++;
    setChat((messages) => [...messages, { id, from, text }]);
  }

  // KhanalBot's reaction to a move: the game's end, a check or a capture.
  function react(san: string, byBot: boolean, ended: Outcome | null) {
    if (mode !== "bot") return;
    let event: BotEvent | null;
    if (ended) event = !ended.winner ? "draw" : ended.winner === side ? "you-win" : "bot-wins";
    else event = eventFor(san, byBot);
    if (event) say("bot", botLine(event));
  }

  function sendChat(text: string) {
    say("you", text);
    setTimeout(() => say("bot", botReply(text)), 600);
  }

  function failed(error: unknown) {
    setMessage(
      error instanceof ApiError && error.status === 401
        ? "Your sign-in has ended. Go back to the menu and sign in again."
        : "Could not reach the server. Your move was taken back; try again.",
    );
  }

  // The bot's move from a position, ready to slide in.
  function botPosition(fen: string, uci: string) {
    const game = new Chess(fen);
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { position: after(move, game.fen(), true), game, move };
  }

  async function play(from: number, to: number, slide: boolean, promote?: string) {
    const before = history;
    const fen = current.fen;
    const game = new Chess(fen);
    let move: Move;
    try {
      move = game.move({ from: squareName(from), to: squareName(to), promotion: promote });
    } catch {
      setSelected(null);
      return;
    }
    // Show the move straight away, then let the server confirm it.
    const mine = after(move, game.fen(), slide);
    const next = [...before, mine];
    const ended = outcomeOf(game);
    setHistory(next);
    setSelected(null);
    setMessage("");
    react(move.san, false, ended);

    const uci = move.from + move.to + (move.promotion ?? "");
    try {
      if (mode === "friend") {
        const answer = await postMove(fen, uci);
        if (!answer.valid) {
          setHistory(before);
          setMessage("The server did not accept that move.");
        }
        return;
      }
      if (ended) return;
      setThinking(true);
      // One request: the server checks your move and answers with the bot's.
      const reply = await postBotMove(fen, level, uci);
      if (reply.move) {
        const bot = botPosition(mine.fen, reply.move);
        setHistory([...next, bot.position]);
        react(bot.move.san, true, outcomeOf(bot.game));
      }
    } catch (error) {
      setHistory(before);
      failed(error);
    } finally {
      setThinking(false);
    }
  }

  // A move from the board; a promoting pawn asks which piece first.
  function attempt(from: number, to: number, slide: boolean) {
    const options = chess.moves({ square: squareName(from) as never, verbose: true });
    const move = options.find((m) => squareIndex(m.to) === to);
    if (!move) {
      setSelected(null);
      return;
    }
    if (move.promotion) setPromotion({ from, to, slide });
    else void play(from, to, slide);
  }

  function onSquare(index: number) {
    if (locked) return;
    if (colorOf(squares[index]) === turn) {
      setSelected(index === selected ? null : index);
      setMessage("");
      return;
    }
    if (selected === null) return;
    attempt(selected, index, true);
  }

  async function botOpens(lvl: number) {
    setThinking(true);
    try {
      const reply = await postBotMove(START_FEN, lvl);
      if (reply.move) setHistory([START, botPosition(START_FEN, reply.move).position]);
    } catch (error) {
      failed(error);
    } finally {
      setThinking(false);
    }
  }

  function start(lvl: number, choice: SideChoice) {
    const mySide: Color = choice === "random" ? (Math.random() < 0.5 ? "w" : "b") : choice;
    setLevel(lvl);
    setSideChoice(choice);
    setSide(mySide);
    setFlipped(mySide === "b");
    setHistory([START]);
    setSelected(null);
    setMessage("");
    setPromotion(null);
    setPanel(null);
    if (mode === "bot") {
      say("bot", botLine("start"));
      if (mySide === "b") void botOpens(lvl);
    }
  }

  // Undo goes back to the last position where it was your turn; against
  // the bot that takes back its reply as well.
  function undoLength(): number {
    if (history.length === 1 || thinking) return 0;
    if (mode === "friend") return history.length - 1;
    for (let i = history.length - 2; i >= 0; i--) {
      if (parseFen(history[i].fen).turn === side) return i + 1;
    }
    return 0;
  }

  function undo() {
    const keep = undoLength();
    if (!keep) return;
    setHistory(history.slice(0, keep).map((p, i) => (i === keep - 1 ? { ...p, glides: [] } : p)));
    setSelected(null);
    setMessage("");
  }

  const bot = `KhanalBot · ${LEVELS[level - 1]}`;
  const names: Record<Color, string> =
    mode === "bot"
      ? side === "w"
        ? { w: playerName, b: bot }
        : { w: bot, b: playerName }
      : { w: "White", b: "Black" };
  const status = outcome
    ? `${outcome.reason}: ${outcome.winner ? `${outcome.winner === "w" ? "White" : "Black"} wins` : "a draw"}`
    : thinking
      ? "KhanalBot is thinking…"
      : `${turn === "w" ? "White" : "Black"} to move`;
  const top: Color = flipped ? "w" : "b";
  const bottom: Color = top === "w" ? "b" : "w";
  const inProgress = history.length > 1 && !gameOver;

  return (
    <main className="game">
      <header className="game-bar">
        <a className="icon-btn" href="#" aria-label="Back to menu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <h1>KhanalChess</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      <section className="board-col">
        <PlayerBar name={names[top]} active={!gameOver && turn === top} />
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
            <div className="promotion" role="dialog" aria-label="Promote the pawn to">
              {PROMOTIONS.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-label={PROMOTION_NAMES[type]}
                  onClick={() => {
                    const p = promotion;
                    setPromotion(null);
                    void play(p.from, p.to, p.slide, type);
                  }}
                >
                  <Piece type={type} color={turn} />
                </button>
              ))}
              <button
                type="button"
                className="promotion-cancel"
                onClick={() => {
                  setPromotion(null);
                  setSelected(null);
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        <PlayerBar name={names[bottom]} active={!gameOver && turn === bottom} />
      </section>

      <section className="side">
        <p className={gameOver || thinking ? "status" : "status quiet"} role="status">{status}</p>
        <p className="message" aria-live="polite">{message}</p>
        <nav className="actions" aria-label="Game actions">
          <button type="button" className="action-new" onClick={() => setPanel("again")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            New game
          </button>
          <button type="button" onClick={() => setFlipped(!flipped)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
            Flip
          </button>
          <button type="button" onClick={undo} disabled={!undoLength()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
            Undo
          </button>
        </nav>
        <MoveList moves={history.slice(1).map((p) => p.san ?? "")} />
        {mode === "bot" && <Chat messages={chat} playerName={playerName} onSend={sendChat} />}
      </section>

      {panel && (
        <NewGame
          mode={mode}
          level={level}
          side={sideChoice}
          inProgress={inProgress}
          canCancel={panel === "again"}
          onStart={start}
          onCancel={() => setPanel(null)}
        />
      )}
    </main>
  );
}

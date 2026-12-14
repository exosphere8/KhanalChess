import { Chess, type Move } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  getCurrentGame,
  playGameMove,
  postMove,
  resignGame,
  startGame,
  type ServerGame,
} from "./api";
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

// Every position of a game, from its moves in UCI, without slides.
function replay(moves: string[]): Position[] {
  const game = new Chess();
  const positions = [START];
  for (const uci of moves) {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    positions.push(after(move, game.fen(), false));
  }
  return positions;
}

const REASONS: Record<string, string> = {
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  "insufficient material": "Insufficient material",
  "threefold repetition": "Threefold repetition",
  "fivefold repetition": "Fivefold repetition",
  "fifty moves": "Fifty-move rule",
  "seventyfive moves": "Seventy-five-move rule",
  resignation: "Resignation",
};

// How a rated game ended, as the server decided it.
function serverOutcome(game: ServerGame): Outcome | null {
  if (game.status === "playing") return null;
  const mine: Color = game.color === "white" ? "w" : "b";
  const theirs: Color = mine === "w" ? "b" : "w";
  const winner = game.status === "won" ? mine : game.status === "lost" ? theirs : null;
  return { winner, reason: REASONS[game.reason ?? ""] ?? "Game over" };
}

// "Rating 1216 (+16)" after a rated game.
function ratingNote(game: ServerGame): string {
  const change = game.rating_change ?? 0;
  return `Rating ${game.rating} (${change >= 0 ? "+" : ""}${change})`;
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
// once; the server checks each one and has the final word. Games against
// KhanalBot are rated and kept on the server, so a refresh picks them up.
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
  const [panel, setPanel] = useState<"first" | "again" | null>(null);
  // Bot games: the server's game id, its verdict, and the rating it gave.
  const [gameId, setGameId] = useState<number | null>(null);
  const [ended, setEnded] = useState<Outcome | null>(null);
  const [rating, setRating] = useState("");
  const [loading, setLoading] = useState(mode === "bot");
  const [confirmResign, setConfirmResign] = useState(false);
  const [promotion, setPromotion] = useState<{ from: number; to: number; slide: boolean } | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const nextId = useRef(0);

  const current = history[history.length - 1];
  const chess = useMemo(() => new Chess(current.fen), [current.fen]);
  const { squares, turn } = parseFen(current.fen);
  const outcome = ended ?? outcomeOf(chess);
  const gameOver = outcome !== null;
  const botsTurn = mode === "bot" && turn !== side;
  const locked =
    loading || botsTurn || gameOver || thinking || panel !== null || promotion !== null;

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

  // Show a rated game as the server has it.
  function load(game: ServerGame) {
    const mySide: Color = game.color === "white" ? "w" : "b";
    setGameId(game.id);
    setLevel(game.level);
    setSide(mySide);
    setFlipped(mySide === "b");
    setHistory(replay(game.moves));
    setEnded(serverOutcome(game));
    setRating(game.status === "playing" ? "" : ratingNote(game));
    setSelected(null);
    setPromotion(null);
    setConfirmResign(false);
  }

  // Against KhanalBot, carry on with an unfinished game, or offer a new one.
  useEffect(() => {
    if (mode !== "bot") return;
    let live = true;
    getCurrentGame()
      .then(({ game }) => {
        if (!live) return;
        if (game) {
          load(game);
          say("bot", "Welcome back. Your game is where you left it.");
        } else setPanel("first");
      })
      .catch((error) => {
        if (!live) return;
        failed(error);
        setPanel("first");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
    // Runs once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const over = outcomeOf(game);
    setHistory(next);
    setSelected(null);
    setMessage("");
    setConfirmResign(false);
    react(move.san, false, over);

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
      if (gameId === null) return;
      setThinking(true);
      // One request: the server checks your move and answers with the bot's.
      const { game: saved, reply } = await playGameMove(gameId, uci);
      const result = serverOutcome(saved);
      if (reply) {
        const bot = botPosition(mine.fen, reply);
        setHistory([...next, bot.position]);
        react(bot.move.san, true, result);
      } else if (!over) {
        react(move.san, false, result);
      }
      if (result) {
        setEnded(result);
        setRating(ratingNote(saved));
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

  async function start(lvl: number, choice: SideChoice) {
    const mySide: Color = choice === "random" ? (Math.random() < 0.5 ? "w" : "b") : choice;
    setSideChoice(choice);
    setMessage("");
    setPanel(null);
    if (mode === "friend") {
      setSide(mySide);
      setFlipped(false);
      setHistory([START]);
      setSelected(null);
      setPromotion(null);
      return;
    }
    // The server starts the game; as Black, it brings the bot's first move.
    setThinking(true);
    try {
      const game = await startGame(lvl, mySide === "w" ? "white" : "black");
      load(game);
      if (game.moves.length) {
        // Slide the bot's opening move in.
        setHistory([START, botPosition(START_FEN, game.moves[0]).position]);
      }
      say("bot", botLine("start"));
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 401
          ? "Your sign-in has ended. Go back to the menu and sign in again."
          : "Could not start the game. Try again.",
      );
      setPanel(gameId === null ? "first" : "again");
    } finally {
      setThinking(false);
    }
  }

  // Give up a rated game: it counts as a loss. The first press asks.
  async function resign() {
    if (gameId === null || gameOver || thinking) return;
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }
    setConfirmResign(false);
    setThinking(true);
    try {
      const game = await resignGame(gameId);
      setEnded(serverOutcome(game));
      setRating(ratingNote(game));
      say("bot", botLine("bot-wins"));
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 401
          ? "Your sign-in has ended. Go back to the menu and sign in again."
          : "Could not reach the server. Try again.",
      );
    } finally {
      setThinking(false);
    }
  }

  // Undo takes back the last move, in games on one device. Rated games
  // against KhanalBot have no undo.
  function undoLength(): number {
    if (mode === "bot" || history.length === 1 || thinking) return 0;
    return history.length - 1;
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
  const winnerName = (winner: Color) =>
    mode === "bot" ? (winner === side ? "you win" : "KhanalBot wins") : `${winner === "w" ? "White" : "Black"} wins`;
  const status = outcome
    ? `${outcome.reason}: ${outcome.winner ? winnerName(outcome.winner) : "a draw"}`
    : loading
      ? "Loading your game…"
      : thinking
        ? "KhanalBot is thinking…"
        : `${turn === "w" ? "White" : "Black"} to move`;
  const top: Color = flipped ? "w" : "b";
  const bottom: Color = top === "w" ? "b" : "w";
  // Against KhanalBot a game counts from the first move, even the bot's.
  const inProgress = (mode === "bot" ? gameId !== null : history.length > 1) && !gameOver;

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
        <p className={gameOver || thinking || loading ? "status" : "status quiet"} role="status">
          {status}
        </p>
        {rating && <p className="rating-note">{rating}</p>}
        <p className="message" aria-live="polite">{message}</p>
        <nav className="actions" aria-label="Game actions">
          <button
            type="button"
            className="action-new"
            onClick={() => setPanel("again")}
            disabled={loading || thinking}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            New game
          </button>
          <button type="button" onClick={() => setFlipped(!flipped)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
            Flip
          </button>
          {mode === "bot" ? (
            <button
              type="button"
              className={confirmResign ? "action-confirm" : undefined}
              onClick={() => void resign()}
              disabled={gameId === null || gameOver || thinking || loading}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
              {confirmResign ? "Sure?" : "Resign"}
            </button>
          ) : (
            <button type="button" onClick={undo} disabled={!undoLength()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
              Undo
            </button>
          )}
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
          rated={mode === "bot"}
          onStart={start}
          onCancel={() => setPanel(null)}
        />
      )}
    </main>
  );
}

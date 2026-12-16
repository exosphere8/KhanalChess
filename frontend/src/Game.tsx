import { Chess, type Move } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  getCurrentGame,
  playGameMove,
  postMove,
  resignGame,
  startGame,
  type ServerGame,
} from "./api";
import Board from "./Board";
import ConfirmDialog from "./ConfirmDialog";
import Chat, { type ChatMessage } from "./Chat";
import { colorOf, parseFen, squareIndex, squareName, START_FEN, type Color } from "./fen";
import GameOver from "./GameOver";
import MoveList from "./MoveList";
import MoveNav from "./MoveNav";
import { useOpening } from "./opening";
import { useSettings } from "./settings";
import { useEndSound, useMoveSounds } from "./useGameSounds";
import NewGame, { type SideChoice } from "./NewGame";
import FunFacts from "./FunFacts";
import PlayerBar from "./PlayerBar";
import RatingStakes from "./RatingStakes";
import { after, material, outcomeOf, playOn, REASONS, replay, START, type Outcome, type Position } from "./positions";
import PromotionPicker from "./PromotionPicker";
import { botLine, botReply, eventFor, type BotEvent } from "./quips";
import { waitForBot } from "./botPace";

export type Mode = "bot" | "friend";

const LEVELS = ["Easy", "Medium", "Hard"];
// KhanalBot's rating at each level, as the server rates it (backend/games.py).
export const BOT_RATINGS = [800, 1200, 1600];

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
  // Your rating in bot games, as the server last gave it.
  const [myRating, setMyRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(mode === "bot");
  const [confirmResign, setConfirmResign] = useState(false);
  const [promotion, setPromotion] = useState<{ from: number; to: number; slide: boolean } | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  // The move the board shows while you look back; null follows the game.
  const [view, setView] = useState<number | null>(null);
  const [overOpen, setOverOpen] = useState(false);
  const wasPlaying = useRef(false);
  const nextId = useRef(0);
  const settings = useSettings();

  const current = history[history.length - 1];
  const chess = useMemo(() => new Chess(current.fen), [current.fen]);
  const { turn } = parseFen(current.fen);
  const shownIndex = view === null ? history.length - 1 : Math.min(view, history.length - 1);
  const shown = history[shownIndex];
  const viewing = shownIndex < history.length - 1;
  const { squares } = parseFen(shown.fen);
  const outcome = ended ?? outcomeOf(chess);
  const gameOver = outcome !== null;
  const botsTurn = mode === "bot" && turn !== side;
  const locked =
    loading || botsTurn || gameOver || thinking || panel !== null || promotion !== null || viewing;

  const sans = useMemo(() => history.map((p) => p.san), [history]);
  useMoveSounds(sans, shownIndex);
  const endSound = !outcome ? null : !outcome.winner ? "draw" : mode === "friend" || outcome.winner === side ? "win" : "lose";
  useEndSound(endSound);
  const fens = useMemo(() => history.slice(0, shownIndex + 1).map((p) => p.fen), [history, shownIndex]);
  const opening = useOpening(fens);

  // The end-of-game card opens when a game you are playing ends.
  useEffect(() => {
    if (!gameOver) {
      wasPlaying.current = true;
      return;
    }
    if (!wasPlaying.current) return;
    wasPlaying.current = false;
    const timer = setTimeout(() => setOverOpen(true), 450);
    return () => clearTimeout(timer);
  }, [gameOver]);

  const goTo = useCallback(
    (index: number) => {
      setView(index >= history.length - 1 ? null : index);
      setSelected(null);
    },
    [history.length],
  );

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
    setMyRating(game.rating);
    setSelected(null);
    setPromotion(null);
    setConfirmResign(false);
    setView(null);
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
      const asked = Date.now();
      // One request: the server checks your move and answers with the bot's.
      const { game: saved, reply } = await playGameMove(gameId, uci);
      const result = serverOutcome(saved);
      if (reply) {
        await waitForBot(asked);
        const bot = playOn(mine.fen, reply);
        setHistory([...next, bot.position]);
        react(bot.move.san, true, result);
      } else if (!over) {
        react(move.san, false, result);
      }
      if (result) {
        setEnded(result);
        setRating(ratingNote(saved));
        setMyRating(saved.rating);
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
    if (move.promotion && settings.autoQueen) void play(from, to, slide, "q");
    else if (move.promotion) setPromotion({ from, to, slide });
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
    setView(null);
    setOverOpen(false);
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
      const asked = Date.now();
      const game = await startGame(lvl, mySide === "w" ? "white" : "black");
      load(game);
      if (game.moves.length) {
        // The board starts empty; the bot's opening move slides in once it
        // has thought.
        setHistory([START]);
        await waitForBot(asked);
        setHistory([START, playOn(START_FEN, game.moves[0]).position]);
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

  // Give up a rated game: it counts as a loss. The dialog asks first;
  // then the game is over and you go back home.
  async function resign() {
    setConfirmResign(false);
    if (gameId === null || gameOver || thinking) return;
    setThinking(true);
    try {
      await resignGame(gameId);
      window.location.hash = "#";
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
  const botRating = BOT_RATINGS[level - 1];
  const ratings: Record<Color, number | null> =
    mode === "bot" && myRating !== null
      ? side === "w"
        ? { w: myRating, b: botRating }
        : { w: botRating, b: myRating }
      : { w: null, b: null };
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
  const mat = material(shown.fen);
  const taken = (color: Color) => ({
    pieces: mat[color],
    color: (color === "w" ? "b" : "w") as Color,
    plus: color === "w" ? mat.diff : -mat.diff,
  });
  const moves = history.slice(1).map((p) => p.uci ?? "");
  const review = () => {
    if (mode === "bot" && gameId !== null) window.location.hash = `#review/bot/${gameId}/report`;
    else window.location.hash = `#analysis/${moves.join(".")}`;
  };
  let overTitle = "";
  let tone: "win" | "loss" | "draw" = "draw";
  if (outcome) {
    if (!outcome.winner) overTitle = "Draw";
    else if (mode === "friend") {
      overTitle = `${outcome.winner === "w" ? "White" : "Black"} wins`;
      tone = "win";
    } else if (outcome.winner === side) {
      overTitle = "You won!";
      tone = "win";
    } else {
      overTitle = "KhanalBot wins";
      tone = "loss";
    }
  }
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
        <PlayerBar name={names[top]} rating={ratings[top]} active={!gameOver && turn === top} taken={taken(top)} />
        <div className="board-wrap">
          <Board
            squares={squares}
            selected={selected}
            lastMove={shown.lastMove}
            targets={viewing ? new Set() : targets}
            check={viewing ? null : check}
            glides={shown.glides}
            moveKey={shownIndex}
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
                void play(p.from, p.to, p.slide, type);
              }}
              onCancel={() => {
                setPromotion(null);
                setSelected(null);
              }}
            />
          )}
        </div>
        <PlayerBar name={names[bottom]} rating={ratings[bottom]} active={!gameOver && turn === bottom} taken={taken(bottom)} />
        <MoveNav index={shownIndex} last={history.length - 1} onGo={goTo} />
      </section>

      <section className="side">
        <p className={gameOver || thinking || loading ? "status" : "status quiet"} role="status">
          {status}
        </p>
        {opening && (
          <p className="opening">
            <b>{opening.eco}</b>
            {opening.name}
          </p>
        )}
        {viewing && (
          <p className="viewing-note">
            Looking back at move {shownIndex}.
            <button type="button" onClick={() => goTo(history.length - 1)}>Back to the game</button>
          </p>
        )}
        {rating && <p className="rating-note">{rating}</p>}
        {mode === "bot" && !gameOver && !loading && gameId !== null && myRating !== null && (
          <RatingStakes rating={myRating} opponent={botRating} />
        )}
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
              onClick={() => setConfirmResign(true)}
              disabled={gameId === null || gameOver || thinking || loading}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
              Resign
            </button>
          ) : (
            <button type="button" onClick={undo} disabled={!undoLength()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
              Undo
            </button>
          )}
        </nav>
        {confirmResign && (
          <ConfirmDialog
            title="Resign?"
            text="Are you sure you want to resign? It counts as a loss and moves your rating."
            confirm="Resign"
            cancel="Keep playing"
            onConfirm={() => void resign()}
            onCancel={() => setConfirmResign(false)}
          />
        )}
        {gameOver && (
          <button type="button" className="btn review-btn" onClick={review}>
            {mode === "bot" ? "Review this game" : "Analyse this game"}
          </button>
        )}
        <MoveList moves={history.slice(1).map((p) => p.san ?? "")} current={shownIndex - 1} onPick={(i) => goTo(i + 1)} />
        {mode === "bot" && !gameOver && !loading && settings.funFacts && <FunFacts />}
        {mode === "bot" && <Chat messages={chat} playerName={playerName} onSend={sendChat} />}
      </section>

      {overOpen && outcome && (
        <GameOver
          title={overTitle}
          reason={outcome.reason}
          rating={rating || undefined}
          tone={tone}
          onClose={() => setOverOpen(false)}
          actions={[
            { label: "New game", primary: true, onClick: () => { setOverOpen(false); setPanel("again"); } },
            { label: mode === "bot" ? "Review game" : "Analyse game", onClick: review },
            { label: "Home", onClick: () => (window.location.hash = "#") },
          ]}
        />
      )}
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

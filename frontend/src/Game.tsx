import { useState } from "react";
import { ApiError, postBotMove, postMove, type Result } from "./api";
import Board from "./Board";
import { colorOf, parseFen, squareIndex, START_FEN, toUci } from "./fen";

export type Mode = "bot" | "friend";

type Position = { fen: string; lastMove: [number, number] | null; result: Result | null };

const START: Position = { fen: START_FEN, lastMove: null, result: null };
const LEVELS = ["Easy", "Medium", "Hard"];

function PlayerBar({ name, active }: { name: string; active: boolean }) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {active && <span className="player-turn">to move</span>}
    </div>
  );
}

function describe(result: Result): string {
  const reason = result.reason.charAt(0).toUpperCase() + result.reason.slice(1);
  if (!result.winner) return `${reason}: a draw`;
  return `${reason}: ${result.winner === "white" ? "White" : "Black"} wins`;
}

// One game, against the bot or a friend on the same device. The backend
// judges every move; Undo steps back through positions it already accepted.
export default function Game({ mode, playerName }: { mode: Mode; playerName: string }) {
  const [history, setHistory] = useState<Position[]>([START]);
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [level, setLevel] = useState(2);

  const { fen, lastMove, result } = history[history.length - 1];
  const { squares, turn } = parseFen(fen);
  const gameOver = result !== null;
  const botsTurn = mode === "bot" && turn === "b";

  function failed(error: unknown) {
    setMessage(
      error instanceof ApiError && error.status === 401
        ? "Your sign-in has ended. Go back to the menu and sign in again."
        : "Could not reach the server. Try again.",
    );
  }

  async function onSquare(index: number) {
    if (botsTurn) return;
    if (colorOf(squares[index]) === turn) {
      setSelected(index === selected ? null : index);
      setMessage("");
      return;
    }
    if (selected === null) return;

    const from = selected;
    setSelected(null);
    setWaiting(true);
    try {
      const answer = await postMove(fen, toUci(squares, from, index));
      if (!answer.valid) {
        setMessage("That move is not legal.");
        return;
      }
      setMessage("");
      let next = [...history, { fen: answer.fen, lastMove: [from, index] as [number, number], result: answer.result }];
      setHistory(next);
      if (mode === "bot" && !answer.game_over) {
        const reply = await postBotMove(answer.fen, level);
        const move: [number, number] = [squareIndex(reply.move.slice(0, 2)), squareIndex(reply.move.slice(2, 4))];
        next = [...next, { fen: reply.fen, lastMove: move, result: reply.result }];
        setHistory(next);
      }
    } catch (error) {
      failed(error);
    } finally {
      setWaiting(false);
    }
  }

  function newGame() {
    setHistory([START]);
    setSelected(null);
    setMessage("");
  }

  function undo() {
    // Against the bot, go back to your own turn: drop its reply as well.
    let keep = history.length - 1;
    if (mode === "bot" && keep > 1 && parseFen(history[keep - 1].fen).turn === "b") keep -= 1;
    setHistory(history.slice(0, keep));
    setSelected(null);
    setMessage("");
  }

  const names = mode === "bot"
    ? { w: playerName, b: `KhanalBot · ${LEVELS[level - 1]}` }
    : { w: "White", b: "Black" };
  const status = result
    ? describe(result)
    : botsTurn && waiting
      ? "KhanalBot is thinking…"
      : `${turn === "w" ? "White" : "Black"} to move`;
  const top = flipped ? "w" : "b";
  const bottom = top === "w" ? "b" : "w";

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
        <Board
          squares={squares}
          selected={selected}
          lastMove={lastMove}
          flipped={flipped}
          disabled={waiting || gameOver}
          onSquare={onSquare}
        />
        <PlayerBar name={names[bottom]} active={!gameOver && turn === bottom} />
      </section>

      <section className="side">
        <p className={gameOver || waiting ? "status" : "status quiet"} role="status">{status}</p>
        <p className="message" aria-live="polite">{message}</p>
        {mode === "bot" && (
          <div className="levels" role="group" aria-label="Bot level">
            {LEVELS.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={level === i + 1}
                onClick={() => setLevel(i + 1)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <nav className="actions" aria-label="Game actions">
          <button type="button" onClick={newGame}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            New game
          </button>
          <button type="button" onClick={() => setFlipped(!flipped)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
            Flip
          </button>
          <button type="button" onClick={undo} disabled={history.length === 1 || waiting}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
            Undo
          </button>
        </nav>
      </section>
    </main>
  );
}

import { useState } from "react";
import { postMove } from "./api";
import Board from "./Board";
import { colorOf, parseFen, START_FEN, toUci } from "./fen";

type Position = { fen: string; lastMove: [number, number] | null };

const START: Position = { fen: START_FEN, lastMove: null };

function PlayerBar({ name, active }: { name: string; active: boolean }) {
  return (
    <div className={active ? "player active" : "player"}>
      <span className="player-dot" aria-hidden="true" />
      <span className="player-name">{name}</span>
      {active && <span className="player-turn">to move</span>}
    </div>
  );
}

// Two players on one device. The board only changes when the backend says
// the move is legal; Undo steps back through positions it already accepted.
export default function Game() {
  const [history, setHistory] = useState<Position[]>([START]);
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [flipped, setFlipped] = useState(false);

  const { fen, lastMove } = history[history.length - 1];
  const { squares, turn } = parseFen(fen);

  async function onSquare(index: number) {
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
      const result = await postMove(fen, toUci(squares, from, index));
      if (result.valid) {
        setHistory([...history, { fen: result.fen, lastMove: [from, index] }]);
        setGameOver(result.game_over);
        setMessage("");
      } else {
        setMessage("That move is not legal.");
      }
    } catch {
      setMessage("Could not reach the server. Try again.");
    } finally {
      setWaiting(false);
    }
  }

  function newGame() {
    setHistory([START]);
    setSelected(null);
    setMessage("");
    setGameOver(false);
  }

  function undo() {
    setHistory(history.slice(0, -1));
    setSelected(null);
    setMessage("");
    setGameOver(false);
  }

  const status = gameOver ? "Game over" : `${turn === "w" ? "White" : "Black"} to move`;
  const top = flipped ? "w" : "b";
  const name = (c: string) => (c === "w" ? "White" : "Black");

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
        <PlayerBar name={name(top)} active={!gameOver && turn === top} />
        <Board
          squares={squares}
          selected={selected}
          lastMove={lastMove}
          flipped={flipped}
          disabled={waiting || gameOver}
          onSquare={onSquare}
        />
        <PlayerBar name={name(top === "w" ? "b" : "w")} active={!gameOver && turn !== top} />
      </section>

      <section className="side">
        <p className={gameOver ? "status" : "status quiet"} role="status">{status}</p>
        <p className="message" aria-live="polite">{message}</p>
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

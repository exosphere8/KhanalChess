import { useState } from "react";
import { postMove } from "./api";
import Board from "./Board";
import { colorOf, parseFen, START_FEN, toUci } from "./fen";

// Two players on one device. The board only changes when the backend says
// the move is legal.
export default function Game() {
  const [fen, setFen] = useState(START_FEN);
  const [selected, setSelected] = useState<number | null>(null);
  const [lastMove, setLastMove] = useState<[number, number] | null>(null);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [gameOver, setGameOver] = useState(false);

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
        setFen(result.fen);
        setLastMove([from, index]);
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
    setFen(START_FEN);
    setSelected(null);
    setLastMove(null);
    setMessage("");
    setGameOver(false);
  }

  const status = gameOver ? "Game over" : `${turn === "w" ? "White" : "Black"} to move`;

  return (
    <main className="game">
      <header className="game-bar">
        <a className="btn" href="#">Menu</a>
        <h1>KhanalChess</h1>
        <button type="button" className="btn" onClick={newGame}>New game</button>
      </header>
      <Board
        squares={squares}
        selected={selected}
        lastMove={lastMove}
        disabled={waiting || gameOver}
        onSquare={onSquare}
      />
      <p className="status" role="status">{status}</p>
      <p className="message" aria-live="polite">{message}</p>
    </main>
  );
}

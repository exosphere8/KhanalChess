import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  dailyPuzzle,
  getPuzzle,
  nextPuzzle,
  sendPuzzleResult,
  type PuzzleNext,
  type PuzzleResult,
} from "./api";
import Board from "./Board";
import { colorOf, parseFen, squareIndex, squareName, type Color } from "./fen";
import Icon from "./icons";
import MoveNav from "./MoveNav";
import { playOn, type Position } from "./positions";
import { FREE_PER_DAY, PLANS_START } from "./plans";
import PromotionPicker from "./PromotionPicker";
import { useSettings } from "./settings";
import { play as playSound } from "./sound";
import { useMoveSounds } from "./useGameSounds";

type Phase = "loading" | "watch" | "solve" | "wrong" | "solved" | "late" | "failed";
export type Which = "next" | "daily" | number;

const OTHER_SIDE_DELAY = 450; // ms before the other side answers

// Rated puzzles. The other side's mistake plays first; then find the best
// move, and keep finding it until the win is clear. A wrong move fails the
// puzzle but you may keep trying; a hint makes it unrated.
export default function Puzzles({ which }: { which: Which }) {
  const [data, setData] = useState<PuzzleNext | null>(null);
  const [error, setError] = useState("");
  // On the free plan, out of new puzzles for today.
  const [limited, setLimited] = useState(false);
  const [history, setHistory] = useState<Position[]>([]);
  const [step, setStep] = useState(0); // the index in moves of the next move
  const [phase, setPhase] = useState<Phase>("loading");
  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<{ from: number; to: number } | null>(null);
  const [hint, setHint] = useState<number | null>(null);
  const [hinted, setHinted] = useState(false);
  const [result, setResult] = useState<PuzzleResult | null>(null);
  const [view, setView] = useState<number | null>(null);
  const [session, setSession] = useState({ solved: 0, tried: 0 });
  const recorded = useRef(false);
  const timers = useRef<number[]>([]);
  const settings = useSettings();

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const begin = useCallback((next: PuzzleNext) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    recorded.current = false;
    setData(next);
    setHistory([{ fen: new Chess(next.puzzle.fen).fen(), lastMove: null, san: null, glides: [] }]);
    setStep(0);
    setPhase("watch");
    setSelected(null);
    setHint(null);
    setHinted(false);
    setResult(null);
    setView(null);
    setError("");
    // The other side's mistake, a moment after the board appears.
    timers.current.push(
      window.setTimeout(() => {
        setHistory((h) => [...h, playOn(h[h.length - 1].fen, next.puzzle.moves[0]).position]);
        setStep(1);
        setPhase("solve");
      }, 700),
    );
  }, []);

  const load = useCallback(
    (what: Which) => {
      setPhase("loading");
      setLimited(false);
      const ask = what === "next" ? nextPuzzle() : what === "daily" ? dailyPuzzle() : getPuzzle(what);
      ask.then(begin, (err) => {
        if (err instanceof ApiError && err.status === 402) {
          setLimited(true);
          return;
        }
        setError(
          err instanceof ApiError && err.status === 404
            ? "There is no such puzzle."
            : err instanceof ApiError && err.status === 503
              ? "The puzzles are not ready yet. Try again soon."
              : "Could not load a puzzle. Check your connection.",
        );
      });
    },
    [begin],
  );

  useEffect(() => {
    load(which);
  }, [which, load]);

  const shownIndex = view === null ? history.length - 1 : Math.min(view, history.length - 1);
  const shown = history[shownIndex];
  const sans = useMemo(() => history.map((p) => p.san), [history]);
  useMoveSounds(sans, shownIndex);
  const chess = useMemo(() => (shown ? new Chess(shown.fen) : null), [shown]);

  const targets = useMemo(() => {
    if (selected === null || !chess) return new Set<number>();
    return new Set(chess.moves({ square: squareName(selected) as never, verbose: true }).map((m) => squareIndex(m.to)));
  }, [chess, selected]);

  if (limited) {
    return (
      <main className="screen">
        <section className="card plans-limit" aria-labelledby="limit-title">
          <Icon name="puzzle" />
          <h1 id="limit-title" className="card-title">That's your {FREE_PER_DAY} free puzzles for today</h1>
          <p>New puzzles come back tomorrow. Today's puzzle is always free, and Pro has no limit.</p>
          <a className="btn btn-play" href="#puzzles/daily">Today's puzzle</a>
          <a className="btn" href="#">Back home</a>
        </section>
      </main>
    );
  }
  if (error) {
    return (
      <main className="screen">
        <p className="screen-note">{error}</p>
        <button type="button" className="btn" onClick={() => load("next")}>Try again</button>
      </main>
    );
  }
  if (!data || !shown || !chess) {
    return (
      <main className="screen">
        <p className="screen-note">Finding a puzzle for you…</p>
      </main>
    );
  }

  const { puzzle } = data;
  const solver: Color = new Chess(puzzle.fen).turn() === "w" ? "b" : "w";
  const { squares, turn } = parseFen(shown.fen);
  const viewing = shownIndex < history.length - 1;
  const done = phase === "solved" || phase === "late" || phase === "failed";
  const locked = phase !== "solve" && phase !== "wrong" ? true : viewing || turn !== solver || promotion !== null;

  function record(solved: boolean) {
    if (recorded.current) return;
    recorded.current = true;
    setSession((s) => ({ solved: s.solved + (solved && !hinted ? 1 : 0), tried: s.tried + 1 }));
    sendPuzzleResult(puzzle.id, solved, hinted).then(setResult, () => {});
  }

  // The other side's answer, then your turn again.
  function answer(fen: string, at: number) {
    const reply = puzzle.moves[at];
    later(() => {
      setHistory((h) => [...h, playOn(fen, reply).position]);
      setStep(at + 1);
    }, OTHER_SIDE_DELAY);
  }

  function tryMove(from: number, to: number, promote?: string) {
    const expected = puzzle.moves[step];
    const board = new Chess(shown.fen);
    let move;
    try {
      move = board.move({ from: squareName(from), to: squareName(to), promotion: promote });
    } catch {
      setSelected(null);
      return;
    }
    setSelected(null);
    setHint(null);
    const uci = move.from + move.to + (move.promotion ?? "");
    const last = step === puzzle.moves.length - 1;
    // Any mate counts on the last move; otherwise only the solution move.
    if (uci === expected || (last && board.isCheckmate())) {
      const position = playOn(shown.fen, uci).position;
      setHistory((h) => [...h, position]);
      if (last) {
        setPhase(recorded.current ? "late" : "solved");
        if (!recorded.current) {
          record(true);
          later(() => playSound("correct"), 200);
        }
        setStep(step + 1);
        return;
      }
      setPhase(phase === "wrong" ? "wrong" : "solve");
      setStep(step + 1);
      answer(position.fen, step + 1);
      return;
    }
    // Not the move: show it for a moment, then take it back.
    playSound("wrong");
    const wrong = playOn(shown.fen, uci).position;
    setHistory((h) => [...h, wrong]);
    later(() => setHistory((h) => h.slice(0, -1)), 600);
    setPhase("wrong");
    record(false);
  }

  function attempt(from: number, to: number) {
    const move = chess!.moves({ square: squareName(from) as never, verbose: true }).find((m) => squareIndex(m.to) === to);
    if (!move) {
      setSelected(null);
      return;
    }
    if (move.promotion && settings.autoQueen) tryMove(from, to, "q");
    else if (move.promotion) setPromotion({ from, to });
    else tryMove(from, to);
  }

  function onSquare(index: number) {
    if (locked) return;
    if (colorOf(squares[index]) === turn) {
      setSelected(index === selected ? null : index);
      return;
    }
    if (selected !== null) attempt(selected, index);
  }

  function showHint() {
    setHinted(true);
    setHint(squareIndex(puzzle.moves[step].slice(0, 2)));
  }

  // Play the rest of the solution, one move at a time.
  function showSolution() {
    record(false);
    setPhase("failed");
    setSelected(null);
    setHint(null);
    let fen = history[history.length - 1].fen;
    const rest = puzzle.moves.slice(step);
    rest.forEach((uci, i) => {
      const position = playOn(fen, uci).position;
      fen = position.fen;
      later(() => setHistory((h) => [...h, position]), 500 + i * 700);
    });
    setStep(puzzle.moves.length);
  }

  let note: string;
  if (phase === "watch") note = "Watch the other side's move…";
  else if (phase === "solve") note = `${solver === "w" ? "White" : "Black"} to play. Find the best move.`;
  else if (phase === "wrong") note = "Not the move. Try again, or see the solution.";
  else if (phase === "solved") note = hinted ? "Solved, with a hint." : "Solved!";
  else if (phase === "late") note = "Solved on a later try. Only first tries count.";
  else note = "Here is the solution.";

  const change = result?.rated ? result.change : null;

  return (
    <main className="game puzzles">
      <header className="game-bar">
        <a className="icon-btn" href="#" aria-label="Back to home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <h1>{which === "daily" ? "Daily puzzle" : "Puzzles"}</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      <section className="board-col">
        <div className="puzzle-stats" aria-label="Your puzzle numbers">
          <span>
            <Icon name="puzzle" />
            <strong>{result?.rating ?? data.rating}</strong>
            {change !== null && <em className={change >= 0 ? "up" : "down"}>{change >= 0 ? `+${change}` : change}</em>}
          </span>
          <span title="Solved in a row">
            <Icon name="flame" />
            <strong>{phase === "solved" && !hinted ? data.streak + 1 : done ? 0 : data.streak}</strong>
          </span>
          <span className="puzzle-session">
            {session.solved}/{session.tried} today
          </span>
        </div>
        <div className="board-wrap">
          <Board
            squares={squares}
            selected={selected}
            lastMove={shown.lastMove}
            targets={locked ? new Set() : targets}
            check={chess.inCheck() ? squares.indexOf(turn === "w" ? "K" : "k") : null}
            glides={shown.glides}
            moveKey={shownIndex}
            flipped={solver === "b"}
            disabled={locked}
            marked={hint !== null ? [hint] : []}
            canDrag={(index) => !locked && colorOf(squares[index]) === turn}
            onSquare={onSquare}
            onPick={(index) => setSelected(index)}
            onDrop={(from, to) => attempt(from, to)}
          />
          {promotion && (
            <PromotionPicker
              color={turn}
              onPick={(type) => {
                const p = promotion;
                setPromotion(null);
                tryMove(p.from, p.to, type);
              }}
              onCancel={() => {
                setPromotion(null);
                setSelected(null);
              }}
            />
          )}
        </div>
        {done && <MoveNav index={shownIndex} last={history.length - 1} onGo={(i) => setView(i >= history.length - 1 ? null : i)} />}
      </section>

      <section className="side">
        <p className={`status puzzle-note ${phase}`} role="status">{note}</p>
        <p className="puzzle-meta">
          Puzzle #{puzzle.id} · rated {puzzle.rating}
          {done && puzzle.themes.length > 0 && <> · {puzzle.themes.join(", ")}</>}
        </p>
        <nav className="actions" aria-label="Puzzle actions">
          {done ? (
            <button type="button" className="action-new" onClick={() => load("next")}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              Next puzzle
            </button>
          ) : (
            <button type="button" className="action-new" disabled={phase !== "solve" && phase !== "wrong"} onClick={showHint}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3" /></svg>
              Hint
            </button>
          )}
          <button type="button" disabled={done || phase === "watch"} onClick={showSolution}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6" /></svg>
            Solution
          </button>
          <button type="button" onClick={() => load("next")} disabled={phase === "loading"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5" /></svg>
            Skip
          </button>
        </nav>
        {hinted && !done && <p className="puzzle-meta">The gold square shows the piece to move. A hint makes this puzzle unrated.</p>}
        {data.plan === "pro" ? (
          <p className="puzzle-plan">Pro: unlimited puzzles.</p>
        ) : data.left_today !== null ? (
          <p className="puzzle-plan">
            Free plan: {data.left_today} of {data.free_per_day} new puzzles left today. Today's puzzle is always free.
          </p>
        ) : (
          <p className="puzzle-plan">
            From {PLANS_START}: Free has {FREE_PER_DAY} puzzles a day plus the daily puzzle. Pro has unlimited puzzles.
          </p>
        )}
        <section className="panel">
          <h2 className="panel-title">How puzzles work</h2>
          <p className="panel-empty">
            Each puzzle comes from a real mistake. Find the move that punishes it, and keep finding the best move until the
            win is clear. Your first try at each puzzle moves your puzzle rating, a separate number from your game rating.
          </p>
          <p className="panel-empty">
            <a href="#puzzles/daily">Today's puzzle</a> is the same for everyone.
          </p>
        </section>
      </section>
    </main>
  );
}

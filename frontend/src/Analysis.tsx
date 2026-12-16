import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError, getGame, getOnlineGame, suggestMove, type Suggestion, type User } from "./api";
import Board from "./Board";
import { colorOf, parseFen, squareIndex, squareName, START_FEN, type Color } from "./fen";
import MoveList from "./MoveList";
import MoveNav from "./MoveNav";
import GameReport, { useGameReport } from "./GameReport";
import MoveMark from "./MoveMark";
import { isBook, useOpening, useOpeningNames } from "./opening";
import PlayerBar from "./PlayerBar";
import { material, REASONS, replay, toPgn } from "./positions";
import PromotionPicker from "./PromotionPicker";
import { chances, gameAccuracy, GRADE_NAMES, gradeMoves } from "./report";
import { useSettings } from "./settings";
import { useMoveSounds } from "./useGameSounds";

const LEVELS = ["Easy", "Medium", "Hard"];
// How long each move stays on the board while a review plays by itself.
export const PLAY_MS = 1000;

export type Source =
  | { kind: "free"; moves: string[] }
  | { kind: "bot"; id: number }
  | { kind: "online"; id: number };

// A finished (or free) game to look through.
type Loaded = {
  moves: string[];
  white: string;
  black: string;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  // "Checkmate: you win", shown under the title.
  summary: string;
  orientation: Color;
  playedAt?: Date;
};

function resultOf(winner: "white" | "black" | null, finished: boolean): Loaded["result"] {
  if (!finished) return "*";
  return winner === "white" ? "1-0" : winner === "black" ? "0-1" : "1/2-1/2";
}

// "+0.4", "-1.2" or "#3" (a mate in 3), from White's side.
export function evalText(s: Suggestion): string {
  if (s.mate !== null) return `${s.mate > 0 ? "" : "-"}#${Math.abs(s.mate)}`;
  const pawns = (s.score ?? 0) / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}

// How much of the bar is White's: half at equal, nearly all when winning.
function whiteShare(s: Suggestion): number {
  if (s.mate !== null) return s.mate > 0 ? 100 : 0;
  return 50 + 50 * Math.tanh((s.score ?? 0) / 500);
}

function freeGame(moves: string[]): Loaded {
  return { moves, white: "White", black: "Black", result: "*", summary: "", orientation: "w" };
}

// Two screens in one. A game review: a finished game to step through or
// play back, with the pieces fixed as they were played and Stockfish's
// report beside it. The analysis board: a free board where you move the
// pieces yourself and KhanalBot suggests a move on request. Both copy the
// game out as PGN for any chess program. autoStart runs the report as
// soon as the review opens, as it does from the end of a game.
export default function Analysis({ source, me, autoStart = false }: { source: Source; me: User; autoStart?: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(source.kind === "free" ? freeGame(source.moves) : null);
  const [startFen, setStartFen] = useState(START_FEN);
  const [line, setLine] = useState<string[]>(source.kind === "free" ? source.moves : []);
  const [index, setIndex] = useState(source.kind === "free" ? source.moves.length : 0);
  const [flipped, setFlipped] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<{ from: number; to: number } | null>(null);
  const [message, setMessage] = useState("");
  const [missing, setMissing] = useState(false);
  const [suggestion, setSuggestion] = useState<(Suggestion & { fen: string }) | null>(null);
  const [asking, setAsking] = useState(false);
  const [fenInput, setFenInput] = useState("");
  const [playing, setPlaying] = useState(false);
  const settings = useSettings();
  const review = source.kind !== "free";

  // Load the game to review.
  const kind = source.kind;
  const gameId = source.kind === "free" ? 0 : source.id;
  useEffect(() => {
    if (kind === "free") return;
    let alive = true;
    const done = (game: Loaded) => {
      if (!alive) return;
      setLoaded(game);
      setLine(game.moves);
      setIndex(0);
      setFlipped(game.orientation === "b");
    };
    const fail = (error: unknown) => {
      if (!alive) return;
      if (error instanceof ApiError && error.status === 404) setMissing(true);
      else setMessage("Could not load the game. Check your connection.");
    };
    if (kind === "bot") {
      getGame(gameId).then((game) => {
        const bot = `KhanalBot · ${LEVELS[game.level - 1]}`;
        const youWhite = game.color === "white";
        const mine = youWhite ? "white" : "black";
        const theirs = youWhite ? "black" : "white";
        const winner = game.status === "won" ? mine : game.status === "lost" ? theirs : null;
        const finished = game.status !== "playing";
        const reason = REASONS[game.reason ?? ""] ?? "";
        done({
          moves: game.moves,
          white: youWhite ? me.display_name : bot,
          black: youWhite ? bot : me.display_name,
          result: resultOf(winner, finished),
          summary: !finished ? "Still being played" : `${reason}: ${game.status === "won" ? "you won" : game.status === "lost" ? "KhanalBot won" : "a draw"}`,
          orientation: youWhite ? "w" : "b",
          playedAt: game.played_at ? new Date(game.played_at) : undefined,
        });
      }, fail);
    } else {
      getOnlineGame(gameId).then((game) => {
        const finished = game.status === "finished";
        const reason = REASONS[game.reason ?? ""] ?? "";
        const winnerName = game.winner ? game[game.winner].display_name : null;
        done({
          moves: game.moves,
          white: game.white.display_name,
          black: game.black.display_name,
          result: resultOf(game.winner, finished),
          summary: !finished ? "Still being played" : `${reason}: ${winnerName ? `${winnerName} won` : "a draw"}`,
          orientation: game.black.id === me.id ? "b" : "w",
          playedAt: game.played_at ? new Date(game.played_at) : undefined,
        });
      }, fail);
    }
    return () => {
      alive = false;
    };
  }, [kind, gameId, me]);

  const positions = useMemo(() => replay(line, startFen), [line, startFen]);
  const shown = positions[Math.min(index, positions.length - 1)];
  const chess = useMemo(() => new Chess(shown.fen), [shown.fen]);
  const { squares, turn } = parseFen(shown.fen);

  // The game report, for a finished game: Stockfish's grade for each move.
  // In a review the line on the board is always the game as played.
  const finished = loaded !== null && loaded.result !== "*";
  const fensOfLine = useMemo(() => positions.map((p) => p.fen), [positions]);
  const report = useGameReport(review && finished ? source : null, review ? fensOfLine : [], autoStart);
  const names = useOpeningNames();
  const views = review ? (report.data?.positions ?? null) : null;
  const graded = useMemo(
    () => (views ? gradeMoves(fensOfLine, line, views, (fen) => (names ? isBook(names, fen) : false)) : null),
    [views, fensOfLine, line, names],
  );
  const white = useMemo(() => (views ? chances(fensOfLine, views) : []), [views, fensOfLine]);
  const accuracy = useMemo(
    () => (graded ? { w: gameAccuracy(white, graded, "w"), b: gameAccuracy(white, graded, "b") } : { w: null, b: null }),
    [graded, white],
  );
  const shownGrade = graded && index > 0 ? graded[index - 1] : null;
  const bestNow = views?.[index]?.best ?? null;
  // A badge beside each move in the list.
  const marks = graded ? line.map((_, i) => (graded[i] ? <MoveMark grade={graded[i].grade} /> : null)) : undefined;
  const markNames = graded ? line.map((_, i) => (graded[i] ? GRADE_NAMES[graded[i].grade] : null)) : undefined;

  const sans = useMemo(() => positions.map((p) => p.san), [positions]);
  useMoveSounds(sans, index);
  const fens = useMemo(() => positions.slice(0, index + 1).map((p) => p.fen), [positions, index]);
  const opening = useOpening(startFen === START_FEN ? fens : []);

  // Any move picked by hand stops the playback.
  const last = positions.length - 1;
  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(last, next)));
      setSelected(null);
      setPlaying(false);
    },
    [last],
  );

  // Playback: one move a second, stopping at the end. Play at the end
  // starts again from the first move.
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      const next = Math.min(index + 1, last);
      setIndex(next);
      if (next >= last) setPlaying(false);
    }, PLAY_MS);
    return () => clearTimeout(timer);
  }, [playing, index, last]);
  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index >= last) setIndex(0);
    setPlaying(true);
  }, [playing, index, last]);

  const targets = useMemo(() => {
    if (selected === null) return new Set<number>();
    return new Set(chess.moves({ square: squareName(selected) as never, verbose: true }).map((m) => squareIndex(m.to)));
  }, [chess, selected]);

  // A move on the free board: follow the line if it is the next move, or
  // start a new line from here.
  function play(from: number, to: number, promote?: string) {
    let move;
    try {
      move = new Chess(shown.fen).move({ from: squareName(from), to: squareName(to), promotion: promote });
    } catch {
      setSelected(null);
      return;
    }
    const uci = move.from + move.to + (move.promotion ?? "");
    setSelected(null);
    if (line[index] === uci) {
      setIndex(index + 1);
      return;
    }
    setLine([...line.slice(0, index), uci]);
    setIndex(index + 1);
  }

  function attempt(from: number, to: number) {
    const move = chess.moves({ square: squareName(from) as never, verbose: true }).find((m) => squareIndex(m.to) === to);
    if (!move) {
      setSelected(null);
      return;
    }
    if (move.promotion && settings.autoQueen) play(from, to, "q");
    else if (move.promotion) setPromotion({ from, to });
    else play(from, to);
  }

  function onSquare(square: number) {
    if (colorOf(squares[square]) === turn) {
      setSelected(square === selected ? null : square);
      return;
    }
    if (selected !== null) attempt(selected, square);
  }

  async function ask() {
    setAsking(true);
    setMessage("");
    try {
      const answer = await suggestMove(shown.fen);
      setSuggestion({ ...answer, fen: shown.fen });
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 429
          ? "KhanalBot is still thinking about the last one. Try again in a moment."
          : "KhanalBot could not look at this position.",
      );
    } finally {
      setAsking(false);
    }
  }

  const pgn = () =>
    toPgn(line, {
      white: loaded?.white ?? "White",
      black: loaded?.black ?? "Black",
      result: loaded?.result ?? "*",
      date: loaded?.playedAt,
      event: source.kind === "free" ? "KhanalChess analysis" : source.kind === "bot" ? "KhanalChess vs KhanalBot" : "KhanalChess online game",
      termination: loaded?.summary || undefined,
    });

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`${what} copied.`);
    } catch {
      setMessage(`Could not copy the ${what}.`);
    }
  }

  function download() {
    const blob = new Blob([pgn()], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = source.kind === "free" ? "khanalchess-analysis.pgn" : `khanalchess-${source.kind}-${source.id}.pgn`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function loadFen(event: FormEvent) {
    event.preventDefault();
    const fen = fenInput.trim();
    try {
      const game = new Chess(fen);
      setStartFen(game.fen());
      setLine([]);
      setIndex(0);
      setSuggestion(null);
      setMessage("Position set up.");
      setFenInput("");
    } catch {
      setMessage("That is not a FEN chess can read.");
    }
  }

  if (missing) {
    return (
      <main className="screen">
        <p className="screen-note">There is no such game, or it is not yours.</p>
        <a className="btn" href="#">Home</a>
      </main>
    );
  }
  if (!loaded) {
    return (
      <main className="screen">
        <p className="screen-note">{message || "Loading the game…"}</p>
      </main>
    );
  }

  const top: Color = flipped ? "w" : "b";
  const bottom: Color = flipped ? "b" : "w";
  const mat = material(shown.fen);
  const bar = (color: Color) => (
    <PlayerBar
      name={color === "w" ? loaded.white : loaded.black}
      active={turn === color && !chess.isGameOver()}
      taken={{ pieces: mat[color], color: color === "w" ? "b" : "w", plus: color === "w" ? mat.diff : -mat.diff }}
    />
  );
  const fresh = !review && suggestion && suggestion.fen === shown.fen ? suggestion : null;
  const arrow = fresh?.move ?? bestNow;
  const check = chess.inCheck() ? squares.indexOf(turn === "w" ? "K" : "k") : null;
  const ended = chess.isCheckmate() ? "Checkmate" : chess.isStalemate() ? "Stalemate" : chess.isDraw() ? "Draw" : null;

  return (
    <main className="game analysis">
      <header className="game-bar">
        <a className="icon-btn" href="#" aria-label="Back to home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </a>
        <h1>{review ? "Game review" : "Analysis"}</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      <section className="board-col">
        {bar(top)}
        <div className="board-wrap">
          <Board
            squares={squares}
            selected={selected}
            lastMove={shown.lastMove}
            targets={targets}
            check={check}
            glides={shown.glides}
            moveKey={index}
            flipped={flipped}
            disabled={review || promotion !== null}
            arrows={arrow ? [{ from: squareIndex(arrow.slice(0, 2)), to: squareIndex(arrow.slice(2, 4)) }] : []}
            badge={shownGrade && shown.lastMove ? { square: shown.lastMove[1], node: <MoveMark grade={shownGrade.grade} /> } : null}
            canDrag={(square) => !review && colorOf(squares[square]) === turn}
            onSquare={onSquare}
            onPick={(square) => setSelected(square)}
            onDrop={(from, to) => attempt(from, to)}
          />
          {promotion && (
            <PromotionPicker
              color={turn}
              onPick={(type) => {
                const p = promotion;
                setPromotion(null);
                play(p.from, p.to, type);
              }}
              onCancel={() => {
                setPromotion(null);
                setSelected(null);
              }}
            />
          )}
        </div>
        {bar(bottom)}
        <MoveNav index={index} last={last} onGo={goTo} playing={review ? playing : undefined} onPlay={review ? togglePlay : undefined} />
      </section>

      <section className="side">
        {loaded.summary && <p className="status">{loaded.summary}</p>}
        {ended && <p className="status">{ended}</p>}
        {opening && (
          <p className="opening">
            <b>{opening.eco}</b>
            {opening.name}
          </p>
        )}
        <p className="message" aria-live="polite">{message}</p>

        {review && finished && (
          <GameReport
            report={report}
            graded={graded}
            white={white}
            names={{ white: loaded.white, black: loaded.black }}
            accuracy={accuracy}
            fens={fensOfLine}
            sans={positions.slice(1).map((p) => p.san ?? "")}
            views={views ?? []}
            shown={index}
            onGo={goTo}
          />
        )}

        <MoveList
          moves={positions.slice(1).map((p) => p.san ?? "")}
          current={index - 1}
          onPick={(i) => goTo(i + 1)}
          marks={marks}
          markNames={markNames}
        />

        {review ? (
          <a className="btn try-moves" href={line.length && index ? `#analysis/${line.slice(0, index).join(".")}` : "#analysis"}>
            Try your own moves from here
          </a>
        ) : (
          <section className="panel engine" aria-label="KhanalBot's view">
            <div className="engine-row">
              <button type="button" className="btn btn-gold" disabled={asking || !!ended} onClick={() => void ask()}>
                {asking ? "Thinking…" : "Suggest a move"}
              </button>
              {fresh && (
                <p className="engine-best">
                  <strong>{fresh.san}</strong> <span className="engine-eval">{evalText(fresh)}</span>
                </p>
              )}
            </div>
            {fresh && (
              <div className="eval-bar" role="meter" aria-label="Who is better" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(whiteShare(fresh))}>
                <span style={{ width: `${whiteShare(fresh)}%` }} />
              </div>
            )}
            <p className="engine-note">KhanalBot looks {fresh ? `${fresh.depth} moves` : "a few moves"} ahead. Right-click and drag on the board to draw your own arrows.</p>
          </section>
        )}

        <nav className="actions" aria-label="Board actions">
          <button type="button" className="action-new" onClick={() => void copy(pgn(), "PGN")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8h11v11H8zM5 16V5h11" /></svg>
            Copy PGN
          </button>
          <button type="button" onClick={download}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
            PGN file
          </button>
          <button type="button" onClick={() => setFlipped(!flipped)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
            Flip
          </button>
        </nav>


        <section className="panel" aria-label="Position">
          <h2 className="panel-title">Position</h2>
          <p className="fen">
            <code>{shown.fen}</code>
            <button type="button" className="chip" onClick={() => void copy(shown.fen, "FEN")}>Copy FEN</button>
          </p>
          {source.kind === "free" && (
            <form className="fen-form" onSubmit={loadFen}>
              <label htmlFor="fen-input">Set up a position from a FEN</label>
              <div>
                <input
                  id="fen-input"
                  value={fenInput}
                  onChange={(event) => setFenInput(event.target.value)}
                  placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={100}
                />
                <button type="submit" className="chip chip-gold" disabled={!fenInput.trim()}>Load</button>
              </div>
              {startFen !== START_FEN && (
                <button type="button" className="chip" onClick={() => { setStartFen(START_FEN); setLine([]); setIndex(0); }}>
                  Back to the start position
                </button>
              )}
            </form>
          )}
        </section>
      </section>
    </main>
  );
}

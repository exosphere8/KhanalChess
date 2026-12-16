import { Chess } from "chess.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getAnalysis, saveAnalysis, startAnalysis, type AnalysisLimits } from "./api";
import { analyseGame } from "./engine";
import EvalGraph from "./EvalGraph";
import MoveMark from "./MoveMark";
import { GRADE_NAMES, GRADES, scoreText, type Grade, type Graded, type ReportData, type View } from "./report";

export type GameRef = { kind: "bot" | "online"; id: number };

type Phase = "loading" | "ready" | "running" | "done" | "limit" | "failed";

// The moves worth a look, as Key moments.
const KEY: Grade[] = ["brilliant", "great", "miss", "mistake", "blunder"];

// A game's report: the one saved on the server, or a new one made by
// running Stockfish in this browser. fens are the game's positions. With
// autoStart a game with no report yet starts one once, without a click.
export function useGameReport(game: GameRef | null, fens: string[], autoStart = false) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [limits, setLimits] = useState<AnalysisLimits | null>(null);
  const [started, setStarted] = useState(false);
  const [data, setData] = useState<ReportData | null>(null);
  const [done, setDone] = useState(0);
  const run = useRef<{ stop: () => void } | null>(null);
  const auto = useRef(autoStart);
  const kind = game?.kind;
  const id = game?.id ?? 0;
  const positions = fens.length;

  useEffect(() => {
    if (!kind) return;
    let alive = true;
    getAnalysis(kind, id).then(
      (state) => {
        if (!alive) return;
        setLimits(state);
        setStarted(state.started);
        if (state.report && state.report.positions.length === positions) {
          setData(state.report);
          setPhase("done");
        } else {
          setPhase("ready");
        }
      },
      () => alive && setPhase("failed"),
    );
    return () => {
      alive = false;
    };
  }, [kind, id, positions]);

  // Leaving the page stops the engine.
  useEffect(() => () => run.current?.stop(), []);

  const start = useCallback(async () => {
    if (!kind) return;
    try {
      setLimits(await startAnalysis(kind, id));
      setStarted(true);
    } catch (error) {
      setPhase(error instanceof ApiError && error.status === 402 ? "limit" : "failed");
      return;
    }
    setDone(0);
    setPhase("running");
    const job = analyseGame(fens, (count) => setDone(count));
    run.current = job;
    try {
      const report = await job.result;
      setData(report);
      setPhase("done");
      // Kept on the server so it opens at once next time; if this fails the
      // report still shows now, and making it again does not count.
      saveAnalysis(kind, id, report).catch(() => {});
    } catch {
      setPhase("failed");
    } finally {
      run.current = null;
    }
  }, [kind, id, fens]);

  useEffect(() => {
    if (phase !== "ready" || !auto.current) return;
    auto.current = false;
    void start();
  }, [phase, start]);

  return { phase, limits, started, data, done, total: positions, start };
}

const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function limitNote(limits: AnalysisLimits, started: boolean): string {
  if (started) return "You started this report before, so it does not count again.";
  if (limits.left_today === null) {
    return `Free for everyone until ${fmt.format(new Date(limits.limits_from))}. Then Free has ${limits.free_per_day} reports a day and Pro ${limits.pro_per_day}.`;
  }
  const plan = limits.plan === "pro" ? "Pro" : "Free";
  return `${limits.left_today} of ${limits.per_day} reports left today on ${plan}.`;
}

// What to say about the move just played: its grade, and the better move.
function comment(san: string, graded: Graded, fen: string): string {
  const better = graded.best ? sanOf(fen, graded.best) : null;
  const tail = better ? ` Best was ${better}.` : "";
  switch (graded.grade) {
    case "brilliant":
      return `${san} is brilliant: a sacrifice that works.`;
    case "great":
      return `${san} is a great move, the only good one here.`;
    case "best":
      return `${san} is the best move.`;
    case "excellent":
      return `${san} is excellent.${tail}`;
    case "good":
      return `${san} is good.${tail}`;
    case "book":
      return `${san} is a book move, straight from the opening.`;
    case "inaccuracy":
      return `${san} is an inaccuracy.${tail}`;
    case "mistake":
      return `${san} is a mistake.${tail}`;
    case "miss":
      return `${san} misses a chance.${tail}`;
    case "blunder":
      return `${san} is a blunder.${tail}`;
  }
}

// A UCI move as players write it (Nf3), in the position it is played from.
export function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

export default function GameReport({
  report,
  graded,
  white,
  names,
  accuracy,
  fens,
  sans,
  views,
  shown,
  onGo,
}: {
  report: ReturnType<typeof useGameReport>;
  graded: Graded[] | null;
  // White's chance in every position of the game.
  white: number[];
  names: { white: string; black: string };
  accuracy: { w: number | null; b: number | null };
  fens: string[];
  sans: string[];
  views: View[];
  // The position on the board, counted in moves from the start.
  shown: number;
  onGo: (position: number) => void;
}) {
  const { phase, limits, started, done, total, start } = report;

  if (phase === "loading") return null;

  if (phase !== "done" || !graded) {
    return (
      <section className="panel report" aria-label="Game report">
        <h2 className="panel-title">Game report</h2>
        {phase === "running" ? (
          <>
            <div className="report-progress" role="progressbar" aria-label="Analysing" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
              <span style={{ width: `${(done / total) * 100}%` }} />
            </div>
            <p className="report-note">Stockfish is checking position {Math.min(done + 1, total)} of {total}…</p>
          </>
        ) : phase === "limit" ? (
          <p className="report-note">
            You have used today's {limits?.per_day ?? 3} reports. More tomorrow{limits?.plan === "pro" ? "." : ", or 10 a day on Pro."}
          </p>
        ) : (
          <>
            <p className="report-note">
              Stockfish, the strongest chess engine, checks every move in your browser: accuracy, the best moves and
              where the game turned.
            </p>
            <button type="button" className="btn btn-gold" onClick={() => void start()}>
              {started ? "Finish the report" : "Analyse this game"}
            </button>
            {phase === "failed" && <p className="message">The report could not be made. Check your connection and try again.</p>}
            {limits && <p className="report-limit">{limitNote(limits, started)}</p>}
          </>
        )}
      </section>
    );
  }

  const move = shown > 0 ? shown - 1 : null;
  const now = views[shown];
  const ended = !now?.best;
  const label = (i: number) => `${Math.floor(i / 2) + 1}${i % 2 === 0 ? "." : "..."} ${sans[i]}`;
  const moments = graded.flatMap((m, i) => (KEY.includes(m.grade) ? [i] : []));
  const counts = (side: 0 | 1) =>
    Object.fromEntries(GRADES.map((g) => [g, graded.filter((m, i) => i % 2 === side && m.grade === g).length]));
  const whiteCounts = counts(0);
  const blackCounts = counts(1);

  return (
    <section className="panel report" aria-label="Game report">
      <h2 className="panel-title">Game report</h2>
      <div className="report-now" aria-live="polite">
        {move === null ? (
          <p className="report-note">The start. Press Play, or step through the moves, to see each one graded.</p>
        ) : (
          <p className="report-comment">
            <MoveMark grade={graded[move].grade} />
            <span>{comment(sans[move], graded[move], fens[move])}</span>
          </p>
        )}
        {now && !ended && (
          <p className="report-eval">
            <span className="engine-eval">{scoreText(now.cp, now.mate)}</span>
            Best now: <strong>{sanOf(fens[shown], now.best!)}</strong>
          </p>
        )}
      </div>

      <div className="accuracy">
        {(["w", "b"] as const).map((side) => (
          <div key={side} className={`accuracy-card ${side === "w" ? "white" : "black"}`}>
            <span className="accuracy-name">{side === "w" ? names.white : names.black}</span>
            <strong>{accuracy[side] === null ? "–" : accuracy[side]!.toFixed(1)}</strong>
            <span className="accuracy-label">Accuracy</span>
          </div>
        ))}
      </div>

      <EvalGraph white={white} grades={graded.map((g) => g.grade)} current={shown} onPick={onGo} />

      <section className="moments" aria-label="Key moments">
        <h3 className="report-sub">Key moments</h3>
        {moments.length === 0 ? (
          <p className="report-note">No brilliant moves, misses, mistakes or blunders in this game.</p>
        ) : (
          <ul className="moment-list">
            {moments.map((i) => (
              <li key={i}>
                <button
                  type="button"
                  className={`moment moment-${graded[i].grade}`}
                  aria-label={`${label(i)}, ${GRADE_NAMES[graded[i].grade]}`}
                  aria-pressed={shown === i + 1}
                  onClick={() => onGo(i + 1)}
                >
                  <MoveMark grade={graded[i].grade} />
                  {label(i)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <table className="grade-table">
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">Grade</span></th>
            <th scope="col">{names.white}</th>
            <th scope="col">{names.black}</th>
          </tr>
        </thead>
        <tbody>
          {GRADES.map((grade) => (
            <tr key={grade}>
              <th scope="row">
                <MoveMark grade={grade} />
                {GRADE_NAMES[grade]}
              </th>
              <td>{whiteCounts[grade]}</td>
              <td>{blackCounts[grade]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="report-limit">
        {report.data?.engine}, {report.data?.depth} moves deep, in your browser.
      </p>
    </section>
  );
}

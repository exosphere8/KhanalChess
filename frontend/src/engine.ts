// Stockfish in the browser, for game reports. It runs as a Web Worker from
// /engine/ (see public/engine/NOTICE.txt) and speaks UCI: we send a
// position and "go", it answers with "info" lines and then "bestmove". The
// work is done on the player's own device, so reports cost the server
// nothing.

import { EMPTY_VIEW, isOver, toView, type ReportData, type View } from "./report";

export const ENGINE_URL = "/engine/stockfish-19-lite-single.js";
export const ENGINE_NAME = "Stockfish 19 lite";

// One candidate move, from the side to move: a score in centipawns, or
// moves to mate (positive when the side to move mates).
export type Candidate = { move: string; cp: number | null; mate: number | null };

// The engine's two best moves in a position (one when only one is legal).
export type Look = { best: Candidate; second: Candidate | null; depth: number };

// "info depth 12 seldepth 18 multipv 1 score cp 31 nodes … pv e2e4 e7e5"
export function parseInfo(line: string): { rank: number; depth: number; candidate: Candidate } | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  const words = line.split(" ");
  const after = (key: string) => {
    const at = words.indexOf(key);
    return at === -1 ? undefined : words[at + 1];
  };
  const kind = after("score");
  const value = Number(words[words.indexOf("score") + 2]);
  const move = after("pv");
  if (!move || !Number.isFinite(value) || (kind !== "cp" && kind !== "mate")) return null;
  return {
    rank: Number(after("multipv") ?? 1),
    depth: Number(after("depth") ?? 0),
    candidate: { move, cp: kind === "cp" ? value : null, mate: kind === "mate" ? value : null },
  };
}

type Listener = (line: string) => void;

export class Engine {
  private worker: Worker;
  private listeners = new Set<Listener>();
  // Settles, as an error, when the engine breaks or is stopped, so no
  // wait is left hanging.
  private failed: Promise<never>;
  private fail: (error: Error) => void = () => {};

  constructor(url = ENGINE_URL) {
    this.worker = new Worker(url);
    this.worker.onmessage = (event) => {
      const line = String(event.data);
      this.listeners.forEach((listen) => listen(line));
    };
    this.failed = new Promise<never>((_, reject) => {
      this.fail = reject;
    });
    this.failed.catch(() => {});
    this.worker.onerror = () => this.fail(new Error("The engine could not start."));
  }

  private send(command: string) {
    this.worker.postMessage(command);
  }

  // Waits for the line that passes the test, passing every line to onLine.
  private until(test: (line: string) => boolean, onLine?: Listener): Promise<string> {
    let listen: Listener = () => {};
    const answer = new Promise<string>((resolve) => {
      listen = (line) => {
        onLine?.(line);
        if (test(line)) resolve(line);
      };
      this.listeners.add(listen);
    });
    return Promise.race([answer, this.failed]).finally(() => this.listeners.delete(listen));
  }

  // Starts the engine, set to report its two best moves.
  async ready() {
    this.send("uci");
    await this.until((line) => line === "uciok");
    this.send("setoption name MultiPV value 2");
    this.send("ucinewgame");
    this.send("isready");
    await this.until((line) => line === "readyok");
  }

  // The engine's view of a position: it searches to `depth` moves ahead,
  // or for `ms` milliseconds, whichever comes first.
  async look(fen: string, depth: number, ms: number): Promise<Look> {
    const ranked: (Candidate | undefined)[] = [];
    let reached = 0;
    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth} movetime ${ms}`);
    await this.until(
      (line) => line.startsWith("bestmove"),
      (line) => {
        const info = parseInfo(line);
        if (!info) return;
        ranked[info.rank - 1] = info.candidate;
        if (info.rank === 1) reached = info.depth;
      },
    );
    if (!ranked[0]) throw new Error("The engine found no move.");
    return { best: ranked[0], second: ranked[1] ?? null, depth: reached };
  }

  stop() {
    this.worker.terminate();
    this.fail(new Error("stopped"));
  }
}

// How hard the engine looks at each position: this many moves ahead, or
// this long, whichever comes first. On a laptop a 30-move game takes about
// 7 seconds; a phone takes a few times longer.
export const DEPTH = 14;
export const MOVE_MS = 600;

// Runs the engine over every position of a game. onProgress hears how many
// positions are done; stop() on the returned handle ends it early.
export function analyseGame(
  fens: string[],
  onProgress: (done: number, total: number) => void,
  makeEngine: () => Engine = () => new Engine(),
): { result: Promise<ReportData>; stop: () => void } {
  const engine = makeEngine();
  let stopped = false;
  const result = (async () => {
    try {
      await engine.ready();
      const positions: View[] = [];
      let deepest = 0;
      for (const fen of fens) {
        if (stopped) throw new Error("stopped");
        if (isOver(fen)) {
          positions.push(EMPTY_VIEW);
        } else {
          const look = await engine.look(fen, DEPTH, MOVE_MS);
          deepest = Math.max(deepest, look.depth);
          positions.push(toView(fen, look.best, look.second));
        }
        onProgress(positions.length, fens.length);
      }
      return { engine: ENGINE_NAME, depth: Math.max(1, deepest), positions };
    } finally {
      engine.stop();
    }
  })();
  return {
    result,
    stop: () => {
      stopped = true;
      engine.stop();
    },
  };
}

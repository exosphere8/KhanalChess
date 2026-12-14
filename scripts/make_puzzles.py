"""Make the puzzles in backend/puzzles.json, with the Stockfish engine.

    python scripts/make_puzzles.py --count 600 --workers 4

How a puzzle is found, the same idea the big chess sites use:

1. Stockfish plays itself from varied openings, at a low strength, and
   now and then plays a weaker move on purpose.
2. After each weak move, a deeper search asks: does the other side now
   have a winning move that is clearly better than every other move?
3. If so, that move starts the puzzle. The line goes on while each of the
   solver's moves stays the only winning one, and the other side always
   answers with its best defence.

The puzzle starts one move earlier, before the mistake, so the player
sees the move that gave the chance away. A last move that mates may be
any mating move; every other move must be the one in the solution.

Stockfish is only needed to make the file, not to run KhanalChess.
"""

import argparse
import json
import multiprocessing
import random
import sys
from pathlib import Path

import chess
import chess.engine

ENGINE = "/usr/games/stockfish"
OUT = Path(__file__).resolve().parent.parent / "backend" / "puzzles.json"

PLAY_NODES = 15_000  # quick, rough moves for the games themselves
CHECK_NODES = 600_000  # a deeper look for each candidate puzzle
WIN = 250  # centipawns: a clearly winning position
GAP = 200  # the best move must beat the second best by this much
MAX_SOLVER_MOVES = 4
VALUES = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
}


def score(info, pov: chess.Color) -> int:
    """Centipawns from pov's side; mates as very large numbers."""
    return info["score"].pov(pov).score(mate_score=100_000)


def mate_in(info, pov: chess.Color) -> int | None:
    mate = info["score"].pov(pov).mate()
    return mate if mate is not None and mate > 0 else None


def material(board: chess.Board, pov: chess.Color) -> int:
    total = 0
    for piece in board.piece_map().values():
        value = VALUES.get(piece.piece_type, 0)
        total += value if piece.color == pov else -value
    return total


def solve(engine, board: chess.Board) -> tuple[list[str], str] | None:
    """The forced line for the side to move, or None if it is not a puzzle."""
    pov = board.turn
    start_material = material(board, pov)
    start = board.copy()
    board = board.copy()
    line: list[str] = []
    kind = "advantage"
    for _ in range(MAX_SOLVER_MOVES):
        infos = engine.analyse(board, chess.engine.Limit(nodes=CHECK_NODES), multipv=2)
        best = infos[0]
        move = best["pv"][0]
        mate = mate_in(best, pov)
        after = board.copy()
        after.push(move)
        mates_now = after.is_checkmate()
        if len(infos) > 1:
            second = infos[1]
            if mate is not None:
                # In a mating line only a mate counts, and only the quickest
                # kind: a slower mate is a different puzzle.
                unique = (
                    mates_now
                    or mate_in(second, pov) is None
                    or mate_in(second, pov) > mate + 1
                )
            else:
                unique = (
                    score(best, pov) >= WIN
                    and score(best, pov) - score(second, pov) >= GAP
                )
        else:
            unique = True  # the only legal move
        if not unique:
            break
        if not line and mate is None and score(best, pov) < WIN:
            return None
        if mate is not None:
            kind = "mate"
        board.push(move)
        line.append(move.uci())
        if board.is_game_over():
            break
        if (
            kind != "mate"
            and material(board, pov) - start_material >= 2
            and not board.is_check()
        ):
            # Material won and nothing left hanging at once: stop here,
            # unless the other side can take straight back.
            reply = engine.analyse(board, chess.engine.Limit(nodes=CHECK_NODES))["pv"][
                0
            ]
            if not board.is_capture(reply):
                break
            board.push(reply)
            line.append(reply.uci())
            continue
        reply_info = engine.analyse(board, chess.engine.Limit(nodes=CHECK_NODES))
        reply = reply_info["pv"][0]
        board.push(reply)
        line.append(reply.uci())
    # A puzzle ends with the solver's move.
    if len(line) % 2 == 0:
        line = line[:-1]
    if not line:
        return None
    final = start.copy()
    for uci in line:
        final.push_uci(uci)
    if kind == "mate" and not final.is_checkmate():
        return None
    if kind == "advantage" and material(final, pov) - start_material < 2:
        return None
    return line, kind


def themes(start_fen: str, line: list[str], kind: str) -> list[str]:
    board = chess.Board(start_fen)
    names = []
    solver_moves = (len(line) + 1) // 2
    if kind == "mate":
        names.append(f"Mate in {solver_moves}")
    else:
        names.append("Winning material")
    for i, uci in enumerate(line):
        move = chess.Move.from_uci(uci)
        if i % 2 == 0:
            if move.promotion:
                names.append("Promotion")
            if board.gives_check(move) and i == 0:
                names.append("Check")
            if board.is_capture(move) and i == 0:
                names.append("Capture")
            if i == 0 and not board.is_capture(move) and not board.gives_check(move):
                names.append("Quiet move")
        board.push(move)
    if solver_moves == 1:
        names.append("One move")
    return names


def rating_for(line: list[str], kind: str, rng: random.Random) -> int:
    solver_moves = (len(line) + 1) // 2
    base = {1: 900, 2: 1350, 3: 1750, 4: 2050}[solver_moves]
    if kind == "advantage":
        base += 200
    return base + rng.randint(-150, 150)


def play_games(seed: int, wanted: int, queue) -> None:
    rng = random.Random(seed)
    engine = chess.engine.SimpleEngine.popen_uci(ENGINE)
    engine.configure({"Threads": 1, "Hash": 32})
    found = 0
    try:
        while found < wanted:
            board = chess.Board()
            while not board.is_game_over() and board.ply() < 140:
                infos = engine.analyse(
                    board, chess.engine.Limit(nodes=PLAY_NODES), multipv=5
                )
                moves = [info["pv"][0] for info in infos if info.get("pv")]
                if not moves:
                    break
                ply = board.ply()
                if ply < 8:
                    move = rng.choice(moves[:4])
                elif ply >= 16 and rng.random() < 0.12 and len(moves) >= 3:
                    move = rng.choice(moves[2:])  # a weaker move on purpose
                else:
                    move = moves[0] if rng.random() < 0.8 else rng.choice(moves[:2])
                before = board.copy()
                board.push(move)
                if ply < 16 or board.is_game_over():
                    continue
                # Did that move hand the other side a win?
                check = engine.analyse(
                    board, chess.engine.Limit(nodes=CHECK_NODES // 3)
                )
                if score(check, board.turn) < WIN:
                    continue
                result = solve(engine, board)
                if result is None:
                    continue
                line, kind = result
                puzzle = {
                    "fen": before.fen(),
                    "moves": [move.uci(), *line],
                    "rating": rating_for(line, kind, rng),
                    "themes": themes(board.fen(), line, kind),
                }
                queue.put(puzzle)
                found += 1
                break  # one puzzle per game keeps them varied
    finally:
        engine.quit()
        queue.put(None)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=600)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    queue = multiprocessing.Queue()
    per_worker = -(-args.count // args.workers)
    workers = [
        multiprocessing.Process(
            target=play_games, args=(args.seed + i, per_worker, queue)
        )
        for i in range(args.workers)
    ]
    for worker in workers:
        worker.start()
    puzzles, seen, done = [], set(), 0
    while done < len(workers):
        item = queue.get()
        if item is None:
            done += 1
            continue
        key = item["fen"].rsplit(" ", 2)[0]
        if key in seen:
            continue
        seen.add(key)
        puzzles.append(item)
        print(f"{len(puzzles)} puzzles", file=sys.stderr, flush=True)
        # Save as we go, so a long run can be stopped and still used.
        save(puzzles, args.out)
    for worker in workers:
        worker.join()
    save(puzzles, args.out)


def save(puzzles: list[dict], out: Path) -> None:
    ordered = sorted(puzzles, key=lambda p: (p["rating"], p["fen"]))
    for number, puzzle in enumerate(ordered, start=1):
        puzzle["id"] = number
    out.write_text(
        "[\n"
        + ",\n".join(json.dumps(p, separators=(",", ":")) for p in ordered)
        + "\n]\n"
    )


if __name__ == "__main__":
    main()

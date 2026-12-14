"""Rated puzzles.

The puzzles are in puzzles.json, made by scripts/make_puzzles.py with the
Stockfish engine. Each has a position, the move that gave a chance away,
then the winning line: the solver's moves, each the only good one, and
the other side's best defence in between.

Your first try at each puzzle moves your puzzle rating by Elo against the
puzzle's rating. A try with a hint, and every later try, is not rated.
"""

import datetime
import json
import random
from functools import cache
from pathlib import Path

from backend.games import FLOOR, elo_change
from backend.migrate import connect

PUZZLES_FILE = Path(__file__).parent / "puzzles.json"
NEAR = (150, 300, 600)  # rating windows tried in turn when choosing


class PuzzleError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


@cache
def all_puzzles() -> tuple[dict, ...]:
    if not PUZZLES_FILE.exists():
        return ()
    return tuple(json.loads(PUZZLES_FILE.read_text(encoding="utf-8")))


@cache
def _by_id() -> dict[int, dict]:
    return {p["id"]: p for p in all_puzzles()}


def _stats(conn, me: int) -> dict:
    rating = conn.execute(
        "SELECT puzzle_rating FROM users WHERE id = %s", (me,)
    ).fetchone()[0]
    solved = conn.execute(
        "SELECT count(*) FROM puzzle_attempts WHERE user_id = %s AND solved",
        (me,),
    ).fetchone()[0]
    recent = conn.execute(
        "SELECT solved FROM puzzle_attempts WHERE user_id = %s"
        " ORDER BY created_at DESC, puzzle_id DESC LIMIT 200",
        (me,),
    ).fetchall()
    streak = 0
    for (won,) in recent:
        if not won:
            break
        streak += 1
    return {"rating": rating, "solved": solved, "streak": streak}


def _answer(conn, me: int, puzzle: dict) -> dict:
    return {"puzzle": puzzle, **_stats(conn, me)}


def next_for(me: int, rng: random.Random | None = None) -> dict:
    """A puzzle you have not tried, near your puzzle rating."""
    rng = rng or random.Random()
    puzzles = all_puzzles()
    if not puzzles:
        raise PuzzleError(503, "no puzzles yet")
    with connect() as conn:
        stats = _stats(conn, me)
        seen = {
            row[0]
            for row in conn.execute(
                "SELECT puzzle_id FROM puzzle_attempts WHERE user_id = %s", (me,)
            ).fetchall()
        }
        fresh = [p for p in puzzles if p["id"] not in seen]
        pool = fresh or list(puzzles)
        for window in NEAR:
            near = [p for p in pool if abs(p["rating"] - stats["rating"]) <= window]
            if near:
                pool = near
                break
        else:
            # Nothing close: the nearest ones.
            pool = sorted(pool, key=lambda p: abs(p["rating"] - stats["rating"]))[:10]
        return {"puzzle": rng.choice(pool), **stats}


def get(me: int, puzzle_id: int) -> dict:
    puzzle = _by_id().get(puzzle_id)
    if puzzle is None:
        raise PuzzleError(404, "no such puzzle")
    with connect() as conn:
        return _answer(conn, me, puzzle)


def daily(me: int, today: datetime.date | None = None) -> dict:
    """The same puzzle for everyone today, from the middle of the range."""
    puzzles = all_puzzles()
    if not puzzles:
        raise PuzzleError(503, "no puzzles yet")
    middle = [p for p in puzzles if 1200 <= p["rating"] <= 1900] or list(puzzles)
    day = (today or datetime.date.today()).toordinal()
    puzzle = middle[(day * 7919) % len(middle)]
    with connect() as conn:
        return _answer(conn, me, puzzle)


def record(me: int, puzzle_id: int, solved: bool, hinted: bool) -> dict:
    """Keep a try. Only the first try without a hint is rated."""
    puzzle = _by_id().get(puzzle_id)
    if puzzle is None:
        raise PuzzleError(404, "no such puzzle")
    with connect() as conn, conn.transaction():
        rating = conn.execute(
            "SELECT puzzle_rating FROM users WHERE id = %s FOR UPDATE", (me,)
        ).fetchone()[0]
        tried = conn.execute(
            "SELECT 1 FROM puzzle_attempts WHERE user_id = %s AND puzzle_id = %s",
            (me, puzzle_id),
        ).fetchone()
        if tried:
            return {"rating": rating, "change": 0, "rated": False}
        change = 0
        if not hinted:
            new = max(
                FLOOR, rating + elo_change(rating, puzzle["rating"], float(solved))
            )
            change = new - rating
            conn.execute("UPDATE users SET puzzle_rating = %s WHERE id = %s", (new, me))
        conn.execute(
            "INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, rating_change)"
            " VALUES (%s, %s, %s, %s)",
            (me, puzzle_id, solved and not hinted, None if hinted else change),
        )
        return {"rating": rating + change, "change": change, "rated": not hinted}

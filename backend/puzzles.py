"""Rated puzzles.

The puzzles are in puzzles.json, made by scripts/make_puzzles.py with the
Stockfish engine. Each has a position, the move that gave a chance away,
then the winning line: the solver's moves, each the only good one, and
the other side's best defence in between.

Your first try at each puzzle moves your puzzle rating by Elo against the
puzzle's rating. A try with a hint, and every later try, is not rated.

Plans: from LIMITS_FROM, a free account may try FREE_PER_DAY new puzzles a
day (UTC). The daily puzzle is always free, and a puzzle you have already
tried can always be opened again. Pro has no limit.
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
FREE_PER_DAY = 5  # new puzzles a day on the free plan
LIMITS_FROM = datetime.date(2027, 1, 1)  # the day the free limit begins
LIMIT_REACHED = "free_limit"


def _today() -> datetime.date:
    return datetime.datetime.now(datetime.UTC).date()


def _daily_puzzle(today: datetime.date) -> dict:
    """The same puzzle for everyone today, from the middle of the range."""
    puzzles = all_puzzles()
    middle = [p for p in puzzles if 1200 <= p["rating"] <= 1900] or list(puzzles)
    return middle[(today.toordinal() * 7919) % len(middle)]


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


def _tried_today(conn, me: int, today: datetime.date) -> int:
    """New puzzles tried today, not counting the daily puzzle."""
    start = datetime.datetime.combine(today, datetime.time(), datetime.UTC)
    return conn.execute(
        "SELECT count(*) FROM puzzle_attempts WHERE user_id = %s"
        " AND created_at >= %s AND created_at < %s AND puzzle_id <> %s",
        (
            me,
            start,
            start + datetime.timedelta(days=1),
            _daily_puzzle(today)["id"],
        ),
    ).fetchone()[0]


def _limits(conn, me: int, plan: str, today: datetime.date) -> dict:
    """Your plan, and how many free puzzles are left today (None: no limit)."""
    left = None
    if plan == "free" and today >= LIMITS_FROM:
        left = max(0, FREE_PER_DAY - _tried_today(conn, me, today))
    return {
        "plan": plan,
        "left_today": left,
        "free_per_day": FREE_PER_DAY,
        "limits_from": LIMITS_FROM.isoformat(),
    }


def _stats(conn, me: int, today: datetime.date | None = None) -> dict:
    rating, plan = conn.execute(
        "SELECT puzzle_rating, plan FROM users WHERE id = %s", (me,)
    ).fetchone()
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
    return {
        "rating": rating,
        "solved": solved,
        "streak": streak,
        **_limits(conn, me, plan, today or _today()),
    }


def _tried(conn, me: int, puzzle_id: int) -> bool:
    return (
        conn.execute(
            "SELECT 1 FROM puzzle_attempts WHERE user_id = %s AND puzzle_id = %s",
            (me, puzzle_id),
        ).fetchone()
        is not None
    )


def _answer(conn, me: int, puzzle: dict, today: datetime.date | None = None) -> dict:
    return {"puzzle": puzzle, **_stats(conn, me, today)}


def next_for(
    me: int, rng: random.Random | None = None, today: datetime.date | None = None
) -> dict:
    """A puzzle you have not tried, near your puzzle rating."""
    rng = rng or random.Random()
    puzzles = all_puzzles()
    if not puzzles:
        raise PuzzleError(503, "no puzzles yet")
    with connect() as conn:
        stats = _stats(conn, me, today)
        if stats["left_today"] == 0:
            raise PuzzleError(402, LIMIT_REACHED)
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


def get(me: int, puzzle_id: int, today: datetime.date | None = None) -> dict:
    puzzle = _by_id().get(puzzle_id)
    if puzzle is None:
        raise PuzzleError(404, "no such puzzle")
    today = today or _today()
    with connect() as conn:
        answer = _answer(conn, me, puzzle, today)
        if (
            answer["left_today"] == 0
            and puzzle_id != _daily_puzzle(today)["id"]
            and not _tried(conn, me, puzzle_id)
        ):
            raise PuzzleError(402, LIMIT_REACHED)
        return answer


def daily(me: int, today: datetime.date | None = None) -> dict:
    """The same puzzle for everyone today. It never counts towards a limit."""
    if not all_puzzles():
        raise PuzzleError(503, "no puzzles yet")
    today = today or _today()
    with connect() as conn:
        return _answer(conn, me, _daily_puzzle(today), today)


def record(
    me: int,
    puzzle_id: int,
    solved: bool,
    hinted: bool,
    today: datetime.date | None = None,
) -> dict:
    """Keep a try. Only the first try without a hint is rated."""
    puzzle = _by_id().get(puzzle_id)
    if puzzle is None:
        raise PuzzleError(404, "no such puzzle")
    today = today or _today()
    with connect() as conn, conn.transaction():
        rating, plan = conn.execute(
            "SELECT puzzle_rating, plan FROM users WHERE id = %s FOR UPDATE", (me,)
        ).fetchone()
        if _tried(conn, me, puzzle_id):
            return {"rating": rating, "change": 0, "rated": False}
        # A new puzzle past the free limit is not kept or rated.
        if (
            _limits(conn, me, plan, today)["left_today"] == 0
            and puzzle_id != _daily_puzzle(today)["id"]
        ):
            raise PuzzleError(402, LIMIT_REACHED)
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

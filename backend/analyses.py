"""Game reports.

The browser runs the engine (Stockfish) over a finished game and sends
back what it found for each position: the score and the best move, and
the score of the second best move. The page works out accuracy and
move grades from that, so they can improve without analysing again.

Plans: from LIMITS_FROM a free account may start FREE_PER_DAY reports a
day (UTC) and a Pro account PRO_PER_DAY. A report already made, or
started, opens again without counting.
"""

import datetime

from psycopg.types.json import Jsonb

from backend.migrate import connect
from backend.puzzles import LIMIT_REACHED, LIMITS_FROM

FREE_PER_DAY = 3
PRO_PER_DAY = 10
KINDS = ("bot", "online")


class AnalysisError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _today() -> datetime.date:
    return datetime.datetime.now(datetime.UTC).date()


def _game_moves(conn, me: int, kind: str, game_id: int) -> list[str]:
    """The moves of a finished game you played; an error otherwise."""
    if kind == "bot":
        row = conn.execute(
            "SELECT moves, status <> 'playing' FROM games"
            " WHERE id = %s AND player_id = %s",
            (game_id, me),
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT moves, status = 'finished' FROM online_games"
            " WHERE id = %s AND %s IN (white_id, black_id)",
            (game_id, me),
        ).fetchone()
    if row is None:
        raise AnalysisError(404, "no such game")
    if not row[1]:
        # No engine help while a game is still being played.
        raise AnalysisError(409, "the game is not over")
    return list(row[0])


def _limits(conn, me: int, today: datetime.date) -> dict:
    """Your plan and how many reports you may still start today."""
    plan = conn.execute("SELECT plan FROM users WHERE id = %s", (me,)).fetchone()[0]
    per_day = PRO_PER_DAY if plan == "pro" else FREE_PER_DAY
    left = None
    if today >= LIMITS_FROM:
        start = datetime.datetime.combine(today, datetime.time(), datetime.UTC)
        started = conn.execute(
            "SELECT count(*) FROM analyses WHERE user_id = %s"
            " AND created_at >= %s AND created_at < %s",
            (me, start, start + datetime.timedelta(days=1)),
        ).fetchone()[0]
        left = max(0, per_day - started)
    return {
        "plan": plan,
        "left_today": left,
        "per_day": per_day,
        "free_per_day": FREE_PER_DAY,
        "pro_per_day": PRO_PER_DAY,
        "limits_from": LIMITS_FROM.isoformat(),
    }


def _check_kind(kind: str) -> None:
    if kind not in KINDS:
        raise AnalysisError(404, "no such game")


def get(me: int, kind: str, game_id: int, today: datetime.date | None = None) -> dict:
    """The saved report of a game, if any, and today's limits."""
    _check_kind(kind)
    with connect() as conn:
        _game_moves(conn, me, kind, game_id)
        row = conn.execute(
            "SELECT report FROM analyses"
            " WHERE user_id = %s AND game_kind = %s AND game_id = %s",
            (me, kind, game_id),
        ).fetchone()
        return {
            "started": row is not None,
            "report": row[0] if row else None,
            **_limits(conn, me, today or _today()),
        }


def start(me: int, kind: str, game_id: int, today: datetime.date | None = None) -> dict:
    """Start a report: counts toward today's limit unless already started."""
    _check_kind(kind)
    today = today or _today()
    with connect() as conn:
        with conn.transaction():
            # One start at a time per player, so two tabs cannot both take
            # the last report of the day.
            conn.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", (me,))
            _game_moves(conn, me, kind, game_id)
            done = conn.execute(
                "SELECT 1 FROM analyses"
                " WHERE user_id = %s AND game_kind = %s AND game_id = %s",
                (me, kind, game_id),
            ).fetchone()
            if done is None:
                if _limits(conn, me, today)["left_today"] == 0:
                    raise AnalysisError(402, LIMIT_REACHED)
                conn.execute(
                    "INSERT INTO analyses (user_id, game_kind, game_id)"
                    " VALUES (%s, %s, %s)",
                    (me, kind, game_id),
                )
        return {"started": True, **_limits(conn, me, today)}


def save(me: int, kind: str, game_id: int, report: dict) -> None:
    """Keep the browser's findings for a report you started."""
    _check_kind(kind)
    with connect() as conn:
        with conn.transaction():
            moves = _game_moves(conn, me, kind, game_id)
            if len(report["positions"]) != len(moves) + 1:
                raise AnalysisError(400, "one entry for every position")
            saved = conn.execute(
                "UPDATE analyses SET report = %s"
                " WHERE user_id = %s AND game_kind = %s AND game_id = %s",
                (Jsonb(report), me, kind, game_id),
            ).rowcount
            if saved == 0:
                raise AnalysisError(409, "start the report first")

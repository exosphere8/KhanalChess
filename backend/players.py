"""Player profiles, player search, the leaderboard and changing your name."""

import datetime
import re

from backend import users
from backend.friends import FRIEND_JOIN, FRIEND_STATUS
from backend.games import BOT_RATINGS
from backend.migrate import connect

# Wins, losses and draws for each player, from finished games against
# KhanalBot and online.
STATS = (
    "SELECT player_id,"
    " count(*) FILTER (WHERE result = 'won') AS wins,"
    " count(*) FILTER (WHERE result = 'lost') AS losses,"
    " count(*) FILTER (WHERE result = 'drawn') AS draws"
    " FROM ("
    "SELECT player_id, status AS result FROM games WHERE status <> 'playing'"
    " UNION ALL SELECT white_id, CASE winner WHEN 'white' THEN 'won'"
    " WHEN 'black' THEN 'lost' ELSE 'drawn' END"
    " FROM online_games WHERE status = 'finished'"
    " UNION ALL SELECT black_id, CASE winner WHEN 'black' THEN 'won'"
    " WHEN 'white' THEN 'lost' ELSE 'drawn' END"
    " FROM online_games WHERE status = 'finished'"
    ") results GROUP BY player_id"
)

# 3 to 24 letters (any language), digits, spaces and . _ ' -
NAME = re.compile(r"[\w .'-]{3,24}")


def _person(row) -> dict:
    keys = ("id", "display_name", "rating", "wins", "losses", "draws", "friend_status")
    return dict(zip(keys, row, strict=True))


def profile(me: int, user_id: int) -> dict | None:
    """A player's name, rating and record, and how you stand with them."""
    with connect() as conn:
        row = conn.execute(
            "SELECT u.id, u.display_name, u.rating,"
            " coalesce(s.wins, 0), coalesce(s.losses, 0), coalesce(s.draws, 0),"
            f" {FRIEND_STATUS}"
            f" FROM users u LEFT JOIN ({STATS}) s ON s.player_id = u.id {FRIEND_JOIN}"
            " WHERE u.id = %(id)s",
            {"me": me, "id": user_id},
        ).fetchone()
    return _person(row) if row else None


def search(me: int, query: str) -> list[dict]:
    """Up to 10 other players whose name contains the query."""
    query = query.strip()
    if len(query) < 2:
        return []
    # % and _ are wildcards in LIKE: escape them so they match themselves.
    pattern = "%" + re.sub(r"([\\%_])", r"\\\1", query) + "%"
    with connect() as conn:
        rows = conn.execute(
            "SELECT u.id, u.display_name, u.rating,"
            " coalesce(s.wins, 0), coalesce(s.losses, 0), coalesce(s.draws, 0),"
            f" {FRIEND_STATUS}"
            f" FROM users u LEFT JOIN ({STATS}) s ON s.player_id = u.id {FRIEND_JOIN}"
            " WHERE u.display_name ILIKE %(pattern)s AND u.id <> %(me)s"
            " ORDER BY lower(u.display_name), u.id LIMIT 10",
            {"me": me, "pattern": pattern},
        ).fetchall()
    return [_person(row) for row in rows]


def leaderboard(me: int, limit: int = 100) -> dict:
    """The top players by rating, and your own place.

    Only players who have finished a rated game are ranked.
    """
    ranked = (
        "SELECT u.id, u.display_name, u.rating, s.wins, s.losses, s.draws,"
        " rank() OVER (ORDER BY u.rating DESC) AS place"
        f" FROM users u JOIN ({STATS}) s ON s.player_id = u.id"
    )
    select = (
        "SELECT r.place, r.id, r.display_name, r.rating, r.wins, r.losses, r.draws,"
        f" {FRIEND_STATUS.replace('u.id', 'r.id')}"
        f" FROM ({ranked}) r {FRIEND_JOIN.replace('u.id', 'r.id')}"
    )
    with connect() as conn:
        rows = conn.execute(
            f"{select} ORDER BY r.place, lower(r.display_name), r.id LIMIT %(limit)s",
            {"me": me, "limit": limit},
        ).fetchall()
        mine = conn.execute(f"{select} WHERE r.id = %(me)s", {"me": me}).fetchone()

    def entry(row):
        return {"rank": row[0], **_person(row[1:])}

    return {
        "players": [entry(row) for row in rows],
        "me": entry(mine) if mine else None,
    }


class RenameTooSoon(Exception):
    """A name change inside the wait after the last one."""

    def __init__(self, next_allowed: datetime.datetime):
        super().__init__(next_allowed.isoformat())
        self.next_allowed = next_allowed


def rename(me: int, name: str) -> str:
    """Change your shown name; returns it tidied.

    Raises ValueError for a name that breaks the rules, and RenameTooSoon
    when your last change was under 90 days ago. Your first change is free,
    and keeping the same name costs nothing.
    """
    name = " ".join(name.split())
    # It starts and ends with a letter or digit.
    if not NAME.fullmatch(name) or not (name[0].isalnum() and name[-1].isalnum()):
        raise ValueError(name)
    with connect() as conn, conn.transaction():
        current, changed_at, now = conn.execute(
            "SELECT display_name, name_changed_at, now() FROM users"
            " WHERE id = %s FOR UPDATE",
            (me,),
        ).fetchone()
        if name == current:
            return name
        if changed_at is not None and now < changed_at + users.NAME_CHANGE_WAIT:
            raise RenameTooSoon(changed_at + users.NAME_CHANGE_WAIT)
        conn.execute(
            "UPDATE users SET display_name = %s, name_changed_at = now() WHERE id = %s",
            (name, me),
        )
    return name


# Your finished games, newest first: KhanalBot games and online games,
# each from your side.
HISTORY = (
    "SELECT 'bot', g.id, NULL::bigint, g.bot_level, NULL::text, NULL::integer,"
    " NULL::text, g.status, g.reason, g.rating_change, g.finished_at"
    " FROM games g WHERE g.player_id = %(me)s AND g.status <> 'playing'"
    " UNION ALL"
    " SELECT 'online', o.id, them.id, NULL,"
    " coalesce(them.display_name, 'Deleted player'), them.rating,"
    " o.time_control,"
    " CASE WHEN o.winner IS NULL THEN 'drawn'"
    " WHEN (o.winner = 'white') = (o.white_id = %(me)s) THEN 'won' ELSE 'lost' END,"
    " o.reason,"
    " CASE WHEN o.white_id = %(me)s THEN o.white_change ELSE o.black_change END,"
    " o.finished_at"
    " FROM online_games o LEFT JOIN users them ON them.id ="
    " CASE WHEN o.white_id = %(me)s THEN o.black_id ELSE o.white_id END"
    " WHERE o.status = 'finished' AND %(me)s IN (o.white_id, o.black_id)"
)
BOT_NAMES = {1: "KhanalBot Easy", 2: "KhanalBot Medium", 3: "KhanalBot Hard"}


def home(me: int, limit: int = 10) -> dict:
    """What the Home tab shows: when you joined, how many friends you
    have, and your latest finished games."""
    with connect() as conn:
        joined = conn.execute(
            "SELECT created_at FROM users WHERE id = %s", (me,)
        ).fetchone()[0]
        friend_count = conn.execute(
            "SELECT count(*) FROM friendships WHERE status = 'accepted'"
            " AND %s IN (requester_id, addressee_id)",
            (me,),
        ).fetchone()[0]
        total = conn.execute(
            f"SELECT count(*) FROM ({HISTORY}) h", {"me": me}
        ).fetchone()[0]
        rows = conn.execute(
            f"{HISTORY} ORDER BY 11 DESC NULLS LAST, 2 DESC LIMIT %(limit)s",
            {"me": me, "limit": limit},
        ).fetchall()
    games = []
    for (
        kind,
        game_id,
        them,
        level,
        name,
        rating,
        clock,
        result,
        reason,
        change,
        at,
    ) in rows:
        bot = kind == "bot"
        games.append(
            {
                "kind": kind,
                "id": game_id,
                "opponent": {
                    "id": None if bot else them,
                    "display_name": BOT_NAMES[level] if bot else name,
                    "rating": BOT_RATINGS[level] if bot else rating,
                },
                "clock": clock,
                "result": result,
                "reason": reason,
                "rating_change": change,
                "finished_at": at.isoformat() if at else None,
            }
        )
    return {
        "joined": joined.isoformat(),
        "friends": friend_count,
        "total_games": total,
        "games": games,
    }

"""Player profiles, player search, the leaderboard and changing your name."""

import re

from backend.friends import FRIEND_JOIN, FRIEND_STATUS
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


def rename(me: int, name: str) -> str:
    """Change your shown name; returns it tidied, or raises ValueError."""
    name = " ".join(name.split())
    # It starts and ends with a letter or digit.
    if not NAME.fullmatch(name) or not (name[0].isalnum() and name[-1].isalnum()):
        raise ValueError(name)
    with connect() as conn:
        conn.execute("UPDATE users SET display_name = %s WHERE id = %s", (name, me))
    return name

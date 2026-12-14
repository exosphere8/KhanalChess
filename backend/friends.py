"""Friend requests and friends.

A row in friendships is a request from requester to addressee. Accepting
makes them friends; declining, cancelling and unfriending delete the row.
"""

from backend.migrate import connect

# How the viewer (%(me)s) stands with the user u, for any query that joins
# friendships as f with FRIEND_JOIN.
FRIEND_JOIN = (
    "LEFT JOIN friendships f"
    " ON LEAST(f.requester_id, f.addressee_id) = LEAST(u.id, %(me)s)"
    " AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(u.id, %(me)s)"
)
FRIEND_STATUS = (
    "CASE WHEN u.id = %(me)s THEN 'self'"
    " WHEN f.status = 'accepted' THEN 'friends'"
    " WHEN f.requester_id = %(me)s THEN 'outgoing'"
    " WHEN f.requester_id IS NOT NULL THEN 'incoming'"
    " ELSE 'none' END"
)


# Requests you can have waiting at once, so nobody can ask everyone.
MAX_WAITING = 50


class FriendError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def status(conn, me: int, other: int) -> str:
    """self, friends, outgoing (I asked), incoming (they asked) or none."""
    row = conn.execute(
        f"SELECT {FRIEND_STATUS} FROM users u {FRIEND_JOIN} WHERE u.id = %(other)s",
        {"me": me, "other": other},
    ).fetchone()
    return row[0] if row else "none"


def request(me: int, other: int) -> str:
    """Ask to be friends. If they already asked you, you become friends."""
    if me == other:
        raise FriendError(400, "you cannot add yourself")
    with connect() as conn, conn.transaction():
        if (
            conn.execute("SELECT 1 FROM users WHERE id = %s", (other,)).fetchone()
            is None
        ):
            raise FriendError(404, "no such player")
        current = status(conn, me, other)
        if current == "incoming":
            conn.execute(
                "UPDATE friendships SET status = 'accepted'"
                " WHERE requester_id = %s AND addressee_id = %s",
                (other, me),
            )
            return "friends"
        if current == "none":
            waiting = conn.execute(
                "SELECT count(*) FROM friendships"
                " WHERE requester_id = %s AND status = 'pending'",
                (me,),
            ).fetchone()[0]
            if waiting >= MAX_WAITING:
                raise FriendError(429, "too many requests are waiting for an answer")
            # If they asked at this same moment, theirs wins and this does nothing.
            conn.execute(
                "INSERT INTO friendships (requester_id, addressee_id)"
                " VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (me, other),
            )
        return status(conn, me, other)


def accept(me: int, other: int) -> None:
    """Accept the request the other player sent you."""
    with connect() as conn:
        updated = conn.execute(
            "UPDATE friendships SET status = 'accepted'"
            " WHERE requester_id = %s AND addressee_id = %s AND status = 'pending'",
            (other, me),
        ).rowcount
    if not updated:
        raise FriendError(404, "no such request")


def remove(me: int, other: int) -> None:
    """Decline, cancel or unfriend: whichever way round, the row goes."""
    with connect() as conn:
        conn.execute(
            "DELETE FROM friendships"
            " WHERE (requester_id = %s AND addressee_id = %s)"
            " OR (requester_id = %s AND addressee_id = %s)",
            (me, other, other, me),
        )


def overview(me: int) -> dict:
    """Your friends, the requests sent to you, and the ones you sent."""
    with connect() as conn:
        rows = conn.execute(
            f"SELECT u.id, u.display_name, u.rating, {FRIEND_STATUS}"
            " FROM friendships f JOIN users u ON u.id = CASE"
            " WHEN f.requester_id = %(me)s THEN f.addressee_id"
            " ELSE f.requester_id END"
            " WHERE f.requester_id = %(me)s OR f.addressee_id = %(me)s"
            " ORDER BY lower(u.display_name), u.id",
            {"me": me},
        ).fetchall()
    lists = {"friends": [], "incoming": [], "outgoing": []}
    for user_id, name, rating, state in rows:
        lists[state].append({"id": user_id, "display_name": name, "rating": rating})
    return lists

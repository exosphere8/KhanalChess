"""Games between two players online, and the challenges that start them.

The server is the only judge: it keeps the moves, checks each one, and
decides the result. Both players' ratings move by Elo when a game ends.
These functions use the database; backend/live.py sends the changes to
the players over their WebSockets.
"""

import secrets

import chess

from backend import friends
from backend.games import FLOOR, elo_change
from backend.migrate import connect

# Open challenges you may have at once, and games you may play at once.
MAX_OPEN_CHALLENGES = 10
MAX_ACTIVE_GAMES = 10
# A challenge that nobody answers is gone after a day.
CHALLENGE_LIFETIME = "1 day"

COLORS = ("white", "black")

# Time controls: minutes each, plus seconds added after every move.
CLOCKS = {
    "3+2": (180_000, 2_000),
    "5+3": (300_000, 3_000),
    "10+0": (600_000, 0),
    "15+10": (900_000, 10_000),
}


class OnlineError(Exception):
    """A request the game cannot take, with the HTTP status to answer."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _board(moves: list[str]) -> chess.Board:
    board = chess.Board()
    for uci in moves:
        board.push_uci(uci)
    return board


# The side of a finished game whose player has deleted their account.
DELETED = {"id": None, "display_name": "Deleted player", "rating": None}


def _person(conn, user_id: int | None) -> dict | None:
    if user_id is None:
        return None
    row = conn.execute(
        "SELECT id, display_name, rating FROM users WHERE id = %s", (user_id,)
    ).fetchone()
    return {"id": row[0], "display_name": row[1], "rating": row[2]} if row else None


# ---------------------------------------------------------------- challenges

CHALLENGE_COLUMNS = (
    "id, code, challenger_id, opponent_id, challenger_color, status, game_id,"
    " created_at, rematch_of, time_control"
)
OPEN = f"status = 'open' AND created_at > now() - interval '{CHALLENGE_LIFETIME}'"


def _challenge_row(conn, where: str, params: tuple):
    return conn.execute(
        f"SELECT {CHALLENGE_COLUMNS} FROM challenges WHERE {where}", params
    ).fetchone()


def _challenge_view(conn, row) -> dict:
    return {
        "code": row[1],
        "challenger": _person(conn, row[2]),
        "opponent": _person(conn, row[3]),
        "color": row[4],
        "status": row[5],
        "game_id": row[6],
        "created_at": row[7].isoformat(),
        "rematch_of": row[8],
        "clock": row[9],
    }


def create_challenge(
    me: int, opponent_id: int | None, color: str, clock: str | None = None
) -> dict:
    """Challenge a friend, or (no opponent) make a link anyone can accept.
    clock is a time control from CLOCKS, or None for no clock."""
    if opponent_id == me:
        raise OnlineError(400, "you cannot challenge yourself")
    if clock is not None and clock not in CLOCKS:
        raise OnlineError(400, "unknown time control")
    with connect() as conn, conn.transaction():
        # One at a time per player, so two tabs cannot pass the limit together.
        conn.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", (me,))
        if opponent_id is not None:
            if _person(conn, opponent_id) is None:
                raise OnlineError(404, "no such player")
            if friends.status(conn, me, opponent_id) != "friends":
                raise OnlineError(403, "you can only challenge your friends")
        waiting = conn.execute(
            f"SELECT count(*) FROM challenges WHERE challenger_id = %s AND {OPEN}",
            (me,),
        ).fetchone()[0]
        if waiting >= MAX_OPEN_CHALLENGES:
            raise OnlineError(429, "too many challenges are waiting for an answer")
        code = secrets.token_urlsafe(12)
        row = conn.execute(
            "INSERT INTO challenges"
            " (code, challenger_id, opponent_id, challenger_color, time_control)"
            f" VALUES (%s, %s, %s, %s, %s) RETURNING {CHALLENGE_COLUMNS}",
            (code, me, opponent_id, color, clock),
        ).fetchone()
        return _challenge_view(conn, row)


def list_challenges(me: int) -> dict:
    """Open challenges to you, and the ones you made."""
    with connect() as conn:
        incoming = conn.execute(
            f"SELECT {CHALLENGE_COLUMNS} FROM challenges"
            f" WHERE opponent_id = %s AND {OPEN} ORDER BY created_at DESC",
            (me,),
        ).fetchall()
        outgoing = conn.execute(
            f"SELECT {CHALLENGE_COLUMNS} FROM challenges"
            f" WHERE challenger_id = %s AND {OPEN} ORDER BY created_at DESC",
            (me,),
        ).fetchall()
        return {
            "incoming": [_challenge_view(conn, r) for r in incoming],
            "outgoing": [_challenge_view(conn, r) for r in outgoing],
        }


def get_challenge(me: int, code: str) -> dict:
    """A challenge by its link. A challenge to a friend shows only to the two."""
    with connect() as conn:
        row = _challenge_row(conn, "code = %s", (code,))
        if row is None or (row[3] is not None and me not in (row[2], row[3])):
            raise OnlineError(404, "no such challenge")
        view = _challenge_view(conn, row)
        expired = conn.execute(
            f"SELECT NOT ({OPEN}) FROM challenges WHERE id = %s", (row[0],)
        ).fetchone()[0]
        if expired and view["status"] == "open":
            view["status"] = "expired"
        return view


def _active_games(conn, user_id: int) -> int:
    return conn.execute(
        "SELECT count(*) FROM online_games"
        " WHERE status = 'playing' AND (white_id = %s OR black_id = %s)",
        (user_id, user_id),
    ).fetchone()[0]


def accept_challenge(me: int, code: str) -> tuple[dict, int]:
    """Accept a challenge: starts the game. Returns it and the challenger."""
    with connect() as conn, conn.transaction():
        row = _challenge_row(conn, f"code = %s AND {OPEN} FOR UPDATE", (code,))
        if row is None:
            raise OnlineError(404, "this challenge is no longer open")
        if row[3] is not None and row[3] != me:
            raise OnlineError(404, "this challenge is no longer open")
        if row[2] == me:
            raise OnlineError(400, "you cannot accept your own challenge")
        return _start_game(conn, row, me), row[2]


def _start_game(conn, row, me: int) -> dict:
    """Start the game of an open challenge (row, locked) that me accepts."""
    challenge_id, _, challenger, _, color = row[:5]
    for user_id in (me, challenger):
        if _active_games(conn, user_id) >= MAX_ACTIVE_GAMES:
            raise OnlineError(429, "too many games are being played at once")
    if color == "random":
        color = secrets.choice(COLORS)
    white, black = (challenger, me) if color == "white" else (me, challenger)
    game_id = _new_game(conn, white, black, row[9])
    conn.execute(
        "UPDATE challenges SET status = 'accepted', game_id = %s,"
        " opponent_id = %s WHERE id = %s",
        (game_id, me, challenge_id),
    )
    return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def _new_game(conn, white: int, black: int, control: str | None) -> int:
    initial, increment = CLOCKS[control] if control else (None, None)
    return conn.execute(
        "INSERT INTO online_games (white_id, black_id, time_control, initial_ms,"
        " increment_ms, white_ms, black_ms) VALUES (%s, %s, %s, %s, %s, %s, %s)"
        " RETURNING id",
        (white, black, control, initial, increment, initial, initial),
    ).fetchone()[0]


def start_match(first: int, second: int, control: str) -> dict:
    """Start a game between two players the matchmaker paired, colours
    at random. backend/live.py keeps the queue."""
    if control not in CLOCKS:
        raise OnlineError(400, "unknown time control")
    with connect() as conn, conn.transaction():
        conn.execute(
            "SELECT 1 FROM users WHERE id IN (%s, %s) ORDER BY id FOR UPDATE",
            (first, second),
        )
        for user_id in (first, second):
            if _active_games(conn, user_id) >= MAX_ACTIVE_GAMES:
                raise OnlineError(429, "too many games are being played at once")
        white, black = (
            (first, second)
            if secrets.choice((True, False))
            else (
                second,
                first,
            )
        )
        game_id = _new_game(conn, white, black, control)
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def rematch(me: int, game_id: int) -> tuple[str, dict, int, str]:
    """Ask for a rematch after a finished game, with the colours swapped.

    If the other player already asked, this accepts and the new game
    starts. Returns what happened ("challenge" or "game"), the challenge
    or game, the other player, and the challenge's code."""
    with connect() as conn, conn.transaction():
        row = _game_row(conn, "id = %s", (game_id,))
        if row is None:
            raise OnlineError(404, "no such game")
        my_color = _my_color(row, me)
        them = row[2] if my_color == "white" else row[1]
        if them is None:
            raise OnlineError(410, "that player has deleted their account")
        # Both players, in id order, so two rematch presses cannot cross.
        conn.execute(
            "SELECT 1 FROM users WHERE id IN (%s, %s) ORDER BY id FOR UPDATE",
            (me, them),
        )
        row = _game_row(conn, "id = %s", (game_id,))
        if row[4] != "finished":
            raise OnlineError(400, "the game is still being played")
        theirs = _challenge_row(
            conn,
            f"rematch_of = %s AND challenger_id = %s AND {OPEN} FOR UPDATE",
            (game_id, them),
        )
        if theirs is not None:
            return "game", _start_game(conn, theirs, me), them, theirs[1]
        mine = _challenge_row(
            conn,
            f"rematch_of = %s AND challenger_id = %s AND {OPEN}",
            (game_id, me),
        )
        if mine is not None:
            return "challenge", _challenge_view(conn, mine), them, mine[1]
        waiting = conn.execute(
            f"SELECT count(*) FROM challenges WHERE challenger_id = %s AND {OPEN}",
            (me,),
        ).fetchone()[0]
        if waiting >= MAX_OPEN_CHALLENGES:
            raise OnlineError(429, "too many challenges are waiting for an answer")
        color = "black" if my_color == "white" else "white"
        control = row[10] if row[10] in CLOCKS else None
        row = conn.execute(
            "INSERT INTO challenges (code, challenger_id, opponent_id,"
            " challenger_color, rematch_of, time_control)"
            f" VALUES (%s, %s, %s, %s, %s, %s) RETURNING {CHALLENGE_COLUMNS}",
            (secrets.token_urlsafe(12), me, them, color, game_id, control),
        ).fetchone()
        return "challenge", _challenge_view(conn, row), them, row[1]


def close_challenge(me: int, code: str) -> tuple[dict, int | None]:
    """Decline a challenge to you, or cancel yours. Returns it and the
    other player to tell, if there is one."""
    with connect() as conn, conn.transaction():
        row = _challenge_row(conn, f"code = %s AND {OPEN} FOR UPDATE", (code,))
        if row is None or me not in (row[2], row[3]):
            raise OnlineError(404, "this challenge is no longer open")
        status = "cancelled" if me == row[2] else "declined"
        conn.execute(
            "UPDATE challenges SET status = %s WHERE id = %s", (status, row[0])
        )
        row = _challenge_row(conn, "id = %s", (row[0],))
        other = row[3] if me == row[2] else row[2]
        return _challenge_view(conn, row), other


# --------------------------------------------------------------------- games

GAME_COLUMNS = (
    "id, white_id, black_id, moves, status, winner, reason, draw_offer,"
    " white_change, black_change, time_control, initial_ms, increment_ms,"
    " white_ms, black_ms,"
    # How long the side to move has been thinking, by the database's clock.
    " (extract(epoch FROM now() - turn_started_at) * 1000)::bigint,"
    " coalesce(finished_at, created_at)"
)


def _game_row(conn, where: str, params: tuple):
    return conn.execute(
        f"SELECT {GAME_COLUMNS} FROM online_games WHERE {where}", params
    ).fetchone()


def _game_view(conn, row) -> dict:
    moves = list(row[3])
    board = _board(moves)
    return {
        "id": row[0],
        "white": _person(conn, row[1]) or DELETED,
        "black": _person(conn, row[2]) or DELETED,
        "moves": moves,
        "fen": board.fen(),
        "turn": "white" if board.turn == chess.WHITE else "black",
        "status": row[4],
        "winner": row[5],
        "reason": row[6],
        "draw_offer": row[7],
        "white_change": row[8],
        "black_change": row[9],
        "clock": _clock(row),
        "played_at": row[16].isoformat(),
    }


def _running(row) -> str | None:
    """The side whose clock is running: the side to move in a timed game
    being played, once both sides have moved."""
    moves = row[3]
    if row[10] is None or row[4] != "playing" or len(moves) < 2:
        return None
    return "white" if len(moves) % 2 == 0 else "black"


def _time_left(row) -> dict:
    """Each side's time left right now, in milliseconds."""
    left = {"white": row[13], "black": row[14]}
    running = _running(row)
    if running:
        left[running] = max(0, left[running] - (row[15] or 0))
    return left


def _clock(row) -> dict | None:
    if row[10] is None:
        return None
    return {
        "control": row[10],
        "initial": row[11],
        "increment": row[12],
        **_time_left(row),
        "running": _running(row),
    }


def _out_of_time(conn, row, color: str) -> None:
    """color has run out of time: the other side wins, unless it has too
    little left to ever checkmate, which makes it a draw."""
    other = "black" if color == "white" else "white"
    board = _board(list(row[3]))
    can_mate = not board.has_insufficient_material(
        chess.WHITE if other == "white" else chess.BLACK
    )
    _finish(
        conn,
        row,
        other if can_mate else None,
        "timeout" if can_mate else "timeout vs insufficient material",
    )


def resign_all(conn, me: int) -> list[int]:
    """Resign every game you are playing, in the caller's transaction, as
    when you delete your account. Returns the games' ids."""
    rows = conn.execute(
        f"SELECT {GAME_COLUMNS} FROM online_games WHERE status = 'playing'"
        " AND (white_id = %s OR black_id = %s) ORDER BY id FOR UPDATE",
        (me, me),
    ).fetchall()
    for row in rows:
        _finish(conn, row, "black" if row[1] == me else "white", "resignation")
    return [row[0] for row in rows]


def game_views(conn, ids: list[int]) -> list[dict]:
    return [_game_view(conn, _game_row(conn, "id = %s", (i,))) for i in ids]


def _my_color(row, me: int) -> str:
    if me == row[1]:
        return "white"
    if me == row[2]:
        return "black"
    raise OnlineError(404, "no such game")


def get_game(me: int, game_id: int) -> dict:
    """A game, for one of its two players only."""
    with connect() as conn:
        row = _game_row(conn, "id = %s", (game_id,))
        if row is None:
            raise OnlineError(404, "no such game")
        _my_color(row, me)
        return _game_view(conn, row)


def opponent_of(me: int, game_id: int) -> int:
    with connect() as conn:
        row = _game_row(conn, "id = %s", (game_id,))
        if row is None:
            raise OnlineError(404, "no such game")
        return row[2] if _my_color(row, me) == "white" else row[1]


def my_games(me: int) -> list[dict]:
    """Your unfinished online games, newest first."""
    with connect() as conn:
        rows = conn.execute(
            f"SELECT {GAME_COLUMNS} FROM online_games WHERE status = 'playing'"
            " AND (white_id = %s OR black_id = %s) ORDER BY id DESC",
            (me, me),
        ).fetchall()
        return [_game_view(conn, row) for row in rows]


def _locked(conn, me: int, game_id: int):
    """The game row, locked, for a player, while it is being played."""
    row = _game_row(conn, "id = %s FOR UPDATE", (game_id,))
    if row is None:
        raise OnlineError(404, "no such game")
    color = _my_color(row, me)
    if row[4] != "playing":
        raise OnlineError(409, "the game is over")
    return row, color


def _finish(conn, row, winner: str | None, reason: str) -> None:
    """End the game and move both ratings, in the caller's transaction."""
    white, black = row[1], row[2]
    # Lock both players in id order, so two games ending together cannot
    # wait on each other.
    ratings = {}
    for user_id in sorted((white, black)):
        ratings[user_id] = conn.execute(
            "SELECT rating FROM users WHERE id = %s FOR UPDATE", (user_id,)
        ).fetchone()[0]
    # Stop the clock where it stands.
    left = _time_left(row) if row[10] else {"white": None, "black": None}
    score = {"white": 1.0, "black": 0.0, None: 0.5}[winner]
    changes = {}
    for user_id, other, mine in ((white, black, score), (black, white, 1 - score)):
        new = max(
            FLOOR, ratings[user_id] + elo_change(ratings[user_id], ratings[other], mine)
        )
        changes[user_id] = new - ratings[user_id]
        conn.execute("UPDATE users SET rating = %s WHERE id = %s", (new, user_id))
    conn.execute(
        "UPDATE online_games SET status = 'finished', winner = %s, reason = %s,"
        " draw_offer = NULL, white_change = %s, black_change = %s,"
        " white_ms = %s, black_ms = %s, finished_at = now() WHERE id = %s",
        (
            winner,
            reason,
            changes[white],
            changes[black],
            left["white"],
            left["black"],
            row[0],
        ),
    )


def play(me: int, game_id: int, uci: str, ply: int) -> dict:
    """Play a move. ply is how many moves the player has seen, so a move
    made on an out-of-date board is refused instead of misread."""
    with connect() as conn, conn.transaction():
        row, color = _locked(conn, me, game_id)
        moves = list(row[3])
        if ply != len(moves):
            raise OnlineError(409, "the board is out of date")
        board = _board(moves)
        if ("white" if board.turn == chess.WHITE else "black") != color:
            raise OnlineError(409, "it is not your turn")
        left = _time_left(row)
        if _running(row) and left[color] <= 0:
            # Too late: the time ran out before this move arrived.
            _out_of_time(conn, row, color)
            return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            raise OnlineError(400, "invalid move format") from None
        if move not in board.legal_moves:
            raise OnlineError(400, "illegal move")
        board.push(move)
        moves.append(move.uci())
        # A move answers any draw offer with no.
        conn.execute(
            "UPDATE online_games SET moves = %s, draw_offer = NULL WHERE id = %s",
            (moves, game_id),
        )
        if row[10] is not None:
            # The mover keeps what was left, plus the increment once the
            # clocks run; the other side's turn starts now.
            spent = _running(row) is not None
            conn.execute(
                f"UPDATE online_games SET {color}_ms = %s, turn_started_at = now()"
                " WHERE id = %s",
                (left[color] + (row[12] if spent else 0), game_id),
            )
            row = _game_row(conn, "id = %s", (game_id,))
        outcome = board.outcome(claim_draw=True)
        if outcome:
            winner = {chess.WHITE: "white", chess.BLACK: "black"}.get(outcome.winner)
            _finish(
                conn, row, winner, outcome.termination.name.lower().replace("_", " ")
            )
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def resign(me: int, game_id: int) -> dict:
    with connect() as conn, conn.transaction():
        row, color = _locked(conn, me, game_id)
        _finish(conn, row, "black" if color == "white" else "white", "resignation")
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def draw(me: int, game_id: int, action: str) -> dict:
    """Offer a draw, or accept or decline the other player's offer.
    Offering when they have already offered accepts theirs."""
    with connect() as conn, conn.transaction():
        row, color = _locked(conn, me, game_id)
        offer = row[7]
        theirs = offer is not None and offer != color
        if action == "offer" and not theirs:
            conn.execute(
                "UPDATE online_games SET draw_offer = %s WHERE id = %s",
                (color, game_id),
            )
        elif action in ("offer", "accept"):
            if not theirs:
                raise OnlineError(409, "there is no draw offer to accept")
            _finish(conn, row, None, "agreement")
        else:
            if not theirs:
                raise OnlineError(409, "there is no draw offer to decline")
            conn.execute(
                "UPDATE online_games SET draw_offer = NULL WHERE id = %s", (game_id,)
            )
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def claim_win(me: int, game_id: int) -> dict:
    """Win a game the other player has left. backend/live.py checks that
    they have been gone long enough before calling this."""
    with connect() as conn, conn.transaction():
        row, color = _locked(conn, me, game_id)
        _finish(conn, row, color, "abandoned")
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))


def flag(me: int, game_id: int) -> dict:
    """Either player may say the side to move has run out of time. The
    server checks its own clock: the game ends only if it really has."""
    with connect() as conn, conn.transaction():
        row, _ = _locked(conn, me, game_id)
        running = _running(row)
        if running and _time_left(row)[running] <= 0:
            _out_of_time(conn, row, running)
        return _game_view(conn, _game_row(conn, "id = %s", (game_id,)))

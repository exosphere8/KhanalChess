"""Rated games against KhanalBot.

The server keeps every move, plays the bot's replies and decides the
result, so a win cannot be made up in the browser. Each finished game
moves the player's rating by the Elo formula.
"""

import random

import chess
import psycopg

from backend.bot import choose_move
from backend.migrate import connect

# KhanalBot's rating at each level, used as the opponent's rating.
BOT_RATINGS = {1: 800, 2: 1200, 3: 1600}
K = 32  # the most one game can move a rating
FLOOR = 100  # a rating never drops below this
START_RATING = 600  # a new player's rating (the column default, migration 012)

SCORES = {"won": 1.0, "drawn": 0.5, "lost": 0.0}


class GameError(Exception):
    """A request the game cannot take, with the HTTP status to answer."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def elo_change(rating: int, opponent: int, score: float) -> int:
    """Rating points won (or lost, if negative) for one game."""
    expected = 1 / (1 + 10 ** ((opponent - rating) / 400))
    return round(K * (score - expected))


def _board(moves: list[str]) -> chess.Board:
    """The position after these moves, with its history for repetitions."""
    board = chess.Board()
    for uci in moves:
        board.push_uci(uci)
    return board


def _status_for(board: chess.Board, color: chess.Color) -> tuple[str, str] | None:
    """(won/lost/drawn, reason) from the player's side, or None if not over.

    Threefold repetition and the fifty-move rule end the game at once, so
    a game against the bot cannot go round in circles.
    """
    outcome = board.outcome(claim_draw=True)
    if outcome is None:
        return None
    reason = outcome.termination.name.lower().replace("_", " ")
    if outcome.winner is None:
        return "drawn", reason
    return ("won" if outcome.winner == color else "lost"), reason


def _finish(conn, game_id: int, user_id: int, level: int, status: str, reason: str):
    """Record the result and move the player's rating, in the caller's
    transaction."""
    rating = conn.execute(
        "SELECT rating FROM users WHERE id = %s FOR UPDATE", (user_id,)
    ).fetchone()[0]
    change = elo_change(rating, BOT_RATINGS[level], SCORES[status])
    new_rating = max(FLOOR, rating + change)
    conn.execute("UPDATE users SET rating = %s WHERE id = %s", (new_rating, user_id))
    conn.execute(
        "UPDATE games SET status = %s, reason = %s, rating_change = %s,"
        " finished_at = now() WHERE id = %s",
        (status, reason, new_rating - rating, game_id),
    )


COLUMNS = (
    "id, bot_level, player_color, moves, status, reason, rating_change,"
    " coalesce(finished_at, created_at)"
)


def _load(conn, sql: str, params: tuple) -> dict | None:
    row = conn.execute(f"SELECT {COLUMNS} FROM games WHERE {sql}", params).fetchone()
    if row is None:
        return None
    return {
        "id": row[0],
        "level": row[1],
        "color": row[2],
        "moves": list(row[3]),
        "status": row[4],
        "reason": row[5],
        "rating_change": row[6],
        "played_at": row[7].isoformat(),
    }


def _view(conn, game: dict, user_id: int) -> dict:
    """The game as the API returns it, with the player's rating now."""
    rating = conn.execute(
        "SELECT rating FROM users WHERE id = %s", (user_id,)
    ).fetchone()[0]
    return {**game, "fen": _board(game["moves"]).fen(), "rating": rating}


def current(user_id: int) -> dict | None:
    """The player's unfinished game, or None."""
    with connect() as conn:
        game = _load(conn, "player_id = %s AND status = 'playing'", (user_id,))
        return _view(conn, game, user_id) if game else None


def get(user_id: int, game_id: int) -> dict:
    """One of the player's games, finished or not, to review."""
    with connect() as conn:
        game = _load(conn, "id = %s AND player_id = %s", (game_id, user_id))
        if game is None:
            raise GameError(404, "no such game")
        return _view(conn, game, user_id)


def start(
    user_id: int, level: int, side: str, rng: random.Random | None = None
) -> dict:
    """Start a game. An unfinished game is resigned first: it counts as a loss.

    side is "white", "black" or "random". When the player is Black, the bot
    makes the first move before this returns.
    """
    if side == "random":
        side = (rng or random.Random()).choice(["white", "black"])
    moves = []
    if side == "black":
        moves.append(choose_move(chess.STARTING_FEN, level).uci())
    try:
        with connect() as conn, conn.transaction():
            old = _load(
                conn,
                "player_id = %s AND status = 'playing' FOR UPDATE",
                (user_id,),
            )
            if old:
                _finish(conn, old["id"], user_id, old["level"], "lost", "resignation")
            game_id = conn.execute(
                "INSERT INTO games (player_id, bot_level, player_color, moves)"
                " VALUES (%s, %s, %s, %s) RETURNING id",
                (user_id, level, side, moves),
            ).fetchone()[0]
            game = _load(conn, "id = %s", (game_id,))
            return _view(conn, game, user_id)
    except psycopg.errors.UniqueViolation:
        # Another tab started a game at the same moment.
        raise GameError(409, "a game was just started in another tab") from None


def play(user_id: int, game_id: int, uci: str) -> dict:
    """Play the player's move and the bot's reply; return the game.

    The row stays locked while the bot thinks, so two tabs cannot both
    move in the same game.
    """
    with connect() as conn, conn.transaction():
        game = _load(conn, "id = %s AND player_id = %s FOR UPDATE", (game_id, user_id))
        if game is None:
            raise GameError(404, "no such game")
        if game["status"] != "playing":
            raise GameError(409, "the game is over")
        color = chess.WHITE if game["color"] == "white" else chess.BLACK
        board = _board(game["moves"])
        if board.turn != color:
            raise GameError(409, "it is not your turn")
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            raise GameError(400, "invalid move format") from None
        if move not in board.legal_moves:
            raise GameError(400, "illegal move")

        board.push(move)
        reply = None
        ended = _status_for(board, color)
        if ended is None:
            reply = choose_move(board.fen(), game["level"])
            board.push(reply)
            ended = _status_for(board, color)
        moves = [m.uci() for m in board.move_stack]
        conn.execute("UPDATE games SET moves = %s WHERE id = %s", (moves, game_id))
        if ended:
            _finish(conn, game_id, user_id, game["level"], *ended)
        game = _load(conn, "id = %s", (game_id,))
        return {
            "game": _view(conn, game, user_id),
            "reply": reply.uci() if reply else None,
        }


def resign(user_id: int, game_id: int) -> dict:
    """Give up the game: it counts as a loss."""
    with connect() as conn, conn.transaction():
        game = _load(conn, "id = %s AND player_id = %s FOR UPDATE", (game_id, user_id))
        if game is None:
            raise GameError(404, "no such game")
        if game["status"] != "playing":
            raise GameError(409, "the game is over")
        _finish(conn, game_id, user_id, game["level"], "lost", "resignation")
        game = _load(conn, "id = %s", (game_id,))
        return _view(conn, game, user_id)

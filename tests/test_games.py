import os
from datetime import timedelta

import chess
import psycopg
import pytest
from fastapi.testclient import TestClient

from backend import games, migrate, sessions
from backend.main import app
from backend.session_cookie import COOKIE_NAME

pytestmark = pytest.mark.usefixtures("migrated")

client = TestClient(app)

# 1. f3 e5 2. g4 and Black mates with Qh4#: the fastest mate there is.
FOOLS_MATE = ["f2f3", "e7e5", "g2g4"]


@pytest.fixture(scope="module")
def migrated():
    """Run the migrations once against a real database."""
    try:
        migrate.run()
    except (KeyError, psycopg.Error) as error:
        if os.environ.get("CI"):
            pytest.fail(f"CI must provide a database: {error!r}")
        pytest.skip(f"no database reachable: {error!r}")


@pytest.fixture
def player():
    """A throwaway signed-in player: (user id, cookie header)."""
    with migrate.connect() as conn:
        user_id = conn.execute(
            "INSERT INTO users (display_name) VALUES ('games test') RETURNING id"
        ).fetchone()[0]
    token = sessions.create(user_id, timedelta(hours=1))
    yield user_id, {"Cookie": f"{COOKIE_NAME}={token}"}
    with migrate.connect() as conn:
        conn.execute("DELETE FROM users WHERE id = %s", (user_id,))


@pytest.fixture
def bot_plays(monkeypatch):
    """Make the bot play these moves, in order, instead of thinking."""
    replies = []

    def choose(fen, level, rng=None):
        board = chess.Board(fen)
        move = chess.Move.from_uci(replies.pop(0))
        assert move in board.legal_moves
        return move

    monkeypatch.setattr(games, "choose_move", choose)
    return replies


def rating(user_id):
    with migrate.connect() as conn:
        return conn.execute(
            "SELECT rating FROM users WHERE id = %s", (user_id,)
        ).fetchone()[0]


def test_elo_change():
    # Even players: a win is worth half of K, a draw nothing.
    assert games.elo_change(1200, 1200, 1.0) == 16
    assert games.elo_change(1200, 1200, 0.5) == 0
    assert games.elo_change(1200, 1200, 0.0) == -16
    # Beating a much stronger player is worth almost all of K.
    assert games.elo_change(800, 1600, 1.0) == 32
    assert games.elo_change(1600, 800, 1.0) == 0


def test_games_need_sign_in():
    assert client.post("/games", json={}).status_code == 401
    assert client.get("/games/current").status_code == 401


def test_no_current_game_at_first(player):
    _, cookie = player
    response = client.get("/games/current", headers=cookie)
    assert response.json() == {"game": None}


def test_start_a_game_as_white(player):
    _, cookie = player
    response = client.post("/games", json={"level": 1, "side": "white"}, headers=cookie)
    assert response.status_code == 201
    game = response.json()
    assert game["color"] == "white"
    assert game["level"] == 1
    assert game["moves"] == []
    assert game["status"] == "playing"
    assert game["fen"] == chess.STARTING_FEN
    assert game["rating"] == games.START_RATING
    assert client.get("/games/current", headers=cookie).json()["game"] == game


def test_as_black_the_bot_moves_first(player, bot_plays):
    _, cookie = player
    bot_plays.append("e2e4")
    game = client.post("/games", json={"side": "black"}, headers=cookie).json()
    assert game["color"] == "black"
    assert game["moves"] == ["e2e4"]


def test_a_move_gets_the_bots_reply(player, bot_plays):
    _, cookie = player
    game = client.post("/games", json={"side": "white"}, headers=cookie).json()
    bot_plays.append("e7e5")
    response = client.post(
        f"/games/{game['id']}/moves", json={"move": "e2e4"}, headers=cookie
    )
    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "e7e5"
    assert body["game"]["moves"] == ["e2e4", "e7e5"]
    assert body["game"]["status"] == "playing"


def test_illegal_and_bad_moves_are_refused(player):
    _, cookie = player
    game = client.post("/games", json={}, headers=cookie).json()
    url = f"/games/{game['id']}/moves"
    illegal = client.post(url, json={"move": "e2e5"}, headers=cookie)
    assert illegal.status_code == 400
    assert illegal.json() == {"detail": "illegal move"}
    bad = client.post(url, json={"move": "zz"}, headers=cookie)
    assert bad.status_code == 400
    assert bad.json() == {"detail": "invalid move format"}


def test_someone_elses_game_is_not_found(player):
    _, cookie = player
    with migrate.connect() as conn:
        other = conn.execute(
            "INSERT INTO users (display_name) VALUES ('other test') RETURNING id"
        ).fetchone()[0]
    try:
        game = games.start(other, 1, "white")
        response = client.post(
            f"/games/{game['id']}/moves", json={"move": "e2e4"}, headers=cookie
        )
        assert response.status_code == 404
    finally:
        with migrate.connect() as conn:
            conn.execute("DELETE FROM users WHERE id = %s", (other,))


def test_losing_ends_the_game_and_lowers_the_rating(player, bot_plays):
    user_id, cookie = player
    game = client.post(
        "/games", json={"level": 2, "side": "white"}, headers=cookie
    ).json()
    url = f"/games/{game['id']}/moves"
    bot_plays.extend(["e7e5", "d8h4"])
    client.post(url, json={"move": "f2f3"}, headers=cookie)
    body = client.post(url, json={"move": "g2g4"}, headers=cookie).json()
    assert body["reply"] == "d8h4"
    assert body["game"]["status"] == "lost"
    assert body["game"]["reason"] == "checkmate"
    # A new player (600) losing to level 2 (1200) loses only a point: the
    # loss was expected.
    loss = games.elo_change(games.START_RATING, 1200, 0.0)
    assert loss == -1
    assert body["game"]["rating_change"] == loss
    assert body["game"]["rating"] == games.START_RATING + loss
    assert rating(user_id) == games.START_RATING + loss
    assert client.get("/games/current", headers=cookie).json() == {"game": None}
    over = client.post(url, json={"move": "a2a3"}, headers=cookie)
    assert over.status_code == 409


def test_winning_raises_the_rating(player, bot_plays):
    user_id, cookie = player
    # As Black against level 1 (rated 800): the bot walks into Fool's mate.
    bot_plays.extend(FOOLS_MATE[:1])
    game = client.post(
        "/games", json={"level": 1, "side": "black"}, headers=cookie
    ).json()
    url = f"/games/{game['id']}/moves"
    bot_plays.append(FOOLS_MATE[2])
    client.post(url, json={"move": "e7e5"}, headers=cookie)
    body = client.post(url, json={"move": "d8h4"}, headers=cookie).json()
    assert body["reply"] is None
    assert body["game"]["status"] == "won"
    win = games.elo_change(games.START_RATING, 800, 1.0)
    assert win == 24
    assert body["game"]["rating_change"] == win
    assert rating(user_id) == games.START_RATING + win


def test_resigning_counts_as_a_loss(player):
    user_id, cookie = player
    game = client.post("/games", json={"level": 3}, headers=cookie).json()
    response = client.post(f"/games/{game['id']}/resign", headers=cookie)
    assert response.status_code == 200
    assert response.json()["status"] == "lost"
    assert response.json()["reason"] == "resignation"
    assert rating(user_id) == games.START_RATING + games.elo_change(
        games.START_RATING, 1600, 0.0
    )
    again = client.post(f"/games/{game['id']}/resign", headers=cookie)
    assert again.status_code == 409


def test_a_new_game_resigns_the_unfinished_one(player):
    user_id, cookie = player
    first = client.post("/games", json={"level": 2}, headers=cookie).json()
    second = client.post("/games", json={"level": 2}, headers=cookie).json()
    assert second["id"] != first["id"]
    assert second["rating"] == games.START_RATING + games.elo_change(
        games.START_RATING, 1200, 0.0
    )
    with migrate.connect() as conn:
        status = conn.execute(
            "SELECT status FROM games WHERE id = %s", (first["id"],)
        ).fetchone()[0]
    assert status == "lost"


def test_repetition_is_a_draw(player, bot_plays):
    user_id, cookie = player
    game = client.post("/games", json={"level": 2}, headers=cookie).json()
    url = f"/games/{game['id']}/moves"
    # Knights out and back twice: the start position comes up a third time.
    for _ in range(2):
        bot_plays.extend(["g8f6", "f6g8"])
        client.post(url, json={"move": "g1f3"}, headers=cookie)
        body = client.post(url, json={"move": "f3g1"}, headers=cookie).json()
    assert body["game"]["status"] == "drawn"
    assert body["game"]["reason"] == "threefold repetition"
    # A draw against a stronger bot gains points.
    draw = games.elo_change(games.START_RATING, 1200, 0.5)
    assert draw == 15
    assert rating(user_id) == games.START_RATING + draw


def test_rating_never_drops_below_the_floor(player, monkeypatch):
    user_id, _ = player
    monkeypatch.setattr(games, "elo_change", lambda rating, opponent, score: -50)
    with migrate.connect() as conn:
        conn.execute("UPDATE users SET rating = 105 WHERE id = %s", (user_id,))
    game = games.start(user_id, 1, "white")
    finished = games.resign(user_id, game["id"])
    assert finished["rating"] == games.FLOOR
    assert finished["rating_change"] == games.FLOOR - 105


def test_side_and_level_are_checked(player):
    _, cookie = player
    assert (
        client.post("/games", json={"side": "green"}, headers=cookie).status_code == 422
    )
    assert client.post("/games", json={"level": 4}, headers=cookie).status_code == 422

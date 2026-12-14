import chess
import pytest
from fastapi.testclient import TestClient

from backend import bot, games, main

pytestmark = pytest.mark.usefixtures("migrated", "site")

client = TestClient(main.app)


def test_review_your_own_bot_game_only(make_player):
    me, other = make_player("Reviewer"), make_player("Not mine")
    game = games.start(me.id, 1, "white")
    games.resign(me.id, game["id"])
    answer = client.get(f"/games/{game['id']}", headers=me.cookie)
    assert answer.status_code == 200
    assert answer.json()["status"] == "lost"
    assert answer.json()["played_at"]
    assert client.get(f"/games/{game['id']}", headers=other.cookie).status_code == 404


def test_suggest_a_move(make_player, monkeypatch):
    me = make_player("Analyst")
    monkeypatch.setattr(main, "_last_suggestion", {})
    mate = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
    answer = client.post("/analyse", json={"fen": mate}, headers=me.headers).json()
    assert (answer["move"], answer["san"], answer["mate"]) == ("h5f7", "Qxf7#", 1)
    # One at a time.
    again = client.post("/analyse", json={"fen": mate}, headers=me.headers)
    assert again.status_code == 429


@pytest.mark.parametrize(
    "fen",
    ["not a fen", "8/8/8/8/8/8/8/8 w - - 0 1", "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"],
)
def test_suggest_refuses_bad_positions(make_player, monkeypatch, fen):
    me = make_player("Bad FEN")
    monkeypatch.setattr(main, "_last_suggestion", {})
    assert (
        client.post("/analyse", json={"fen": fen}, headers=me.headers).status_code
        == 400
    )


def test_suggest_scores_from_whites_side():
    black_up = "4k3/8/8/8/8/8/8/q3K3 w - - 0 1"
    assert bot.suggest(black_up, depth=2)["score"] < -500
    assert chess.Board(black_up).turn == chess.WHITE

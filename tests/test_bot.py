import random
import time

import chess
import pytest
from fastapi.testclient import TestClient

from backend import bot, main
from backend.main import app

client = TestClient(app)

START_FEN = chess.STARTING_FEN
# White to move: Qh5xf7 is mate (Scholar's mate).
MATE_IN_ONE = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
# White to move: the rook on a1 can take a free queen on a8.
FREE_QUEEN = "q3k3/8/8/8/8/8/8/R3K3 w - - 0 1"


@pytest.fixture
def signed_in(monkeypatch):
    monkeypatch.setattr(main.sessions, "lookup", lambda token: 7)
    monkeypatch.setattr(
        main.users, "get", lambda user_id: {"id": 7, "display_name": "Tester"}
    )
    client.cookies.set(main.COOKIE_NAME, "token")
    yield
    client.cookies.clear()


@pytest.mark.parametrize("level", [1, 2, 3])
def test_bot_plays_a_legal_move(level):
    move = bot.choose_move(START_FEN, level, random.Random(1))
    assert move in chess.Board(START_FEN).legal_moves


@pytest.mark.parametrize("level", [2, 3])
def test_bot_finds_mate_in_one(level):
    assert bot.choose_move(MATE_IN_ONE, level).uci() == "h5f7"


@pytest.mark.parametrize("level", [2, 3])
def test_bot_takes_a_free_queen(level):
    assert bot.choose_move(FREE_QUEEN, level).uci() == "a1a8"


def test_bot_stops_at_the_time_limit(monkeypatch):
    monkeypatch.setattr(bot, "TIME_LIMIT", 0.05)
    start = time.monotonic()
    move = bot.choose_move(START_FEN, 3)
    assert time.monotonic() - start < 1
    assert move in chess.Board(START_FEN).legal_moves


def test_bot_needs_sign_in():
    client.cookies.clear()
    response = client.post("/bot/move", json={"fen": START_FEN})
    assert response.status_code == 401


def test_bot_answers_with_its_move_and_the_new_position(signed_in):
    response = client.post("/bot/move", json={"fen": MATE_IN_ONE, "level": 3})
    assert response.status_code == 200
    body = response.json()
    assert body["move"] == "h5f7"
    assert body["san"] == "Qxf7#"
    assert body["game_over"] is True
    assert body["result"] == {"winner": "white", "reason": "checkmate"}
    assert chess.Board(body["fen"]).is_checkmate()


def test_bot_rejects_a_bad_position(signed_in):
    response = client.post("/bot/move", json={"fen": "not a position"})
    assert response.status_code == 400


def test_bot_rejects_a_finished_game(signed_in):
    board = chess.Board(MATE_IN_ONE)
    board.push_uci("h5f7")
    response = client.post("/bot/move", json={"fen": board.fen()})
    assert response.status_code == 400


def test_bot_level_is_checked(signed_in):
    response = client.post("/bot/move", json={"fen": START_FEN, "level": 9})
    assert response.status_code == 422


def test_move_reports_the_result():
    response = client.post("/move", json={"fen": MATE_IN_ONE, "move": "h5f7"})
    assert response.json()["san"] == "Qxf7#"
    assert response.json()["result"] == {"winner": "white", "reason": "checkmate"}


def test_bot_plays_your_move_then_answers(signed_in):
    response = client.post(
        "/bot/move", json={"fen": START_FEN, "move": "e2e4", "level": 1}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["played"] == {"move": "e2e4", "san": "e4"}
    board = chess.Board(START_FEN)
    board.push_uci("e2e4")
    assert chess.Move.from_uci(body["move"]) in board.legal_moves
    assert chess.Board(body["fen"]).turn == chess.WHITE


def test_bot_refuses_your_illegal_move(signed_in):
    response = client.post("/bot/move", json={"fen": START_FEN, "move": "e2e5"})
    assert response.status_code == 400
    assert response.json() == {"detail": "illegal move"}


def test_bot_has_no_answer_when_your_move_ends_the_game(signed_in):
    # White to play Qxf7#: Black (the bot) is mated and does not move.
    response = client.post("/bot/move", json={"fen": MATE_IN_ONE, "move": "h5f7"})
    body = response.json()
    assert body["played"] == {"move": "h5f7", "san": "Qxf7#"}
    assert body["move"] is None
    assert body["result"] == {"winner": "white", "reason": "checkmate"}

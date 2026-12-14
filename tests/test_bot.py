import random
import time

import chess
import pytest
from fastapi.testclient import TestClient

from backend import bot
from backend.main import app

client = TestClient(app)

START_FEN = chess.STARTING_FEN
# White to move: Qh5xf7 is mate (Scholar's mate).
MATE_IN_ONE = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
# White to move: the rook on a1 can take a free queen on a8.
FREE_QUEEN = "q3k3/8/8/8/8/8/8/R3K3 w - - 0 1"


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


def test_move_reports_the_result():
    response = client.post("/move", json={"fen": MATE_IN_ONE, "move": "h5f7"})
    assert response.json()["san"] == "Qxf7#"
    assert response.json()["result"] == {"winner": "white", "reason": "checkmate"}

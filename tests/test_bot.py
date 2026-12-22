import random
import time

import chess
import pytest
from fastapi.testclient import TestClient

from backend import book, bot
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


# The randomness never costs a mate or a free queen, whatever it rolls.
@pytest.mark.parametrize("seed", range(4))
@pytest.mark.parametrize("level", [2, 3])
def test_bot_finds_mate_in_one(level, seed):
    assert bot.choose_move(MATE_IN_ONE, level, random.Random(seed)).uci() == "h5f7"


@pytest.mark.parametrize("seed", range(4))
@pytest.mark.parametrize("level", [2, 3])
def test_bot_takes_a_free_queen(level, seed):
    assert bot.choose_move(FREE_QUEEN, level, random.Random(seed)).uci() == "a1a8"


def test_every_book_line_is_a_legal_game():
    assert len(book.LINES) >= 30
    for line in book.LINES:
        board = chess.Board()
        for san in line.split():
            board.push_san(san)


@pytest.mark.parametrize("level", [1, 2, 3])
def test_games_start_differently(level):
    firsts = {
        bot.choose_move(START_FEN, level, random.Random(seed)).uci()
        for seed in range(40)
    }
    assert firsts <= {"e2e4", "d2d4", "c2c4", "g1f3"}
    assert len(firsts) >= 3


def test_the_book_matches_positions_not_move_orders():
    # 1.Nf3 d5 2.d4 is the London System position reached by another order.
    board = chess.Board()
    for san in ["Nf3", "d5", "d4"]:
        board.push_san(san)
    for seed in range(10):
        assert bot.choose_move(board.fen(), 3, random.Random(seed)).uci() == "g8f6"


def test_out_of_the_book_it_picks_among_moves_near_the_best():
    e4, d4, a3 = (chess.Move.from_uci(m) for m in ("e2e4", "d2d4", "a2a3"))
    scored = [(30, 30, e4), (22, 22, d4), (5, 5, a3)]
    picks = {
        bot._pick(scored, bot.SPREAD, random.Random(seed))[2] for seed in range(50)
    }
    assert picks == {e4, d4}
    # In a real search too: e4 and d4 score the same in the start position.
    deadline = time.monotonic() + 10
    moves = {
        bot._best(chess.Board(), 1, 0, random.Random(seed), deadline, bot.SPREAD)[0]
        for seed in range(20)
    }
    assert len(moves) >= 2


def test_suggestions_on_the_analysis_board_do_not_change(monkeypatch):
    # No time limit, so a busy machine cannot stop one search a depth early.
    monkeypatch.setattr(bot, "TIME_LIMIT", 60)
    after_e4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
    first = bot.suggest(after_e4, depth=3)
    assert first["depth"] == 3
    assert bot.suggest(after_e4, depth=3)["move"] == first["move"]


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

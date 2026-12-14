import datetime
import json
import random

import chess
import pytest
from fastapi.testclient import TestClient

from backend import puzzles
from backend.main import app

pytestmark = pytest.mark.usefixtures("migrated", "site")

client = TestClient(app)

SAMPLE = [
    {
        "id": 1,
        "fen": "6k1/5ppp/8/8/8/8/5PPP/1R4K1 b - - 0 1",
        "moves": ["g8f8", "b1b8"],
        "rating": 900,
        "themes": ["Mate in 1"],
    },
    {
        "id": 2,
        "fen": "r5k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1",
        "moves": ["a8a2", "a1a2"],
        "rating": 1250,
        "themes": ["Winning material"],
    },
    {
        "id": 3,
        "fen": "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1",
        "moves": ["h7h6", "d1d8"],
        "rating": 2200,
        "themes": ["Mate in 1"],
    },
]


@pytest.fixture(autouse=True)
def sample(tmp_path, monkeypatch):
    path = tmp_path / "puzzles.json"
    path.write_text(json.dumps(SAMPLE))
    monkeypatch.setattr(puzzles, "PUZZLES_FILE", path)
    puzzles.all_puzzles.cache_clear()
    puzzles._by_id.cache_clear()
    yield
    puzzles.all_puzzles.cache_clear()
    puzzles._by_id.cache_clear()


def test_the_shipped_puzzles_are_sound():
    """Every puzzle in backend/puzzles.json is legal and ends well."""
    shipped = json.loads(
        (puzzles.Path(puzzles.__file__).parent / "puzzles.json").read_text()
    )
    assert len(shipped) >= 50
    assert len({p["id"] for p in shipped}) == len(shipped)
    for puzzle in shipped:
        board = chess.Board(puzzle["fen"])
        assert len(puzzle["moves"]) % 2 == 0, puzzle["id"]
        for uci in puzzle["moves"]:
            move = chess.Move.from_uci(uci)
            assert move in board.legal_moves, (puzzle["id"], uci)
            board.push(move)
        if any(t.startswith("Mate") for t in puzzle["themes"]):
            assert board.is_checkmate(), puzzle["id"]


def test_puzzles_need_sign_in():
    assert client.get("/puzzles/next").status_code == 401


def test_next_is_near_your_rating_and_new(make_player):
    me = make_player("Puzzle fan")
    answer = client.get("/puzzles/next", headers=me.cookie).json()
    assert answer["rating"] == 1200
    assert answer["puzzle"]["id"] == 2  # the only one within 150 of 1200
    client.post("/puzzles/2/result", json={"solved": True}, headers=me.headers)
    later = puzzles.next_for(me.id, random.Random(1))
    assert later["puzzle"]["id"] != 2


def test_first_try_is_rated_once(make_player):
    me = make_player("Puzzle rated")
    won = client.post("/puzzles/2/result", json={"solved": True}, headers=me.headers)
    assert won.json()["rated"] and won.json()["change"] > 0
    again = client.post("/puzzles/2/result", json={"solved": False}, headers=me.headers)
    assert again.json() == {"rating": won.json()["rating"], "change": 0, "rated": False}
    lost = client.post("/puzzles/1/result", json={"solved": False}, headers=me.headers)
    assert lost.json()["change"] < 0
    stats = client.get("/puzzles/3", headers=me.cookie).json()
    assert (stats["solved"], stats["streak"]) == (1, 0)


def test_a_hint_makes_it_unrated(make_player):
    me = make_player("Puzzle hint")
    answer = client.post(
        "/puzzles/3/result", json={"solved": True, "hinted": True}, headers=me.headers
    )
    assert answer.json() == {"rating": 1200, "change": 0, "rated": False}


def test_unknown_puzzle_and_daily(make_player):
    me = make_player("Puzzle daily")
    assert client.get("/puzzles/99", headers=me.cookie).status_code == 404
    one = puzzles.daily(me.id, datetime.date(2026, 12, 14))["puzzle"]
    two = puzzles.daily(me.id, datetime.date(2026, 12, 14))["puzzle"]
    assert one == two

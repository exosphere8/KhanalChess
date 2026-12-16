import datetime

import pytest
from fastapi.testclient import TestClient

from backend import analyses
from backend.main import app
from backend.migrate import connect

pytestmark = pytest.mark.usefixtures("migrated", "site")

client = TestClient(app)

MOVES = ["f2f3", "e7e5", "g2g4", "d8h4"]  # Fool's mate: Black wins


def bot_game(player, status="lost", moves=MOVES):
    with connect() as conn:
        return conn.execute(
            "INSERT INTO games (player_id, bot_level, player_color, moves, status)"
            " VALUES (%s, 2, 'white', %s, %s) RETURNING id",
            (player.id, moves, status),
        ).fetchone()[0]


def online_game(white, black, status="finished", moves=MOVES):
    with connect() as conn:
        return conn.execute(
            "INSERT INTO online_games (white_id, black_id, moves, status)"
            " VALUES (%s, %s, %s, %s) RETURNING id",
            (white.id, black.id, moves, status),
        ).fetchone()[0]


def report(positions=None):
    positions = positions or len(MOVES) + 1
    views = [{"cp": 20, "best": "e2e4", "cp2": 10} for _ in range(positions - 1)]
    return {"engine": "Stockfish 19 lite", "depth": 12, "positions": [*views, {}]}


@pytest.fixture
def limits_now(monkeypatch):
    """The daily limits in force today, with small numbers."""
    monkeypatch.setattr(analyses, "LIMITS_FROM", datetime.date(2020, 1, 1))
    monkeypatch.setattr(analyses, "FREE_PER_DAY", 2)
    monkeypatch.setattr(analyses, "PRO_PER_DAY", 3)


def test_a_report_is_started_saved_and_opened_again(make_player):
    me = make_player("Report maker")
    game = bot_game(me)
    first = client.get(f"/analyses/bot/{game}", headers=me.cookie).json()
    assert first["started"] is False and first["report"] is None
    assert first["free_per_day"] == 3 and first["pro_per_day"] == 10

    assert client.post(f"/analyses/bot/{game}", headers=me.headers).status_code == 200
    saved = client.put(f"/analyses/bot/{game}", json=report(), headers=me.headers)
    assert saved.status_code == 200

    again = client.get(f"/analyses/bot/{game}", headers=me.cookie).json()
    assert again["started"] is True
    assert again["report"]["depth"] == 12
    assert again["report"]["positions"][0] == {
        "cp": 20,
        "mate": None,
        "best": "e2e4",
        "cp2": 10,
        "mate2": None,
    }


def test_both_players_of_an_online_game_may_analyse_it(make_player):
    white, black, stranger = (
        make_player("White"),
        make_player("Black"),
        make_player("Not in it"),
    )
    game = online_game(white, black)
    for player in (white, black):
        assert (
            client.post(f"/analyses/online/{game}", headers=player.headers).status_code
            == 200
        )
    assert (
        client.post(f"/analyses/online/{game}", headers=stranger.headers).status_code
        == 404
    )
    assert (
        client.get(f"/analyses/online/{game}", headers=stranger.cookie).status_code
        == 404
    )


def test_no_engine_while_a_game_is_being_played(make_player):
    me, them = make_player("Still playing"), make_player("Opponent")
    playing = bot_game(me, status="playing", moves=["e2e4"])
    live = online_game(me, them, status="playing", moves=["e2e4"])
    assert (
        client.post(f"/analyses/bot/{playing}", headers=me.headers).status_code == 409
    )
    assert (
        client.post(f"/analyses/online/{live}", headers=me.headers).status_code == 409
    )


def test_someone_elses_game_or_a_made_up_kind_is_not_found(make_player):
    me, other = make_player("Me"), make_player("Other")
    theirs = bot_game(other)
    assert client.post(f"/analyses/bot/{theirs}", headers=me.headers).status_code == 404
    assert (
        client.post(f"/analyses/puzzle/{theirs}", headers=other.headers).status_code
        == 404
    )


def test_a_report_must_be_started_and_cover_every_position(make_player):
    me = make_player("Careful")
    game = bot_game(me)
    not_started = client.put(f"/analyses/bot/{game}", json=report(), headers=me.headers)
    assert not_started.status_code == 409
    client.post(f"/analyses/bot/{game}", headers=me.headers)
    short = client.put(f"/analyses/bot/{game}", json=report(3), headers=me.headers)
    assert short.status_code == 400


@pytest.mark.parametrize(
    "bad",
    [
        {"cp": 10**9},
        {"mate": 9999},
        {"best": "e2e9"},
        {"best": "<script>"},
        {"note": "anything else"},
    ],
)
def test_odd_engine_views_are_refused(make_player, bad):
    me = make_player("Odd")
    game = bot_game(me)
    client.post(f"/analyses/bot/{game}", headers=me.headers)
    body = report()
    body["positions"][0] = bad
    assert (
        client.put(f"/analyses/bot/{game}", json=body, headers=me.headers).status_code
        == 422
    )


def test_signing_in_is_needed(make_player):
    me = make_player("Signed out")
    game = bot_game(me)
    assert client.get(f"/analyses/bot/{game}").status_code == 401


def test_free_plan_daily_limit(make_player, limits_now):
    me = make_player("Free reports")
    games = [bot_game(me) for _ in range(3)]
    first = client.post(f"/analyses/bot/{games[0]}", headers=me.headers).json()
    assert first["left_today"] == 1 and first["per_day"] == 2
    client.post(f"/analyses/bot/{games[1]}", headers=me.headers)

    third = client.post(f"/analyses/bot/{games[2]}", headers=me.headers)
    assert third.status_code == 402 and third.json()["detail"] == "free_limit"
    # A report already started opens again without counting.
    again = client.post(f"/analyses/bot/{games[0]}", headers=me.headers)
    assert again.status_code == 200 and again.json()["left_today"] == 0


def test_pro_plan_gets_more(make_player, limits_now):
    me = make_player("Pro reports")
    with connect() as conn:
        conn.execute("UPDATE users SET plan = 'pro' WHERE id = %s", (me.id,))
    games = [bot_game(me) for _ in range(4)]
    for game in games[:3]:
        assert (
            client.post(f"/analyses/bot/{game}", headers=me.headers).status_code == 200
        )
    assert (
        client.post(f"/analyses/bot/{games[3]}", headers=me.headers).status_code == 402
    )


def test_no_limit_before_the_first_of_january(make_player, monkeypatch):
    monkeypatch.setattr(analyses, "FREE_PER_DAY", 1)
    me = make_player("Early")
    games = [bot_game(me) for _ in range(3)]
    for game in games:
        answer = client.post(f"/analyses/bot/{game}", headers=me.headers)
        assert answer.status_code == 200 and answer.json()["left_today"] is None


def test_reports_go_with_a_deleted_account(make_player):
    me = make_player("Leaving")
    game = bot_game(me)
    client.post(f"/analyses/bot/{game}", headers=me.headers)
    with connect() as conn:
        conn.execute("DELETE FROM users WHERE id = %s", (me.id,))
        left = conn.execute(
            "SELECT count(*) FROM analyses WHERE user_id = %s", (me.id,)
        ).fetchone()[0]
    assert left == 0

import os
from datetime import timedelta

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend import friends, migrate, sessions
from backend.main import app
from backend.session_cookie import COOKIE_NAME

pytestmark = pytest.mark.usefixtures("migrated")

client = TestClient(app)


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
def make_player():
    """Make throwaway signed-in players: each is (user id, cookie header)."""
    made = []

    def make(name):
        with migrate.connect() as conn:
            user_id = conn.execute(
                "INSERT INTO users (display_name) VALUES (%s) RETURNING id", (name,)
            ).fetchone()[0]
        made.append(user_id)
        token = sessions.create(user_id, timedelta(hours=1))
        return user_id, {"Cookie": f"{COOKIE_NAME}={token}"}

    yield make
    with migrate.connect() as conn:
        conn.execute("DELETE FROM users WHERE id = ANY(%s)", (made,))


def finish_game(user_id, status, rating):
    """Record a finished game straight in the database."""
    with migrate.connect() as conn:
        conn.execute(
            "INSERT INTO games (player_id, bot_level, player_color, status)"
            " VALUES (%s, 2, 'white', %s)",
            (user_id, status),
        )
        conn.execute("UPDATE users SET rating = %s WHERE id = %s", (rating, user_id))


def test_everything_needs_sign_in():
    for method, url in [
        ("get", "/friends"),
        ("get", "/leaderboard"),
        ("get", "/users/search?q=ab"),
        ("get", "/users/1"),
        ("delete", "/friends/1"),
    ]:
        assert getattr(client, method)(url).status_code == 401, url
    response = client.post("/friends/requests", json={"user_id": 1})
    assert response.status_code == 401


def test_a_request_then_accept_makes_friends(make_player):
    ann, ann_cookie = make_player("Ann friendtest")
    bob, bob_cookie = make_player("Bob friendtest")

    sent = client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    assert sent.json() == {"friend_status": "outgoing"}
    assert client.get("/friends", headers=ann_cookie).json()["outgoing"] == [
        {"id": bob, "display_name": "Bob friendtest", "rating": 1200}
    ]
    assert [
        p["id"] for p in client.get("/friends", headers=bob_cookie).json()["incoming"]
    ] == [ann]

    accepted = client.post(f"/friends/requests/{ann}/accept", headers=bob_cookie)
    assert accepted.status_code == 204
    for cookie, other in [(ann_cookie, bob), (bob_cookie, ann)]:
        lists = client.get("/friends", headers=cookie).json()
        assert [p["id"] for p in lists["friends"]] == [other]
        assert lists["incoming"] == lists["outgoing"] == []


def test_asking_back_accepts(make_player):
    ann, ann_cookie = make_player("Ann friendtest")
    bob, bob_cookie = make_player("Bob friendtest")
    client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    back = client.post("/friends/requests", json={"user_id": ann}, headers=bob_cookie)
    assert back.json() == {"friend_status": "friends"}


def test_asking_twice_keeps_one_request(make_player):
    ann, ann_cookie = make_player("Ann friendtest")
    bob, _ = make_player("Bob friendtest")
    for _ in range(2):
        client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    with migrate.connect() as conn:
        count = conn.execute(
            "SELECT count(*) FROM friendships WHERE requester_id = %s", (ann,)
        ).fetchone()[0]
    assert count == 1


def test_you_cannot_add_yourself_or_nobody(make_player):
    ann, cookie = make_player("Ann friendtest")
    me = client.post("/friends/requests", json={"user_id": ann}, headers=cookie)
    assert me.status_code == 400
    nobody = client.post("/friends/requests", json={"user_id": 2**62}, headers=cookie)
    assert nobody.status_code == 404


def test_accepting_needs_a_request(make_player):
    _, cookie = make_player("Ann friendtest")
    bob, _ = make_player("Bob friendtest")
    assert (
        client.post(f"/friends/requests/{bob}/accept", headers=cookie).status_code
        == 404
    )


def test_decline_and_unfriend_remove_the_row(make_player):
    ann, ann_cookie = make_player("Ann friendtest")
    bob, bob_cookie = make_player("Bob friendtest")
    client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    assert client.delete(f"/friends/{ann}", headers=bob_cookie).status_code == 204
    assert client.get("/friends", headers=ann_cookie).json()["outgoing"] == []

    client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    client.post(f"/friends/requests/{ann}/accept", headers=bob_cookie)
    assert client.delete(f"/friends/{bob}", headers=ann_cookie).status_code == 204
    assert client.get("/friends", headers=bob_cookie).json()["friends"] == []


def test_too_many_waiting_requests(make_player, monkeypatch):
    monkeypatch.setattr(friends, "MAX_WAITING", 1)
    _, cookie = make_player("Ann friendtest")
    bob, _ = make_player("Bob friendtest")
    cid, _ = make_player("Cid friendtest")
    client.post("/friends/requests", json={"user_id": bob}, headers=cookie)
    response = client.post("/friends/requests", json={"user_id": cid}, headers=cookie)
    assert response.status_code == 429


def test_profile_shows_the_record_and_friend_status(make_player):
    ann, ann_cookie = make_player("Ann friendtest")
    bob, bob_cookie = make_player("Bob friendtest")
    finish_game(bob, "won", 1216)
    finish_game(bob, "lost", 1216)
    finish_game(bob, "drawn", 1216)
    client.post("/friends/requests", json={"user_id": bob}, headers=ann_cookie)
    response = client.get(f"/users/{bob}", headers=ann_cookie)
    assert response.json() == {
        "id": bob,
        "display_name": "Bob friendtest",
        "rating": 1216,
        "wins": 1,
        "losses": 1,
        "draws": 1,
        "friend_status": "outgoing",
    }
    assert (
        client.get(f"/users/{ann}", headers=bob_cookie).json()["friend_status"]
        == "incoming"
    )
    assert (
        client.get(f"/users/{ann}", headers=ann_cookie).json()["friend_status"]
        == "self"
    )
    assert client.get(f"/users/{2**62}", headers=ann_cookie).status_code == 404


def test_search_finds_others_by_name(make_player):
    ann, cookie = make_player("Ann searchtest")
    bob, _ = make_player("Bob searchtest")
    make_player("Cid 100%_searchtest")
    found = client.get("/users/search?q=SEARCHTEST", headers=cookie).json()["players"]
    names = [p["display_name"] for p in found]
    assert "Bob searchtest" in names
    assert "Ann searchtest" not in names  # never yourself
    # % and _ match only themselves.
    literal = client.get("/users/search?q=100%25_", headers=cookie).json()["players"]
    assert [p["display_name"] for p in literal] == ["Cid 100%_searchtest"]
    assert client.get("/users/search?q=b", headers=cookie).json() == {"players": []}


def test_leaderboard_ranks_by_rating(make_player):
    ann, cookie = make_player("Ann boardtest")
    bob, _ = make_player("Bob boardtest")
    make_player("Cid boardtest")  # no finished games: not ranked
    finish_game(ann, "won", 9001)
    finish_game(bob, "won", 9000)
    board = client.get("/leaderboard", headers=cookie).json()
    top = board["players"][:2]
    assert [(p["rank"], p["id"]) for p in top] == [(1, ann), (2, bob)]
    assert top[0]["friend_status"] == "self"
    assert top[1]["wins"] == 1
    assert board["me"]["rank"] == 1
    assert "Cid boardtest" not in [p["display_name"] for p in board["players"]]


def test_unranked_player_has_no_place(make_player):
    _, cookie = make_player("Ann boardtest")
    assert client.get("/leaderboard", headers=cookie).json()["me"] is None


def test_rename(make_player):
    ann, cookie = make_player("Ann renametest")
    response = client.patch(
        "/me", json={"display_name": "  Night   Pool "}, headers=cookie
    )
    assert response.json()["display_name"] == "Night Pool"
    assert response.json()["id"] == ann
    assert client.get("/me", headers=cookie).json()["display_name"] == "Night Pool"
    for bad in ["ab", "x" * 25, "<script>", "-dash", "emoji 🙂"]:
        response = client.patch("/me", json={"display_name": bad}, headers=cookie)
        assert response.status_code == 400, bad


def test_first_name_change_is_free_then_wait_90_days(make_player):
    ann, cookie = make_player("Ann waittest")
    # A new player may change their name straight away.
    assert client.get("/me", headers=cookie).json()["next_name_change_at"] is None
    first = client.patch("/me", json={"display_name": "Ann First"}, headers=cookie)
    assert first.status_code == 200
    wait_until = first.json()["next_name_change_at"]
    assert wait_until is not None

    # A second change inside 90 days is refused, with the date it opens.
    again = client.patch("/me", json={"display_name": "Ann Second"}, headers=cookie)
    assert again.status_code == 403
    assert again.json()["detail"]["next_name_change_at"] == wait_until
    assert client.get("/me", headers=cookie).json()["display_name"] == "Ann First"
    # Keeping the same name, and a broken name, are not counted as changes.
    same = client.patch("/me", json={"display_name": "Ann First"}, headers=cookie)
    assert same.status_code == 200
    assert (
        client.patch("/me", json={"display_name": "x"}, headers=cookie).status_code
        == 400
    )

    # 90 days later it is allowed again.
    with migrate.connect() as conn:
        conn.execute(
            "UPDATE users SET name_changed_at = now() - interval '91 days'"
            " WHERE id = %s",
            (ann,),
        )
    assert client.get("/me", headers=cookie).json()["next_name_change_at"] is None
    later = client.patch("/me", json={"display_name": "Ann Second"}, headers=cookie)
    assert later.status_code == 200

import chess
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend import live, migrate, online
from backend.main import app
from backend.session_cookie import COOKIE_NAME

pytestmark = pytest.mark.usefixtures("migrated", "site")

client = TestClient(app)
SITE = "http://localhost:5173"  # the same as in conftest.py


def befriend(a, b):
    with migrate.connect() as conn:
        conn.execute(
            "INSERT INTO friendships (requester_id, addressee_id, status)"
            " VALUES (%s, %s, 'accepted')",
            (a.id, b.id),
        )


def rating(player):
    with migrate.connect() as conn:
        return conn.execute(
            "SELECT rating FROM users WHERE id = %s", (player.id,)
        ).fetchone()[0]


def timed_game(make_player, clock="3+2"):
    white, black = make_player("White timed"), make_player("Black timed")
    challenge = online.create_challenge(white.id, None, "white", clock)
    started, _ = online.accept_challenge(black.id, challenge["code"])
    return white, black, started


def think(game_id, seconds):
    """As if the side to move had been thinking this long."""
    with migrate.connect() as conn:
        conn.execute(
            "UPDATE online_games"
            " SET turn_started_at = now() - make_interval(secs => %s) WHERE id = %s",
            (seconds, game_id),
        )


@pytest.fixture
def game(make_player):
    """A started game: (white, black, game)."""
    white, black = make_player("White test"), make_player("Black test")
    challenge = online.create_challenge(white.id, None, "white")
    started, _ = online.accept_challenge(black.id, challenge["code"])
    return white, black, started


# ---------------------------------------------------------------- challenges


def test_challenges_need_sign_in():
    assert client.post("/challenges", json={}).status_code == 401
    assert client.get("/challenges").status_code == 401
    assert client.get("/online-games").status_code == 401


def test_only_friends_can_be_challenged(make_player):
    ann, bob = make_player("Ann"), make_player("Bob")
    response = client.post(
        "/challenges", json={"opponent_id": bob.id}, headers=ann.headers
    )
    assert response.status_code == 403
    befriend(ann, bob)
    response = client.post(
        "/challenges",
        json={"opponent_id": bob.id, "color": "black"},
        headers=ann.headers,
    )
    assert response.status_code == 201
    code = response.json()["code"]
    assert len(code) >= 16
    incoming = client.get("/challenges", headers=bob.headers).json()["incoming"]
    assert [c["code"] for c in incoming] == [code]
    assert incoming[0]["challenger"]["id"] == ann.id


def test_a_friend_challenge_is_private(make_player):
    ann, bob, eve = make_player("Ann"), make_player("Bob"), make_player("Eve")
    befriend(ann, bob)
    code = online.create_challenge(ann.id, bob.id, "white")["code"]
    assert client.get(f"/challenges/{code}", headers=eve.headers).status_code == 404
    assert (
        client.post(f"/challenges/{code}/accept", headers=eve.headers).status_code
        == 404
    )
    assert (
        client.get(f"/challenges/{code}", headers=bob.headers).json()["status"]
        == "open"
    )


def test_a_link_challenge_starts_a_game(make_player):
    ann, bob = make_player("Ann"), make_player("Bob")
    code = client.post(
        "/challenges", json={"color": "white"}, headers=ann.headers
    ).json()["code"]
    assert (
        client.post(f"/challenges/{code}/accept", headers=ann.headers).status_code
        == 400
    )
    response = client.post(f"/challenges/{code}/accept", headers=bob.headers)
    assert response.status_code == 200
    started = response.json()
    assert started["white"]["id"] == ann.id
    assert started["black"]["id"] == bob.id
    assert started["status"] == "playing"
    assert started["turn"] == "white"
    again = client.post(f"/challenges/{code}/accept", headers=bob.headers)
    assert again.status_code == 404
    assert (
        client.get("/online-games", headers=ann.headers).json()["games"][0]["id"]
        == (started["id"])
    )
    assert (
        client.get(f"/online-games/{started['id']}", headers=bob.headers).status_code
        == 200
    )


def test_decline_and_cancel(make_player):
    ann, bob = make_player("Ann"), make_player("Bob")
    befriend(ann, bob)
    first = online.create_challenge(ann.id, bob.id, "random")["code"]
    assert client.delete(f"/challenges/{first}", headers=bob.headers).status_code == 204
    assert (
        client.get(f"/challenges/{first}", headers=ann.headers).json()["status"]
        == "declined"
    )
    second = online.create_challenge(ann.id, bob.id, "random")["code"]
    assert (
        client.delete(f"/challenges/{second}", headers=ann.headers).status_code == 204
    )
    assert (
        client.post(f"/challenges/{second}/accept", headers=bob.headers).status_code
        == 404
    )


def test_too_many_open_challenges(make_player, monkeypatch):
    monkeypatch.setattr(online, "MAX_OPEN_CHALLENGES", 1)
    ann = make_player("Ann")
    assert client.post("/challenges", json={}, headers=ann.headers).status_code == 201
    assert client.post("/challenges", json={}, headers=ann.headers).status_code == 429


def test_changes_from_another_site_are_refused(make_player):
    ann = make_player("Ann")
    evil = {**ann.cookie, "Origin": "https://evil.example"}
    assert client.post("/challenges", json={}, headers=evil).status_code == 403
    assert (
        client.patch("/me", json={"display_name": "Hacked"}, headers=evil).status_code
        == 403
    )
    # Reading is fine, and every answer carries the safety headers.
    response = client.get("/me", headers=evil)
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == "no-store"


# --------------------------------------------------------------- game rules


def test_only_the_side_to_move_can_move(game):
    white, black, started = game
    with pytest.raises(online.OnlineError, match="not your turn"):
        online.play(black.id, started["id"], "e7e5", 0)
    with pytest.raises(online.OnlineError, match="out of date"):
        online.play(white.id, started["id"], "e2e4", 3)
    with pytest.raises(online.OnlineError, match="illegal"):
        online.play(white.id, started["id"], "e2e5", 0)
    after = online.play(white.id, started["id"], "e2e4", 0)
    assert after["moves"] == ["e2e4"]
    assert after["turn"] == "black"


def test_strangers_cannot_see_or_move(game, make_player):
    _, _, started = game
    eve = make_player("Eve")
    with pytest.raises(online.OnlineError, match="no such game"):
        online.get_game(eve.id, started["id"])
    with pytest.raises(online.OnlineError, match="no such game"):
        online.play(eve.id, started["id"], "e2e4", 0)


def test_checkmate_moves_both_ratings(game):
    white, black, started = game
    for ply, move in enumerate(["f2f3", "e7e5", "g2g4"]):
        player = white if ply % 2 == 0 else black
        online.play(player.id, started["id"], move, ply)
    over = online.play(black.id, started["id"], "d8h4", 3)
    assert over["status"] == "finished"
    assert over["winner"] == "black"
    assert over["reason"] == "checkmate"
    assert (over["white_change"], over["black_change"]) == (-16, 16)
    assert (rating(white), rating(black)) == (1184, 1216)
    with pytest.raises(online.OnlineError, match="over"):
        online.play(white.id, started["id"], "a2a3", 4)
    profile = client.get(f"/users/{black.id}", headers=white.headers).json()
    assert (profile["wins"], profile["losses"]) == (1, 0)


def test_resign(game):
    white, black, started = game
    over = online.resign(white.id, started["id"])
    assert (over["winner"], over["reason"]) == ("black", "resignation")


def test_draw_by_agreement(game):
    white, black, started = game
    offered = online.draw(white.id, started["id"], "offer")
    assert offered["draw_offer"] == "white"
    with pytest.raises(online.OnlineError):
        online.draw(white.id, started["id"], "accept")  # not your own offer
    declined = online.draw(black.id, started["id"], "decline")
    assert declined["draw_offer"] is None
    online.draw(black.id, started["id"], "offer")
    # Offering back when they already offered accepts.
    over = online.draw(white.id, started["id"], "offer")
    assert (over["status"], over["winner"], over["reason"]) == (
        "finished",
        None,
        "agreement",
    )
    assert over["white_change"] == 0


def test_rematch_swaps_colours_and_needs_no_friendship(game, make_player):
    white, black, started = game
    path = f"/online-games/{started['id']}/rematch"
    early = client.post(path, headers=white.headers)
    assert early.status_code == 400
    online.resign(white.id, started["id"])

    stranger = make_player("Stranger")
    assert client.post(path, headers=stranger.headers).status_code == 404

    asked = client.post(path, headers=white.headers)
    assert asked.status_code == 200
    challenge = asked.json()["challenge"]
    assert challenge["opponent"]["id"] == black.id
    assert challenge["color"] == "black"
    assert challenge["rematch_of"] == started["id"]
    # Asking twice gives the same challenge.
    again = client.post(path, headers=white.headers).json()["challenge"]
    assert again["code"] == challenge["code"]

    # Pressing Rematch too accepts: the new game starts, colours swapped.
    with white.socket() as w:
        receive(w, "hello")
        answer = client.post(path, headers=black.headers)
        new = answer.json()["game"]
        assert (new["white"]["id"], new["black"]["id"]) == (black.id, white.id)
        note = receive(w, "challenge_accepted")
        assert note["code"] == challenge["code"]
        assert note["game"]["id"] == new["id"]
    assert (
        client.get(f"/challenges/{challenge['code']}", headers=white.headers).json()[
            "status"
        ]
        == "accepted"
    )


def test_a_rematch_reaches_the_other_player(game):
    white, black, started = game
    online.resign(black.id, started["id"])
    with black.socket() as b:
        receive(b, "hello")
        client.post(f"/online-games/{started['id']}/rematch", headers=white.headers)
        note = receive(b, "challenge")
        assert note["challenge"]["rematch_of"] == started["id"]
        code = note["challenge"]["code"]
    accepted = client.post(f"/challenges/{code}/accept", headers=black.headers)
    assert accepted.status_code == 200


def test_a_move_answers_a_draw_offer(game):
    white, black, started = game
    online.draw(black.id, started["id"], "offer")
    assert online.play(white.id, started["id"], "e2e4", 0)["draw_offer"] is None


# ---------------------------------------------------------------- the socket


def receive(ws, kind):
    """The next message of this type, skipping the others."""
    for _ in range(20):
        message = ws.receive_json()
        if message["type"] == kind:
            return message
    raise AssertionError(f"no {kind} message")


def test_socket_needs_our_site_and_a_session(make_player):
    ann = make_player("Ann")
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(
            "/ws", headers={**ann.cookie, "Origin": "https://evil.example"}
        ):
            pass
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws", headers={"Origin": SITE}):
            pass
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(
            "/ws", headers={"Cookie": f"{COOKIE_NAME}=nope", "Origin": SITE}
        ):
            pass


def test_socket_says_hello_and_answers_pings(make_player):
    ann = make_player("Ann")
    with ann.socket() as ws:
        assert ws.receive_json() == {
            "type": "hello",
            "user": {"id": ann.id, "display_name": "Ann"},
        }
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}
        ws.send_text("not json")
        assert ws.receive_json()["detail"] == "bad message"
        ws.send_json({"type": "move", "game": 1, "move": "e2e4", "ply": 0, "extra": 1})
        assert ws.receive_json()["detail"] == "bad message"


def test_moves_and_chat_reach_both_players(game):
    white, black, started = game
    game_id = started["id"]
    with white.socket() as w, black.socket() as b:
        receive(w, "hello")
        receive(b, "hello")
        w.send_json({"type": "join", "game": game_id})
        assert receive(w, "game")["presence"] == {"white": True, "black": False}
        b.send_json({"type": "join", "game": game_id})
        receive(b, "game")
        assert receive(w, "presence")["presence"] == {"white": True, "black": True}

        w.send_json({"type": "move", "game": game_id, "move": "e2e4", "ply": 0})
        for ws in (w, b):
            update = receive(ws, "game")
            assert update["game"]["moves"] == ["e2e4"]
            assert update["last"] == {"move": "e2e4", "by": white.id}

        # Control and direction-faking characters are removed.
        b.send_json({"type": "chat", "game": game_id, "text": "  good‮ luck\x00!  "})
        for ws in (w, b):
            line = receive(ws, "chat")
            assert (line["text"], line["from"], line["name"]) == (
                "good luck!",
                black.id,
                "Black test",
            )


def test_chat_history_is_kept_only_in_memory(game):
    white, black, started = game
    game_id = started["id"]
    with white.socket() as w:
        receive(w, "hello")
        w.send_json({"type": "join", "game": game_id})
        receive(w, "game")
        w.send_json({"type": "chat", "game": game_id, "text": "hello there"})
        receive(w, "chat")
    with black.socket() as b:
        receive(b, "hello")
        b.send_json({"type": "join", "game": game_id})
        history = receive(b, "chat_history")["messages"]
        assert [m["text"] for m in history] == ["hello there"]
    with migrate.connect() as conn:
        tables = conn.execute(
            "SELECT table_name FROM information_schema.tables"
            " WHERE table_schema = 'public' AND table_name ILIKE '%%chat%%'"
        ).fetchall()
    assert tables == []


def test_chat_needs_the_game_and_is_rate_limited(game):
    white, _, started = game
    game_id = started["id"]
    with white.socket() as w:
        receive(w, "hello")
        w.send_json({"type": "chat", "game": game_id, "text": "hi"})
        assert receive(w, "error")["detail"] == "join the game first"
        w.send_json({"type": "join", "game": game_id})
        receive(w, "game")
        for _ in range(live.CHAT_LIMIT[0]):
            w.send_json({"type": "chat", "game": game_id, "text": "spam"})
            receive(w, "chat")
        w.send_json({"type": "chat", "game": game_id, "text": "spam"})
        assert receive(w, "error")["detail"] == "slow down a little"


def test_a_flood_closes_the_socket(make_player, monkeypatch):
    monkeypatch.setattr(live, "FLOOD_LIMIT", (3, 10.0))
    ann = make_player("Ann")
    with ann.socket() as ws:
        receive(ws, "hello")
        for _ in range(3):
            ws.send_json({"type": "ping"})
            receive(ws, "pong")
        ws.send_json({"type": "ping"})
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


def test_joining_someone_elses_game_fails(game, make_player):
    _, _, started = game
    eve = make_player("Eve")
    with eve.socket() as ws:
        receive(ws, "hello")
        ws.send_json({"type": "join", "game": started["id"]})
        assert receive(ws, "error")["detail"] == "no such game"


def test_claim_a_win_when_the_opponent_has_left(game, monkeypatch):
    white, black, started = game
    game_id = started["id"]
    with white.socket() as w:
        receive(w, "hello")
        w.send_json({"type": "join", "game": game_id})
        receive(w, "game")
        w.send_json({"type": "claim", "game": game_id})
        assert (
            receive(w, "error")["detail"]
            == "your opponent has not been gone long enough"
        )
        monkeypatch.setattr(live, "AWAY_BEFORE_CLAIM", 0.0)
        w.send_json({"type": "claim", "game": game_id})
        over = receive(w, "game")["game"]
        assert (over["winner"], over["reason"]) == ("white", "abandoned")


def test_a_challenge_reaches_the_friend_at_once(make_player):
    ann, bob = make_player("Ann"), make_player("Bob")
    befriend(ann, bob)
    with bob.socket() as b:
        receive(b, "hello")
        assert client.get("/friends", headers=ann.headers).json()["friends"][0][
            "online"
        ]
        client.post("/challenges", json={"opponent_id": bob.id}, headers=ann.headers)
        note = receive(b, "challenge")
        assert note["challenge"]["challenger"]["id"] == ann.id
    assert not client.get("/friends", headers=ann.headers).json()["friends"][0][
        "online"
    ]


def test_signing_out_closes_the_socket(make_player):
    ann = make_player("Ann")
    with ann.socket() as ws:
        receive(ws, "hello")
        assert client.post("/logout", headers=ann.headers).status_code == 204
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


def test_clean_chat():
    assert live.clean_chat("a\tb\nc") == "a b c"
    assert live.clean_chat("x" * 500) == "x" * live.CHAT_LENGTH
    assert live.clean_chat("​‮") == ""
    assert live.clean_chat("नमस्ते 🙂") == "नमस्ते 🙂"


# -------------------------------------------------------------------- clocks


def test_time_controls_match_the_api():
    from backend.main import ChallengeRequest

    allowed = ChallengeRequest.model_fields["clock"].annotation.__args__[0].__args__
    assert set(allowed) == set(online.CLOCKS)


def test_a_timed_challenge_starts_a_timed_game(make_player):
    white, black, started = timed_game(make_player)
    assert started["clock"] == {
        "control": "3+2",
        "initial": 180_000,
        "increment": 2_000,
        "white": 180_000,
        "black": 180_000,
        "running": None,
    }
    bad = client.post("/challenges", json={"clock": "1+0"}, headers=white.headers)
    assert bad.status_code == 422
    with pytest.raises(online.OnlineError, match="time control"):
        online.create_challenge(white.id, None, "white", "1+0")


def test_clocks_start_after_both_first_moves_and_add_the_increment(make_player):
    white, black, started = timed_game(make_player)
    gid = started["id"]
    think(gid, 30)
    first = online.play(white.id, gid, "e2e4", 0)
    assert first["clock"]["white"] == 180_000  # not running yet: no time spent
    think(gid, 30)
    second = online.play(black.id, gid, "e7e5", 1)
    assert second["clock"]["black"] == 180_000
    assert second["clock"]["running"] == "white"
    think(gid, 10)
    third = online.play(white.id, gid, "g1f3", 2)
    assert 171_000 <= third["clock"]["white"] <= 172_000  # 180 - 10 + 2
    assert third["clock"]["running"] == "black"


def test_running_out_of_time_loses(make_player):
    white, black, started = timed_game(make_player)
    gid = started["id"]
    online.play(white.id, gid, "e2e4", 0)
    online.play(black.id, gid, "e7e5", 1)
    think(gid, 60)
    early = online.flag(black.id, gid)
    assert early["status"] == "playing"
    think(gid, 181)
    over = online.flag(black.id, gid)
    assert (over["status"], over["winner"], over["reason"]) == (
        "finished",
        "black",
        "timeout",
    )
    assert over["clock"]["white"] == 0
    assert over["clock"]["running"] is None
    assert (rating(white), rating(black)) == (1184, 1216)


def test_a_move_after_the_time_ran_out_is_too_late(make_player):
    white, black, started = timed_game(make_player)
    gid = started["id"]
    online.play(white.id, gid, "e2e4", 0)
    online.play(black.id, gid, "e7e5", 1)
    think(gid, 200)
    late = online.play(white.id, gid, "g1f3", 2)
    assert (late["winner"], late["reason"]) == ("black", "timeout")
    assert late["moves"] == ["e2e4", "e7e5"]


def test_out_of_time_against_a_bare_king_is_a_draw(make_player, monkeypatch):
    white, black, started = timed_game(make_player)
    gid = started["id"]
    online.play(white.id, gid, "e2e4", 0)
    online.play(black.id, gid, "e7e5", 1)
    think(gid, 200)
    # White to move with king and queen, black has only a king.
    bare = chess.Board("4k3/8/8/8/8/8/8/3QK3 w - - 0 1")
    monkeypatch.setattr(online, "_board", lambda moves: bare.copy())
    over = online.flag(black.id, gid)
    assert (over["winner"], over["reason"]) == (
        None,
        "timeout vs insufficient material",
    )


def test_a_flag_over_the_socket_ends_the_game_for_both(make_player):
    white, black, started = timed_game(make_player)
    gid = started["id"]
    online.play(white.id, gid, "e2e4", 0)
    online.play(black.id, gid, "e7e5", 1)
    with white.socket() as w, black.socket() as b:
        receive(w, "hello")
        receive(b, "hello")
        b.send_json({"type": "flag", "game": gid})
        assert receive(b, "game")["game"]["status"] == "playing"
        think(gid, 200)
        b.send_json({"type": "flag", "game": gid})
        assert receive(b, "game")["game"]["reason"] == "timeout"
        assert receive(w, "game")["game"]["reason"] == "timeout"


def test_a_rematch_keeps_the_time_control(make_player):
    white, black, started = timed_game(make_player, "10+0")
    online.resign(white.id, started["id"])
    kind, challenge, _, _ = online.rematch(white.id, started["id"])
    assert (kind, challenge["clock"]) == ("challenge", "10+0")
    kind, new, _, _ = online.rematch(black.id, started["id"])
    assert new["clock"]["control"] == "10+0"


# --------------------------------------------------------------- matchmaking


def test_two_players_at_the_same_clock_are_matched(make_player):
    ann, bob, cat = make_player("Ann"), make_player("Bob"), make_player("Cat")
    with ann.socket() as a, bob.socket() as b, cat.socket() as c:
        for ws in (a, b, c):
            receive(ws, "hello")
        a.send_json({"type": "seek", "clock": "5+3"})
        assert receive(a, "seeking")["clock"] == "5+3"
        # Another clock waits on its own.
        c.send_json({"type": "seek", "clock": "10+0"})
        receive(c, "seeking")
        b.send_json({"type": "seek", "clock": "5+3"})
        game = receive(b, "matched")["game"]
        assert receive(a, "matched")["game"]["id"] == game["id"]
        assert {game["white"]["id"], game["black"]["id"]} == {ann.id, bob.id}
        assert game["clock"]["control"] == "5+3"
        c.send_json({"type": "unseek"})
        receive(c, "unseeked")


def test_you_are_never_matched_with_yourself(make_player):
    ann = make_player("Ann")
    with ann.socket() as one, ann.socket() as two:
        receive(one, "hello")
        receive(two, "hello")
        one.send_json({"type": "seek", "clock": "3+2"})
        receive(one, "seeking")
        two.send_json({"type": "seek", "clock": "3+2"})
        receive(two, "seeking")


def test_leaving_the_queue(make_player):
    ann, bob = make_player("Ann"), make_player("Bob")
    with ann.socket() as a:
        receive(a, "hello")
        a.send_json({"type": "seek", "clock": "3+2"})
        receive(a, "seeking")
        a.send_json({"type": "unseek"})
        receive(a, "unseeked")
    with ann.socket() as a:
        receive(a, "hello")
        a.send_json({"type": "seek", "clock": "3+2"})
        receive(a, "seeking")
    # Ann closed her socket while waiting: Bob waits instead of matching.
    with bob.socket() as b:
        receive(b, "hello")
        b.send_json({"type": "seek", "clock": "3+2"})
        receive(b, "seeking")


def test_a_seek_needs_a_known_clock(make_player):
    ann = make_player("Ann")
    with ann.socket() as a:
        receive(a, "hello")
        a.send_json({"type": "seek", "clock": "1+0"})
        assert receive(a, "error")["detail"] == "bad message"


# ---------------------------------------------------------------------- home


def test_home_lists_your_latest_games(game):
    white, black, started = game
    befriend(white, black)
    with migrate.connect() as conn:
        conn.execute(
            "INSERT INTO games (player_id, bot_level, player_color, status, reason,"
            " rating_change, finished_at) VALUES"
            " (%s, 3, 'white', 'won', 'checkmate', 22, now() - interval '1 hour')",
            (white.id,),
        )
    online.resign(black.id, started["id"])
    home = client.get("/me/home", headers=white.headers).json()
    assert home["friends"] == 1
    assert home["total_games"] == 2
    newest, older = home["games"]
    assert newest["kind"] == "online"
    assert newest["opponent"]["id"] == black.id
    assert (newest["result"], newest["reason"], newest["rating_change"]) == (
        "won",
        "resignation",
        16,
    )
    assert older["opponent"] == {
        "id": None,
        "display_name": "KhanalBot Hard",
        "rating": 1600,
    }
    assert older["result"] == "won"
    theirs = client.get("/me/home", headers=black.headers).json()
    assert theirs["games"][0]["result"] == "lost"
    assert client.get("/me/home").status_code == 401


# ------------------------------------------------------------ deleting an account


def test_deleting_needs_the_word_delete(make_player):
    me = make_player("Keeps account")
    for body in ({}, {"confirm": "yes"}, {"confirm": "delete"}):
        answer = client.request("DELETE", "/me", json=body, headers=me.headers)
        assert answer.status_code in (400, 422)
    assert client.get("/me", headers=me.cookie).status_code == 200
    assert (
        client.request("DELETE", "/me", json={"confirm": "DELETE"}).status_code == 401
    )


def test_deleting_an_account_removes_it_and_signs_out(make_player):
    me, friend = make_player("Leaving soon"), make_player("Stays here")
    befriend(me, friend)
    from backend import games

    games.start(me.id, 1, "white")
    answer = client.request(
        "DELETE", "/me", json={"confirm": "DELETE"}, headers=me.headers
    )
    assert answer.status_code == 204
    assert COOKIE_NAME in answer.headers.get("set-cookie", "")
    assert client.get("/me", headers=me.cookie).status_code == 401
    with migrate.connect() as conn:
        left = conn.execute(
            "SELECT (SELECT count(*) FROM users WHERE id = %(id)s)"
            " + (SELECT count(*) FROM sessions WHERE user_id = %(id)s)"
            " + (SELECT count(*) FROM games WHERE player_id = %(id)s)"
            " + (SELECT count(*) FROM friendships"
            "    WHERE %(id)s IN (requester_id, addressee_id))",
            {"id": me.id},
        ).fetchone()[0]
    assert left == 0


def test_deleting_resigns_live_games_and_keeps_them_for_the_other_player(game):
    white, black, started = game
    before = rating(black)
    with black.socket() as ws:
        receive(ws, "hello")
        answer = client.request(
            "DELETE", "/me", json={"confirm": "DELETE"}, headers=white.headers
        )
        assert answer.status_code == 204
        sent = receive(ws, "game")["game"]
    assert (sent["winner"], sent["reason"]) == ("black", "resignation")
    assert sent["white"] == {
        "id": None,
        "display_name": "Deleted player",
        "rating": None,
    }
    assert rating(black) > before
    kept = online.get_game(black.id, started["id"])
    assert kept["status"] == "finished"
    history = client.get("/me/home", headers=black.cookie).json()["games"]
    assert history[0]["opponent"]["display_name"] == "Deleted player"
    answer = client.post(
        f"/online-games/{started['id']}/rematch", headers=black.headers
    )
    assert answer.status_code == 410

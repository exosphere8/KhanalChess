"""Fixtures shared by the tests that use the database."""

import os
from datetime import timedelta

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend import migrate, sessions
from backend.main import app
from backend.session_cookie import COOKIE_NAME

client = TestClient(app)
SITE = "http://localhost:5173"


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
def site(monkeypatch):
    monkeypatch.setenv("FRONTEND_URL", SITE)


class Player:
    def __init__(self, user_id, token, name):
        self.id, self.token, self.name = user_id, token, name
        self.cookie = {"Cookie": f"{COOKIE_NAME}={token}"}
        self.headers = {**self.cookie, "Origin": SITE}

    def socket(self):
        return client.websocket_connect("/ws", headers=self.headers)


@pytest.fixture
def make_player():
    made = []

    def make(name="Online test"):
        with migrate.connect() as conn:
            user_id = conn.execute(
                "INSERT INTO users (display_name) VALUES (%s) RETURNING id", (name,)
            ).fetchone()[0]
        made.append(user_id)
        return Player(user_id, sessions.create(user_id, timedelta(hours=1)), name)

    yield make
    with migrate.connect() as conn:
        # A deleted player's online games stay for the other player, so
        # take the test games away first.
        conn.execute(
            "DELETE FROM online_games WHERE white_id = ANY(%s) OR black_id = ANY(%s)",
            (made, made),
        )
        conn.execute("DELETE FROM users WHERE id = ANY(%s)", (made,))

"""The ID token checks in google_auth. No database needed."""

import base64
import json
import time

import httpx2
import pytest
from fastapi.testclient import TestClient

from backend import google_auth
from backend.main import app
from backend.session_cookie import COOKIE_NAME, STATE_COOKIE_NAME

CLIENT_ID = "test-client-id"


@pytest.fixture(autouse=True)
def client_id(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-client-secret")


def good_claims(**changes):
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "exp": int(time.time()) + 3600,
        "sub": "1234567890",
        "email": "gia@example.com",
        "email_verified": True,
        "name": "Gia",
    }
    claims.update(changes)
    return {k: v for k, v in claims.items() if v is not None}


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def make_token(claims) -> str:
    header = b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    return f"{header}.{b64(json.dumps(claims).encode())}.signature"


def refused(claims):
    with pytest.raises(google_auth.GoogleError):
        google_auth.check_claims(claims)


# check_claims


def test_good_claims_give_the_identity():
    identity = google_auth.check_claims(good_claims())
    assert identity == {
        "sub": "1234567890",
        "email": "gia@example.com",
        "display_name": "Gia",
    }


def test_issuer_without_https_is_also_google():
    google_auth.check_claims(good_claims(iss="accounts.google.com"))


def test_missing_name_falls_back_to_the_email():
    identity = google_auth.check_claims(good_claims(name=None))
    assert identity["display_name"] == "gia"


@pytest.mark.parametrize(
    "changes",
    [
        {"iss": "https://evil.example.com"},
        {"iss": None},
        {"aud": "someone-elses-client-id"},
        {"aud": None},
        {"exp": int(time.time()) - 1},
        {"exp": None},
        {"exp": "tomorrow"},
        {"exp": True},
        {"sub": None},
        {"sub": ""},
        {"email": None},
        {"email": ""},
        {"email_verified": False},
        {"email_verified": None},
        {"email_verified": "true"},
    ],
    ids=lambda changes: ", ".join(f"{k}={v!r}" for k, v in changes.items()),
)
def test_bad_claims_are_refused(changes):
    refused(good_claims(**changes))


# read_claims


def test_a_token_is_read_back():
    assert google_auth.read_claims(make_token(good_claims())) == good_claims()


@pytest.mark.parametrize(
    "token",
    [
        "only.two",
        "a.b.c.d",
        "header.***.signature",
        f"header.{b64(b'not json')}.signature",
        f"header.{b64(b'[1, 2]')}.signature",
    ],
)
def test_unreadable_tokens_are_refused(token):
    with pytest.raises(google_auth.GoogleError):
        google_auth.read_claims(token)


# get_identity, with Google's token endpoint faked


class FakeResponse:
    def __init__(self, status_code=200, body=None, text=None):
        self.status_code = status_code
        self._body = body
        self._text = text

    def json(self):
        if self._text is not None:
            return json.loads(self._text)
        return self._body


def google_answers(monkeypatch, response):
    monkeypatch.setattr(google_auth.httpx2, "post", lambda *a, **k: response)


def test_get_identity_returns_the_checked_identity(monkeypatch):
    token = make_token(good_claims())
    google_answers(monkeypatch, FakeResponse(body={"id_token": token}))
    assert google_auth.get_identity("code")["sub"] == "1234567890"


@pytest.mark.parametrize(
    "response",
    [
        FakeResponse(status_code=400, body={"error": "invalid_grant"}),
        FakeResponse(text="<html>not json</html>"),
        FakeResponse(body=["not", "an", "object"]),
        FakeResponse(body={}),
        FakeResponse(body={"id_token": ""}),
        FakeResponse(body={"id_token": make_token(good_claims(email=None))}),
    ],
    ids=["400", "not-json", "not-object", "no-token", "empty-token", "no-email"],
)
def test_bad_answers_from_google_are_refused(monkeypatch, response):
    google_answers(monkeypatch, response)
    with pytest.raises(google_auth.GoogleError):
        google_auth.get_identity("code")


def test_network_error_is_a_google_error(monkeypatch):
    def unreachable(*args, **kwargs):
        raise httpx2.ConnectError("no route")

    monkeypatch.setattr(google_auth.httpx2, "post", unreachable)
    with pytest.raises(google_auth.GoogleError):
        google_auth.get_identity("code")


# The callback, end to end, without a database


def test_callback_with_a_token_without_email_gives_502_not_500(monkeypatch):
    token = make_token(good_claims(email=None))
    google_answers(monkeypatch, FakeResponse(body={"id_token": token}))
    client = TestClient(app, raise_server_exceptions=False)
    response = client.get(
        "/auth/google/callback?code=abc&state=s1",
        headers={"Cookie": f"{STATE_COOKIE_NAME}=s1"},
        follow_redirects=False,
    )
    assert response.status_code == 502
    assert response.json() == {"detail": "Google sign-in failed"}
    assert COOKIE_NAME not in response.headers.get("set-cookie", "")

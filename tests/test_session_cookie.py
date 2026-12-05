from fastapi import Response

from backend.session_cookie import (
    clear_session_cookie,
    clear_state_cookie,
    set_session_cookie,
    set_state_cookie,
)


def test_set_cookie_has_the_agreed_rules():
    response = Response()
    set_session_cookie(response, "abc")
    header = response.headers["set-cookie"].lower()
    assert "kc_session=abc" in header
    assert "httponly" in header
    assert "secure" in header
    assert "samesite=lax" in header
    assert "path=/" in header
    assert "max-age=604800" in header
    assert "domain" not in header


def test_clear_cookie_expires_it_now():
    response = Response()
    clear_session_cookie(response)
    header = response.headers["set-cookie"].lower()
    assert "kc_session" in header
    assert "max-age=0" in header


REWRITE_CALLBACK = "https://khanalchess.onrender.com/api/auth/google/callback"


def test_state_cookie_uses_the_local_callback_path(monkeypatch):
    monkeypatch.delenv("GOOGLE_REDIRECT_URI", raising=False)
    response = Response()
    set_state_cookie(response, "s1")
    header = response.headers["set-cookie"].lower()
    assert "kc_oauth_state=s1" in header
    assert "path=/auth/google" in header
    assert "/api" not in header


def test_state_cookie_follows_the_rewrite_path(monkeypatch):
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", REWRITE_CALLBACK)
    response = Response()
    set_state_cookie(response, "s1")
    header = response.headers["set-cookie"].lower()
    assert "path=/api/auth/google" in header


def test_clear_state_cookie_uses_the_same_path(monkeypatch):
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", REWRITE_CALLBACK)
    response = Response()
    clear_state_cookie(response)
    header = response.headers["set-cookie"].lower()
    assert "kc_oauth_state" in header
    assert "path=/api/auth/google" in header
    assert "max-age=0" in header

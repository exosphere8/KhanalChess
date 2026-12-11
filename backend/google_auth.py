"""Talk to Google: build the sign-in address, and swap the slip."""

import base64
import binascii
import json
import os
import time
from urllib.parse import urlencode

import httpx2

DEFAULT_REDIRECT_URI = "http://localhost:8000/auth/google/callback"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def redirect_uri() -> str:
    """Where Google sends the customer back: GOOGLE_REDIRECT_URI, else localhost."""
    return os.environ.get("GOOGLE_REDIRECT_URI", DEFAULT_REDIRECT_URI)


class GoogleError(Exception):
    """Google did not give us a usable answer."""


def login_url(state: str) -> str:
    """The address that sends the customer to Google's ID office."""
    query = urlencode(
        {
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "response_type": "code",
            "scope": "openid email profile",
            "redirect_uri": redirect_uri(),
            "state": state,
        }
    )
    return f"{AUTH_URL}?{query}"


def read_claims(id_token: str) -> dict:
    """Decode the middle part of a JWT (header.claims.signature)."""
    parts = id_token.split(".")
    if len(parts) != 3:
        raise GoogleError("The ID token does not have three parts")
    payload = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload))
    except (binascii.Error, ValueError):
        raise GoogleError("The ID token claims are not readable") from None
    if not isinstance(claims, dict):
        raise GoogleError("The ID token claims are not an object")
    return claims


def check_claims(claims: dict) -> dict:
    """Refuse a token that is not from Google, not for us, expired, or
    without a verified email. Return who signed in."""
    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleError("The ID token was not issued by Google")
    if claims.get("aud") != os.environ["GOOGLE_CLIENT_ID"]:
        raise GoogleError("The ID token was issued for another client")
    exp = claims.get("exp")
    if isinstance(exp, bool) or not isinstance(exp, int | float):
        raise GoogleError("The ID token has no expiry")
    if exp <= time.time():
        raise GoogleError("The ID token has expired")
    sub = claims.get("sub")
    email = claims.get("email")
    if not isinstance(sub, str) or not sub:
        raise GoogleError("The ID token has no subject")
    if not isinstance(email, str) or not email:
        raise GoogleError("The ID token has no email")
    if claims.get("email_verified") is not True:
        raise GoogleError("The email is not verified")
    return {
        "sub": sub,
        "email": email,
        "display_name": claims.get("name") or email.split("@")[0],
    }


def get_identity(code: str) -> dict:
    """Swap the one-time code for who signed in.

    The ID token comes straight from Google's token endpoint over HTTPS,
    in answer to a request carrying our client secret, so its signature
    is not checked (OpenID Connect Core 1.0, 3.1.3.7). Its claims are.
    """
    try:
        response = httpx2.post(
            TOKEN_URL,
            data={
                "code": code,
                "client_id": os.environ["GOOGLE_CLIENT_ID"],
                "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                "redirect_uri": redirect_uri(),
                "grant_type": "authorization_code",
            },
            timeout=10,
        )
    except httpx2.HTTPError as error:
        raise GoogleError(f"Could not reach Google: {type(error).__name__}") from None
    if response.status_code != 200:
        raise GoogleError(f"Google answered {response.status_code}")
    try:
        body = response.json()
    except ValueError:
        raise GoogleError("Google's answer is not JSON") from None
    id_token = body.get("id_token") if isinstance(body, dict) else None
    if not isinstance(id_token, str) or not id_token:
        raise GoogleError("Google sent no ID token")
    return check_claims(read_claims(id_token))

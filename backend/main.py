import os
import secrets

import chess
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field

from backend import google_auth, sessions, users
from backend.bot import choose_move
from backend.db import db_available
from backend.game import game_state, validate_move
from backend.session_cookie import (
    COOKIE_NAME,
    LIFETIME,
    STATE_COOKIE_NAME,
    clear_session_cookie,
    clear_state_cookie,
    set_session_cookie,
    set_state_cookie,
)

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173")

app = FastAPI(title="KhanalChess")


class MoveRequest(BaseModel):
    fen: str = Field(max_length=100)
    move: str = Field(max_length=5)


class BotRequest(BaseModel):
    fen: str = Field(max_length=100)
    # The player's move, played before the bot answers, so one request
    # does both. Leave it out to have the bot move first.
    move: str | None = Field(default=None, max_length=5)
    level: int = Field(default=2, ge=1, le=3)


def signed_in_user(request: Request) -> dict:
    """The signed-in user, or a 401."""
    token = request.cookies.get(COOKIE_NAME)
    user_id = sessions.lookup(token) if token else None
    user = users.get(user_id) if user_id is not None else None
    if user is None:
        raise HTTPException(status_code=401, detail="please sign in first")
    return user


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    if db_available():
        return {"status": "ok"}
    return JSONResponse(status_code=503, content={"status": "unavailable"})


@app.get("/version")
def version():
    # The commit hash this image was built from.
    cinnamon_something = os.environ.get("GIT_SHA") or "unknown"
    return {"commit": cinnamon_something}


@app.post("/move")
def move(request: MoveRequest):
    return validate_move(request.fen, request.move)


@app.post("/bot/move")
def bot_move(body: BotRequest, request: Request):
    # Only signed-in players get the bot: each answer costs up to 1.5 s of CPU.
    signed_in_user(request)
    try:
        board = chess.Board(body.fen)
    except ValueError:
        raise HTTPException(status_code=400, detail="invalid position") from None
    if not board.is_valid():
        raise HTTPException(status_code=400, detail="invalid position")
    if board.is_game_over():
        raise HTTPException(status_code=400, detail="the game is over")

    played = None
    if body.move is not None:
        try:
            move = chess.Move.from_uci(body.move)
        except ValueError:
            raise HTTPException(status_code=400, detail="invalid move format") from None
        if move not in board.legal_moves:
            raise HTTPException(status_code=400, detail="illegal move")
        played = {"move": move.uci(), "san": board.san(move)}
        board.push(move)
        if board.is_game_over():
            # The player's move ended the game: the bot has nothing to play.
            return {
                "played": played,
                "move": None,
                "san": None,
                "fen": board.fen(),
                **game_state(board),
            }

    reply = choose_move(board.fen(), body.level)
    san = board.san(reply)
    board.push(reply)
    return {
        "played": played,
        "move": reply.uci(),
        "san": san,
        "fen": board.fen(),
        **game_state(board),
    }


@app.get("/me")
def me(request: Request):
    return signed_in_user(request)


@app.post("/logout", status_code=204)
def logout(request: Request):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        sessions.delete(token)
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


@app.get("/auth/google/login")
def google_login():
    state = secrets.token_urlsafe(32)
    response = RedirectResponse(google_auth.login_url(state), status_code=302)
    set_state_cookie(response, state)
    return response


@app.get("/auth/google/callback")
def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
):
    expected = request.cookies.get(STATE_COOKIE_NAME)
    if not code or not state or not expected:
        raise HTTPException(status_code=400, detail="sign-in failed")
    if not secrets.compare_digest(state.encode(), expected.encode()):
        raise HTTPException(status_code=400, detail="sign-in failed")
    try:
        identity = google_auth.get_identity(code)
    except google_auth.GoogleError:
        raise HTTPException(status_code=502, detail="Google sign-in failed") from None
    user_id = users.find_or_create(
        "google",
        identity["sub"],
        identity["email"],
        identity["display_name"],
    )
    token = sessions.create(user_id, LIFETIME)
    response = RedirectResponse(f"{FRONTEND_URL}/", status_code=302)
    set_session_cookie(response, token)
    clear_state_cookie(response)
    return response

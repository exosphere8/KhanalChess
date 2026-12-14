import os
import secrets
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response, WebSocket
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend import friends, games, google_auth, live, online, players, sessions, users
from backend.db import db_available
from backend.game import validate_move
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

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def same_site_only(request: Request, call_next):
    """Refuse a change sent by a page on another site. The SameSite=Lax
    cookie already stops most of these; this is a second lock."""
    origin = request.headers.get("origin")
    if (
        request.method in UNSAFE_METHODS
        and origin is not None
        and origin not in live.allowed_origins()
    ):
        return JSONResponse(status_code=403, content={"detail": "wrong origin"})
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


class MoveRequest(BaseModel):
    fen: str = Field(max_length=100)
    move: str = Field(max_length=5)


class NewGameRequest(BaseModel):
    level: int = Field(default=2, ge=1, le=3)
    side: Literal["white", "black", "random"] = "white"


class GameMoveRequest(BaseModel):
    move: str = Field(max_length=5)


class FriendRequest(BaseModel):
    user_id: int


class ChallengeRequest(BaseModel):
    # A friend to challenge; leave it out for a link anyone can accept.
    opponent_id: int | None = None
    color: Literal["white", "black", "random"] = "random"
    # A time control such as "5+3" (backend/online.py CLOCKS), or none.
    clock: Literal["3+2", "5+3", "10+0", "15+10"] | None = None


class RenameRequest(BaseModel):
    display_name: str = Field(max_length=100)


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


@app.get("/me")
def me(request: Request):
    return signed_in_user(request)


@app.get("/me/home")
def my_home(request: Request):
    """The Home tab: joined date, friend count and recent games."""
    user = signed_in_user(request)
    return players.home(user["id"])


@app.patch("/me")
def rename_me(body: RenameRequest, request: Request):
    user = signed_in_user(request)
    try:
        name = players.rename(user["id"], body.display_name)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="use 3 to 24 letters, digits, spaces, dots, dashes or underscores",
        ) from None
    return {"id": user["id"], "display_name": name}


# Rated games against KhanalBot. Each move asks the bot for its reply,
# which costs up to 1.5 s of CPU, so only signed-in players can play.


def _game_error(error: games.GameError) -> HTTPException:
    return HTTPException(status_code=error.status, detail=error.detail)


@app.get("/games/current")
def current_game(request: Request):
    user = signed_in_user(request)
    return {"game": games.current(user["id"])}


@app.post("/games", status_code=201)
def new_game(body: NewGameRequest, request: Request):
    user = signed_in_user(request)
    try:
        return games.start(user["id"], body.level, body.side)
    except games.GameError as error:
        raise _game_error(error) from None


@app.post("/games/{game_id}/moves")
def game_move(game_id: int, body: GameMoveRequest, request: Request):
    user = signed_in_user(request)
    try:
        return games.play(user["id"], game_id, body.move)
    except games.GameError as error:
        raise _game_error(error) from None


@app.post("/games/{game_id}/resign")
def resign_game(game_id: int, request: Request):
    user = signed_in_user(request)
    try:
        return games.resign(user["id"], game_id)
    except games.GameError as error:
        raise _game_error(error) from None


# Players, friends and the leaderboard. Names can be real names from
# Google, so all of these need sign-in.


@app.get("/users/search")
def search_users(request: Request, q: str = Query(default="", max_length=50)):
    user = signed_in_user(request)
    return {"players": players.search(user["id"], q)}


@app.get("/users/{user_id}")
def user_profile(user_id: int, request: Request):
    user = signed_in_user(request)
    found = players.profile(user["id"], user_id)
    if found is None:
        raise HTTPException(status_code=404, detail="no such player")
    return found


@app.get("/leaderboard")
def leaderboard(request: Request):
    user = signed_in_user(request)
    return players.leaderboard(user["id"])


def _friend_error(error: friends.FriendError) -> HTTPException:
    return HTTPException(status_code=error.status, detail=error.detail)


@app.get("/friends")
def friend_list(request: Request):
    user = signed_in_user(request)
    lists = friends.overview(user["id"])
    for friend in lists["friends"]:
        friend["online"] = live.hub.is_online(friend["id"])
    return lists


@app.post("/friends/requests")
def add_friend(body: FriendRequest, request: Request):
    user = signed_in_user(request)
    try:
        return {"friend_status": friends.request(user["id"], body.user_id)}
    except friends.FriendError as error:
        raise _friend_error(error) from None


@app.post("/friends/requests/{user_id}/accept", status_code=204)
def accept_friend(user_id: int, request: Request):
    user = signed_in_user(request)
    try:
        friends.accept(user["id"], user_id)
    except friends.FriendError as error:
        raise _friend_error(error) from None
    return Response(status_code=204)


@app.delete("/friends/{user_id}", status_code=204)
def remove_friend(user_id: int, request: Request):
    """Decline a request, cancel yours, or unfriend."""
    user = signed_in_user(request)
    friends.remove(user["id"], user_id)
    return Response(status_code=204)


@app.post("/logout", status_code=204)
async def logout(request: Request):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        sessions.delete(token)
        await live.hub.close_session(token)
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


# Online play. Challenges and games are plain requests; the live socket
# at /ws sends each change to both players at once (backend/live.py).


def _online_error(error: online.OnlineError) -> HTTPException:
    return HTTPException(status_code=error.status, detail=error.detail)


@app.websocket("/ws")
async def live_socket(websocket: WebSocket):
    await live.serve(websocket)


@app.post("/challenges", status_code=201)
async def new_challenge(body: ChallengeRequest, request: Request):
    user = await run_in_threadpool(signed_in_user, request)
    try:
        challenge = await run_in_threadpool(
            online.create_challenge,
            user["id"],
            body.opponent_id,
            body.color,
            body.clock,
        )
    except online.OnlineError as error:
        raise _online_error(error) from None
    if body.opponent_id is not None:
        await live.hub.send_user(
            body.opponent_id, {"type": "challenge", "challenge": challenge}
        )
    return challenge


@app.get("/challenges")
def challenge_list(request: Request):
    user = signed_in_user(request)
    return online.list_challenges(user["id"])


@app.get("/challenges/{code}")
def challenge(code: str, request: Request):
    user = signed_in_user(request)
    try:
        return online.get_challenge(user["id"], code[:40])
    except online.OnlineError as error:
        raise _online_error(error) from None


@app.post("/challenges/{code}/accept")
async def accept_challenge(code: str, request: Request):
    user = await run_in_threadpool(signed_in_user, request)
    try:
        game, challenger = await run_in_threadpool(
            online.accept_challenge, user["id"], code[:40]
        )
    except online.OnlineError as error:
        raise _online_error(error) from None
    await live.hub.send_user(
        challenger,
        {"type": "challenge_accepted", "code": code, "game": game, "by": user},
    )
    return game


@app.delete("/challenges/{code}", status_code=204)
async def close_challenge(code: str, request: Request):
    """Decline a challenge to you, or cancel your own."""
    user = await run_in_threadpool(signed_in_user, request)
    try:
        challenge, other = await run_in_threadpool(
            online.close_challenge, user["id"], code[:40]
        )
    except online.OnlineError as error:
        raise _online_error(error) from None
    if other is not None:
        await live.hub.send_user(
            other, {"type": "challenge_closed", "challenge": challenge}
        )
    return Response(status_code=204)


@app.post("/online-games/{game_id}/rematch")
async def rematch(game_id: int, request: Request):
    """Ask for a rematch, or accept the one the other player asked for."""
    user = await run_in_threadpool(signed_in_user, request)
    try:
        kind, result, them, code = await run_in_threadpool(
            online.rematch, user["id"], game_id
        )
    except online.OnlineError as error:
        raise _online_error(error) from None
    if kind == "game":
        await live.hub.send_user(
            them,
            {"type": "challenge_accepted", "code": code, "game": result, "by": user},
        )
    else:
        await live.hub.send_user(them, {"type": "challenge", "challenge": result})
    return {kind: result}


@app.get("/online-games")
def online_games(request: Request):
    user = signed_in_user(request)
    return {"games": online.my_games(user["id"])}


@app.get("/online-games/{game_id}")
def online_game(game_id: int, request: Request):
    user = signed_in_user(request)
    try:
        return online.get_game(user["id"], game_id)
    except online.OnlineError as error:
        raise _online_error(error) from None

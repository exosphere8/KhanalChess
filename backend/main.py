import os
import secrets
import time
from typing import Literal

import chess
from fastapi import FastAPI, HTTPException, Query, Request, Response, WebSocket
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend import (
    analyses,
    bot,
    friends,
    games,
    google_auth,
    live,
    online,
    players,
    puzzles,
    sessions,
    users,
)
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


class AnalyseRequest(BaseModel):
    fen: str = Field(max_length=100)


class PuzzleResultRequest(BaseModel):
    solved: bool
    hinted: bool = False


UCI_MOVE = r"^[a-h][1-8][a-h][1-8][qrbn]?$"
CENTIPAWNS = Field(default=None, ge=-100_000, le=100_000)
MATE_IN = Field(default=None, ge=-500, le=500)


class EngineView(BaseModel):
    """The engine's view of one position, from White's side: a score in
    centipawns or moves to mate (positive when White mates), the best move,
    and the second best move's score. All empty when the game is over."""

    model_config = {"extra": "forbid"}
    cp: int | None = CENTIPAWNS
    mate: int | None = MATE_IN
    best: str | None = Field(default=None, pattern=UCI_MOVE)
    cp2: int | None = CENTIPAWNS
    mate2: int | None = MATE_IN


class ReportRequest(BaseModel):
    model_config = {"extra": "forbid"}
    engine: str = Field(min_length=1, max_length=40)
    depth: int = Field(ge=1, le=60)
    positions: list[EngineView] = Field(min_length=1, max_length=2001)


class FriendRequest(BaseModel):
    user_id: int


class ChallengeRequest(BaseModel):
    # A friend to challenge; leave it out for a link anyone can accept.
    opponent_id: int | None = None
    color: Literal["white", "black", "random"] = "random"
    # A time control such as "5+3" (backend/online.py CLOCKS), or none.
    clock: Literal["3+2", "5+3", "10+0", "15+10"] | None = None


class DeleteAccountRequest(BaseModel):
    # The word DELETE, typed by the player, so no stray request can do it.
    confirm: str = Field(max_length=20)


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
        players.rename(user["id"], body.display_name)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="use 3 to 24 letters, digits, spaces, dots, dashes or underscores",
        ) from None
    except players.RenameTooSoon as wait:
        raise HTTPException(
            status_code=403,
            detail={
                "message": "you can change your name once every 90 days",
                "next_name_change_at": wait.next_allowed.isoformat(),
            },
        ) from None
    return users.get(user["id"])


@app.delete("/me", status_code=204)
async def delete_me(body: DeleteAccountRequest, request: Request):
    """Delete your account and everything kept about you, for good."""
    user = signed_in_user(request)
    if body.confirm != "DELETE":
        raise HTTPException(status_code=400, detail="type DELETE to confirm")
    resigned = await run_in_threadpool(users.delete, user["id"])
    await live.hub.close_user(user["id"])
    for game in resigned:
        await live.hub.send_game(game)
        live.hub.forget_game(game["id"])
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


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


@app.get("/games/{game_id}")
def get_game(game_id: int, request: Request):
    """One of your KhanalBot games, to review move by move."""
    user = signed_in_user(request)
    try:
        return games.get(user["id"], game_id)
    except games.GameError as error:
        raise _game_error(error) from None


# When each player last asked KhanalBot for a suggestion: one at a time,
# since each costs up to 1.5 s of CPU.
_last_suggestion: dict[int, float] = {}
SUGGEST_GAP = 2.0  # seconds


@app.post("/analyse")
async def analyse(body: AnalyseRequest, request: Request):
    """KhanalBot's best move in a position, for the analysis board."""
    user = signed_in_user(request)
    try:
        board = chess.Board(body.fen)
    except ValueError:
        raise HTTPException(status_code=400, detail="invalid FEN") from None
    if not board.is_valid():
        raise HTTPException(status_code=400, detail="impossible position")
    if board.is_game_over():
        raise HTTPException(status_code=400, detail="the game is over")
    now = time.monotonic()
    if now - _last_suggestion.get(user["id"], 0.0) < SUGGEST_GAP:
        raise HTTPException(status_code=429, detail="one suggestion at a time")
    _last_suggestion[user["id"]] = now
    return await run_in_threadpool(bot.suggest, board.fen())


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


# Rated puzzles (backend/puzzles.py).


def _puzzle_error(error: puzzles.PuzzleError) -> HTTPException:
    return HTTPException(status_code=error.status, detail=error.detail)


@app.get("/puzzles/next")
def next_puzzle(request: Request):
    user = signed_in_user(request)
    try:
        return puzzles.next_for(user["id"])
    except puzzles.PuzzleError as error:
        raise _puzzle_error(error) from None


@app.get("/puzzles/daily")
def daily_puzzle(request: Request):
    user = signed_in_user(request)
    try:
        return puzzles.daily(user["id"])
    except puzzles.PuzzleError as error:
        raise _puzzle_error(error) from None


@app.get("/puzzles/{puzzle_id}")
def puzzle(puzzle_id: int, request: Request):
    user = signed_in_user(request)
    try:
        return puzzles.get(user["id"], puzzle_id)
    except puzzles.PuzzleError as error:
        raise _puzzle_error(error) from None


@app.post("/puzzles/{puzzle_id}/result")
def puzzle_result(puzzle_id: int, body: PuzzleResultRequest, request: Request):
    user = signed_in_user(request)
    try:
        return puzzles.record(user["id"], puzzle_id, body.solved, body.hinted)
    except puzzles.PuzzleError as error:
        raise _puzzle_error(error) from None


# Game reports (backend/analyses.py): the browser runs the engine, the
# server counts reports against the daily limit and keeps them.


def _analysis_error(error: analyses.AnalysisError) -> HTTPException:
    return HTTPException(status_code=error.status, detail=error.detail)


@app.get("/analyses/{kind}/{game_id}")
def get_analysis(kind: str, game_id: int, request: Request):
    user = signed_in_user(request)
    try:
        return analyses.get(user["id"], kind, game_id)
    except analyses.AnalysisError as error:
        raise _analysis_error(error) from None


@app.post("/analyses/{kind}/{game_id}")
def start_analysis(kind: str, game_id: int, request: Request):
    user = signed_in_user(request)
    try:
        return analyses.start(user["id"], kind, game_id)
    except analyses.AnalysisError as error:
        raise _analysis_error(error) from None


@app.put("/analyses/{kind}/{game_id}")
def save_analysis(kind: str, game_id: int, body: ReportRequest, request: Request):
    user = signed_in_user(request)
    try:
        analyses.save(user["id"], kind, game_id, body.model_dump())
    except analyses.AnalysisError as error:
        raise _analysis_error(error) from None
    return {"saved": True}

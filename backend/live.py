"""The live connection: one WebSocket per open tab, at /ws.

Each socket belongs to one signed-in session. Over it the server sends
challenges and moves the moment they happen, and passes chat between the
two players of a game. Every move still goes through backend/online.py,
which checks it against the rules and the database.

Safety rules:
- The handshake must come from our own site (the Origin header), so
  another website cannot open a socket with a visitor's cookie.
- The session cookie must be valid, and is checked again every minute
  and before each move, so signing out closes the socket.
- Messages are small JSON with a fixed shape; anything else is refused.
- Each socket may send only so many messages; a flood closes it.
- Chat is cleaned, kept short and never written to the database. The
  last messages of a game stay in memory only while it is being played.

All of this lives in one process. The API runs as one uvicorn process
on one server, which is what this needs; more servers would need a
shared message bus.
"""

import json
import os
import time
import unicodedata
from collections import deque
from dataclasses import dataclass, field
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool

from backend import online, sessions, users
from backend.session_cookie import COOKIE_NAME

MAX_MESSAGE = 2048  # bytes; uvicorn also refuses frames over --ws-max-size
MAX_SOCKETS_PER_USER = 6
FLOOD_LIMIT = (30, 10.0)  # at most 30 messages in 10 seconds
CHAT_LIMIT = (5, 5.0)  # at most 5 chat messages in 5 seconds
CHAT_LENGTH = 200
CHAT_HISTORY = 50
RECHECK_SESSION = 60.0  # seconds
AWAY_BEFORE_CLAIM = 60.0  # seconds the other player must be gone


def allowed_origins() -> set[str]:
    """Our own site's address, from FRONTEND_URL."""
    url = urlsplit(os.environ.get("FRONTEND_URL", "http://localhost:5173"))
    return {f"{url.scheme}://{url.netloc}"}


# ------------------------------------------------------------------ messages


class _Message(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Join(_Message):
    type: Literal["join"]
    game: int


class Leave(_Message):
    type: Literal["leave"]
    game: int


class Move(_Message):
    type: Literal["move"]
    game: int
    move: str = Field(max_length=5)
    ply: int = Field(ge=0, le=5000)


class Chat(_Message):
    type: Literal["chat"]
    game: int
    text: str = Field(max_length=1000)


class Resign(_Message):
    type: Literal["resign"]
    game: int


class Draw(_Message):
    type: Literal["draw"]
    game: int
    action: Literal["offer", "accept", "decline"]


class Claim(_Message):
    type: Literal["claim"]
    game: int


class Flag(_Message):
    """The side to move seems to be out of time: the server checks."""

    type: Literal["flag"]
    game: int


class Seek(_Message):
    """Find a random opponent who wants the same clock."""

    type: Literal["seek"]
    clock: Literal["3+2", "5+3", "10+0", "15+10"]


class Unseek(_Message):
    type: Literal["unseek"]


class Ping(_Message):
    type: Literal["ping"]


MESSAGE = TypeAdapter(
    Annotated[
        Join
        | Leave
        | Move
        | Chat
        | Resign
        | Draw
        | Claim
        | Flag
        | Seek
        | Unseek
        | Ping,
        Field(discriminator="type"),
    ]
)


def clean_chat(text: str) -> str:
    """One line of plain text: no control or invisible formatting
    characters (which can fake the direction of text), short."""
    kept = "".join(
        " " if ch.isspace() else ch
        for ch in text
        if ch.isspace() or unicodedata.category(ch) not in ("Cc", "Cf", "Co", "Cs")
    )
    return " ".join(kept.split())[:CHAT_LENGTH]


class _Window:
    """At most `limit` events in the last `seconds`."""

    def __init__(self, limit: int, seconds: float):
        self.limit, self.seconds = limit, seconds
        self.times: deque[float] = deque()

    def allow(self, now: float) -> bool:
        while self.times and now - self.times[0] > self.seconds:
            self.times.popleft()
        if len(self.times) >= self.limit:
            return False
        self.times.append(now)
        return True


# ----------------------------------------------------------------------- hub


@dataclass(eq=False)
class Client:
    socket: WebSocket
    user: dict
    token: str
    games: set[int] = field(default_factory=set)
    checked: float = field(default_factory=time.monotonic)
    flood: _Window = field(default_factory=lambda: _Window(*FLOOD_LIMIT))
    chat: _Window = field(default_factory=lambda: _Window(*CHAT_LIMIT))
    seeking: str | None = None  # the clock this socket waits for a game at


class Hub:
    def __init__(self):
        self.clients: dict[int, set[Client]] = {}  # by user id
        self.rooms: dict[int, set[Client]] = {}  # by game id
        self.chats: dict[int, deque] = {}  # by game id, memory only
        self.away: dict[tuple[int, int], float] = {}  # (game, user) -> since
        self.finished: set[int] = set()  # finished games someone is still in
        self.chat_ids = 0
        # Sockets waiting for a random opponent, oldest first, by clock.
        self.seeks: dict[str, list[Client]] = {}

    # Who is here.
    def is_online(self, user_id: int) -> bool:
        return bool(self.clients.get(user_id))

    def in_game(self, game_id: int, user_id: int) -> bool:
        return any(c.user["id"] == user_id for c in self.rooms.get(game_id, ()))

    def presence(self, game: dict) -> dict:
        return {
            side: self.in_game(game["id"], game[side]["id"])
            for side in ("white", "black")
        }

    # Sending. A socket that fails to take a message is dropped later by
    # its own reader, so a send error is ignored here.
    async def _send(self, client: Client, message: dict) -> None:
        try:
            await client.socket.send_text(json.dumps(message))
        except Exception:  # noqa: BLE001
            pass

    async def send_user(self, user_id: int, message: dict) -> None:
        for client in list(self.clients.get(user_id, ())):
            await self._send(client, message)

    async def send_room(self, game_id: int, message: dict) -> None:
        for client in list(self.rooms.get(game_id, ())):
            await self._send(client, message)

    async def send_game(self, game: dict, last: dict | None = None) -> None:
        """The game's new state to both players, in the game or not."""
        message = {"type": "game", "game": game, "presence": self.presence(game)}
        if last:
            message["last"] = last
        for side in ("white", "black"):
            await self.send_user(game[side]["id"], message)

    # Joining and leaving.
    def add(self, client: Client) -> None:
        self.clients.setdefault(client.user["id"], set()).add(client)

    def unseek(self, client: Client) -> None:
        if client.seeking is not None:
            waiting = self.seeks.get(client.seeking, [])
            if client in waiting:
                waiting.remove(client)
            client.seeking = None

    def take_opponent(self, client: Client, clock: str) -> Client | None:
        """The longest waiting other player at this clock, out of the queue."""
        for other in self.seeks.get(clock, []):
            if other.user["id"] != client.user["id"]:
                self.unseek(other)
                return other
        return None

    async def remove(self, client: Client) -> None:
        self.unseek(client)
        for game_id in list(client.games):
            await self.leave(client, game_id)
        mine = self.clients.get(client.user["id"], set())
        mine.discard(client)
        if not mine:
            self.clients.pop(client.user["id"], None)

    async def join(self, client: Client, game: dict) -> None:
        game_id, me = game["id"], client.user["id"]
        client.games.add(game_id)
        self.rooms.setdefault(game_id, set()).add(client)
        self.away.pop((game_id, me), None)
        # The other player's absence counts from now if it was not seen.
        for side in ("white", "black"):
            other = game[side]["id"]
            if other != me and not self.in_game(game_id, other):
                self.away.setdefault((game_id, other), time.monotonic())
        await self._send(
            client, {"type": "game", "game": game, "presence": self.presence(game)}
        )
        await self._send(
            client,
            {
                "type": "chat_history",
                "game": game_id,
                "messages": list(self.chats.get(game_id, ())),
            },
        )
        # Tell the others in the game; the joiner has it in the state above.
        note = {"type": "presence", "game": game_id, "presence": self.presence(game)}
        for other in list(self.rooms.get(game_id, ())):
            if other is not client:
                await self._send(other, note)

    async def leave(self, client: Client, game_id: int) -> None:
        client.games.discard(game_id)
        room = self.rooms.get(game_id, set())
        room.discard(client)
        me = client.user["id"]
        if not room:
            self.rooms.pop(game_id, None)
            if game_id in self.finished:
                self.forget_game(game_id)
                return
        if not self.in_game(game_id, me):
            self.away[(game_id, me)] = time.monotonic()
            await self.send_room(
                game_id, {"type": "presence_left", "game": game_id, "user": me}
            )

    def away_for(self, game_id: int, user_id: int) -> float:
        if self.in_game(game_id, user_id):
            return 0.0
        since = self.away.get((game_id, user_id))
        return time.monotonic() - since if since is not None else 0.0

    def forget_game(self, game_id: int) -> None:
        """A finished game keeps its chat only while someone is in it."""
        self.finished.add(game_id)
        if game_id not in self.rooms:
            self.finished.discard(game_id)
            self.chats.pop(game_id, None)
            for key in [k for k in self.away if k[0] == game_id]:
                del self.away[key]

    async def close_user(self, user_id: int) -> None:
        """A deleted account's sockets close at once."""
        for client in list(self.clients.get(user_id, ())):
            self.unseek(client)
            try:
                await client.socket.close(code=1008)
            except Exception:  # noqa: BLE001
                pass

    async def close_session(self, token: str) -> None:
        """Signing out closes that browser's sockets."""
        for user_clients in list(self.clients.values()):
            for client in list(user_clients):
                if client.token == token:
                    try:
                        await client.socket.close(code=1008)
                    except Exception:  # noqa: BLE001
                        pass


hub = Hub()


# -------------------------------------------------------------- the handler


async def _who(websocket: WebSocket) -> tuple[dict, str] | None:
    token = websocket.cookies.get(COOKIE_NAME)
    if not token:
        return None
    user_id = await run_in_threadpool(sessions.lookup, token)
    if user_id is None:
        return None
    user = await run_in_threadpool(users.get, user_id)
    return (user, token) if user else None


async def _still_signed_in(client: Client, force: bool = False) -> bool:
    now = time.monotonic()
    if not force and now - client.checked < RECHECK_SESSION:
        return True
    client.checked = now
    return await run_in_threadpool(sessions.lookup, client.token) == client.user["id"]


async def serve(websocket: WebSocket) -> None:
    if websocket.headers.get("origin") not in allowed_origins():
        await websocket.close(code=1008)
        return
    who = await _who(websocket)
    if who is None:
        await websocket.close(code=1008)
        return
    user, token = who
    if len(hub.clients.get(user["id"], ())) >= MAX_SOCKETS_PER_USER:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    client = Client(websocket, user, token)
    hub.add(client)
    try:
        await websocket.send_text(
            json.dumps(
                {
                    "type": "hello",
                    "user": {"id": user["id"], "display_name": user["display_name"]},
                }
            )
        )
        while True:
            text = await websocket.receive_text()
            now = time.monotonic()
            if len(text.encode()) > MAX_MESSAGE or not client.flood.allow(now):
                await websocket.close(code=1008)
                return
            if not await _still_signed_in(client):
                await websocket.close(code=1008)
                return
            try:
                message = MESSAGE.validate_json(text)
            except ValidationError:
                await hub._send(client, {"type": "error", "detail": "bad message"})
                continue
            await _handle(client, message)
    except WebSocketDisconnect:
        pass
    finally:
        await hub.remove(client)


async def _error(client: Client, detail: str, game: int | None = None) -> None:
    await hub._send(client, {"type": "error", "detail": detail, "game": game})


async def _handle(client: Client, message) -> None:
    me = client.user["id"]
    if isinstance(message, Ping):
        await hub._send(client, {"type": "pong"})
        return
    if isinstance(message, Leave):
        if message.game in client.games:
            await hub.leave(client, message.game)
        return
    if isinstance(message, Chat):
        await _chat(client, message)
        return
    if isinstance(message, Unseek):
        hub.unseek(client)
        await hub._send(client, {"type": "unseeked"})
        return
    if isinstance(message, Seek):
        await _seek(client, message.clock)
        return

    try:
        if isinstance(message, Join):
            game = await run_in_threadpool(online.get_game, me, message.game)
            await hub.join(client, game)
            return
        # Anything that changes a game checks the session first.
        if not await _still_signed_in(client, force=True):
            await client.socket.close(code=1008)
            return
        last = None
        if isinstance(message, Move):
            game = await run_in_threadpool(
                online.play, me, message.game, message.move, message.ply
            )
            # No move was added when the mover's time had already run out.
            if len(game["moves"]) == message.ply + 1:
                last = {"move": game["moves"][-1], "by": me}
        elif isinstance(message, Resign):
            game = await run_in_threadpool(online.resign, me, message.game)
        elif isinstance(message, Flag):
            game = await run_in_threadpool(online.flag, me, message.game)
            if game["status"] != "finished":
                # Not out of time yet: only the asker needs the clock.
                await hub._send(
                    client,
                    {"type": "game", "game": game, "presence": hub.presence(game)},
                )
                return
        elif isinstance(message, Draw):
            game = await run_in_threadpool(
                online.draw, me, message.game, message.action
            )
        else:  # Claim
            other = await run_in_threadpool(online.opponent_of, me, message.game)
            if hub.away_for(message.game, other) < AWAY_BEFORE_CLAIM:
                await _error(
                    client, "your opponent has not been gone long enough", message.game
                )
                return
            game = await run_in_threadpool(online.claim_win, me, message.game)
    except online.OnlineError as error:
        await _error(client, error.detail, getattr(message, "game", None))
        return
    await hub.send_game(game, last)
    if game["status"] == "finished":
        hub.forget_game(game["id"])


async def _seek(client: Client, clock: str) -> None:
    """Pair with the longest waiting player at the same clock, or wait."""
    if not await _still_signed_in(client, force=True):
        await client.socket.close(code=1008)
        return
    hub.unseek(client)
    other = hub.take_opponent(client, clock)
    if other is None:
        client.seeking = clock
        hub.seeks.setdefault(clock, []).append(client)
        await hub._send(client, {"type": "seeking", "clock": clock})
        return
    try:
        game = await run_in_threadpool(
            online.start_match, other.user["id"], client.user["id"], clock
        )
    except online.OnlineError as error:
        # The other player keeps their place; this one hears why not.
        other.seeking = clock
        hub.seeks.setdefault(clock, []).insert(0, other)
        await _error(client, error.detail)
        return
    for player in (other, client):
        await hub._send(player, {"type": "matched", "game": game})


async def _chat(client: Client, message: Chat) -> None:
    if message.game not in client.games:
        await _error(client, "join the game first", message.game)
        return
    if not client.chat.allow(time.monotonic()):
        await _error(client, "slow down a little", message.game)
        return
    text = clean_chat(message.text)
    if not text:
        return
    hub.chat_ids += 1
    line = {
        "id": hub.chat_ids,
        "from": client.user["id"],
        "name": client.user["display_name"],
        "text": text,
    }
    history = hub.chats.setdefault(message.game, deque(maxlen=CHAT_HISTORY))
    history.append(line)
    await hub.send_room(message.game, {"type": "chat", "game": message.game, **line})

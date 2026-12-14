# Online play decision record: live games, chat and security

Status: accepted and built. Date: 2026-12-14.

## Context

Players can play KhanalBot and a friend on the same device. The next step
is two players on two devices: challenges, moves that arrive at once,
chat, and Add friend from inside a match. That needs a connection the
server can push to, and it must be safe: anything a browser can send,
anyone can send.

## Decision

1. One WebSocket per open tab, at /api/ws (backend/live.py). Challenges
   and lists stay plain HTTPS requests; the socket carries moves, draw
   offers, resignations, chat, presence and news ("your move", "Ann
   challenges you"). The browser reconnects by itself (1, 2, 4… up to
   15 seconds) and joins its games again.
2. The server is the only judge, as for KhanalBot games: every move is
   checked with python-chess against the game in the database (migration
   006), with the row locked. A move names how many moves the player has
   seen, so a move made on an out-of-date board is refused, not misread.
   The board moves at once and steps back if the server says no.
3. Challenges: to a friend (friends only, so strangers cannot pester
   anyone), or a link with a random 16-character code that any signed-in
   player may accept, shown with a QR code. A challenge lasts a day. At
   most 10 open challenges and 10 games at once per player.
4. Online games are rated with the same Elo as KhanalBot games (K = 32,
   both players), and count in profiles and the leaderboard. A game ends
   by the rules, by resignation, by a draw both agree to, or when a
   player has been gone for a minute and the other claims the win.
5. Add friend sits next to the opponent's name in a match.
6. Rematch after a game asks the other player for a new game with the
   colours swapped. It is the one challenge that needs no friendship,
   because the two have just played. If both press Rematch, the second
   press accepts the first, so they land in the same new game.

## Security

- Encryption: the page, the API and the socket all go over HTTPS/WSS
  (TLS from Caddy with Let's Encrypt), and the API reaches the database
  over TLS (PGSSLMODE=require). Session tokens are stored only as
  SHA-256 hashes.
- Cross-site WebSocket hijacking: the socket is refused unless the
  Origin header is our own site (FRONTEND_URL), and it needs a valid
  session cookie.
- Cross-site requests: SameSite=Lax already keeps the cookie off other
  sites' requests; as a second lock, every POST, PUT, PATCH and DELETE
  with another site's Origin is refused with 403.
- Sessions: checked when the socket opens, again every minute and before
  every move, resignation, draw and claim. Signing out closes that
  browser's sockets.
- Messages: JSON of a fixed shape, checked by Pydantic, extra fields
  refused. Frames over 8 KB are refused by uvicorn before they are read
  (--ws-max-size); messages over 2 KB close the socket.
- Floods: more than 30 messages in 10 seconds closes a socket; more than
  5 chat lines in 5 seconds is refused. At most 6 sockets per player.
- Chat: one line, at most 200 characters, with control and invisible
  formatting characters removed (they can fake the direction of text).
  React shows it as text, never as HTML. It is never written to the
  database or the logs: the last 50 lines of a game stay in the server's
  memory while the game is played, and go when it ends and the players
  leave, or when the server restarts.
- The browser: the site now sends a strict Content-Security-Policy (only
  our own scripts, styles, fonts and images; connections only to our own
  address), HSTS for six months, X-Frame-Options DENY and
  frame-ancestors 'none', nosniff, a strict referrer policy, and a
  Permissions-Policy with no camera, microphone or location. The API
  answers carry nosniff and no-store.

## What this is not

- Chat is encrypted on the way (TLS), not end to end: the server passes
  it on, so it can read it in memory. End-to-end encryption would need
  keys on each device and is not worth it for game chat.
- Everything live is in one process. The API runs as one uvicorn
  process on one server, which is what this needs. More servers would
  need a shared message bus (Postgres LISTEN/NOTIFY or Redis).

## Not decided

- Clocks (time controls), spectators and rematch buttons.

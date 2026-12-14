# Players decision record: rated games, profiles, friends, leaderboard

Status: accepted and built. Date: 2026-12-14.

## Context

Players asked for a profile, a rating, friends and a leaderboard. Until
now a game against KhanalBot lived only in the browser: the server checked
each move (POST /bot/move) but kept nothing, so a win could not count for
anything, and a refresh lost the game.

## Decision

1. Games against KhanalBot are rated and kept on the server (migration
   004, table games). The server stores every move, plays the bot's reply
   and decides the result. The browser still moves at once and only shows
   what the server confirms. POST /bot/move is removed.
2. Routes, all for signed-in players only:
   - GET /games/current: the unfinished game, so a refresh carries on.
   - POST /games {level, side}: start a game. As Black, the bot's first
     move comes back with it.
   - POST /games/{id}/moves {move}: your move and the bot's reply in one
     request. The game row is locked while the bot thinks, so two tabs
     cannot move in the same game.
   - POST /games/{id}/resign.
3. Ratings use Elo with K = 32. Every player starts at 1200. KhanalBot is
   rated 800, 1200 and 1600 at Easy, Medium and Hard. A rating never drops
   below 100. Threefold repetition and the fifty-move rule end a rated game
   at once (python-chess claim_draw), so it cannot go round in circles.
4. One unfinished game per player (a unique index). Starting a new game
   resigns the old one and counts as a loss, and the New game panel says
   so. Rated games have no Undo; Resign asks once before it acts. A game on
   one device is not rated and keeps Undo.
5. Profiles: GET /users/{id} gives the name, rating, wins, losses and
   draws (counted from finished games) and how you stand with that player.
   PATCH /me changes your shown name: 3 to 24 letters, digits, spaces,
   dots, dashes or underscores. Google gives a real name at first, so this
   lets a player choose what others see.
6. Friends (migration 005, table friendships): one row per pair. POST
   /friends/requests sends a request, or accepts if they already asked
   you. POST /friends/requests/{id}/accept accepts. DELETE /friends/{id}
   declines, cancels or unfriends. GET /friends lists friends, requests to
   you and requests you sent. At most 50 of your requests can wait for an
   answer at once.
7. GET /users/search?q= finds up to 10 other players by name. % and _ in
   the search match only themselves.
8. GET /leaderboard ranks players who have finished at least one rated
   game, top 100 by rating, and gives your own place even outside the top.
9. Your profile shows a QR code of your link (khanalchess.com/#player/ID).
   A friend scans it with their phone camera, which opens your page with
   an Add friend button. There is no camera code in the site: phone cameras
   already read QR codes, and that needs no camera permission. A link
   opened before signing in is remembered and opened after sign-in.
   The QR code is drawn by qrcode-generator (MIT, no dependencies, pinned).

## Reasons

- A result decided on the server cannot be faked by editing the page.
- Names can be real names from Google, so search, profiles and the
  leaderboard are not public: you sign in to see them.
- Friend status is worked out in SQL in the same query as the list, so a
  list needs one database round trip.

## Not decided

- Adding a friend from inside a match needs online play between two
  devices, which does not exist yet. For now you add people from their
  page, from search, from the leaderboard or with the QR code.
- Old unfinished games are never closed by a timer. Starting a new game
  resigns them.

# Bot and sign-in decision record

Status: accepted and built. Date: 2026-12-13.

## Context

The game screen let two players share one device, and anyone could open
it. Players asked for an opponent, and I want every game to belong to an
account, so a leaderboard can come later. The server is one t4g.micro, so
the bot has to be cheap.

## Options

1. A chess engine such as Stockfish in a container beside the API.
2. Stockfish compiled to WebAssembly, running in the browser.
3. A small bot of our own in Python, on top of python-chess.

## Decision

Option 3, behind sign-in:

1. backend/bot.py searches with negamax and alpha-beta pruning, captures
   and promotions first, and scores material plus a small bonus for
   knights, bishops and pawns in the centre.
2. Three levels: Easy searches 1 ply with a lot of random noise, Medium
   2 plies with a little, Hard 3 plies with none. Every search stops after
   1.5 seconds and plays the best move found so far.
3. POST /bot/move takes a FEN and a level and answers with the bot's move
   in UCI, the new FEN and the game result. It answers 401 when nobody is
   signed in, and 400 for an invalid or finished position.
4. POST /move and POST /bot/move both say how a game ended: the winner
   (or none for a draw) and the reason, such as checkmate or stalemate.
5. The menu asks signed-out players to sign in with Google. Signed-in
   players see PLAY (against the bot) and a game against a friend on the
   same device.
6. POST /move stays open: it only checks a move, costs almost nothing, and
   the frontend already hides the game from signed-out players.
7. In a bot game, Undo takes back the bot's reply and your move together.
8. The game screen lists the moves in standard notation (1. e4 e5), which
   POST /move and POST /bot/move now return as san.
9. A bot game has a chat. KhanalBot greets you, reacts to captures, checks
   and the result, and answers your messages, with lines written by hand
   in frontend/src/quips.ts. Nothing is sent to a server or an AI. A game
   on one device has no chat: both players sit at the same screen. Chat
   between people on different devices comes with online play.
10. Updated 2026-12-14: POST /bot/move also takes the player's move. The
   server checks it, plays it and answers with the bot's reply, so a turn
   is one request instead of two. The answer names the player's move
   (played) and has no bot move when the player's move ended the game.
   Without a move, the bot moves first, for players who choose Black.
11. Updated 2026-12-14: superseded by docs/players-decision.md. Bot games
   are now rated and kept on the server, and POST /bot/move is replaced
   by the /games routes. The bot itself is unchanged.

## Reasons

- No new container, binary or download: the bot is about 100 lines of
  Python, tested like the rest of the API.
- A slow search cannot hold the small server: the time limit caps every
  request.
- Sign-in on the bot route stops anonymous scripts from using the server
  as a free engine.

## Trade-offs

- The bot is weak next to a real engine. Hard plays sensible chess for a
  beginner, not more.
- A signed-in player can still call the bot in a loop. Rate limiting can
  come later if the logs show it.
- Signing in is one more step before the first game.

## Result

Backend tests cover legal moves at every level, mate in one, winning a
free queen, the time limit, 401 when signed out and 400 for a finished
game. Frontend tests cover the sign-in gate, the bot's reply, the level
choice and Undo in a bot game.

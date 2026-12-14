# Game screen decision record

Status: accepted and built. Date: 2026-12-13.

## Context

PLAY on the opening menu was a placeholder. The backend already checks
moves: POST /move takes a FEN and a move in UCI and answers with the new
FEN, or with valid false. The README lists the game screen as the next
piece of work, before play against the computer.

## Decision

1. PLAY opens a game screen at #play. The hash, not a router, picks the
   screen, so the back button and the Menu link return to the menu.
2. Two players share one device for now.
3. The backend is the only judge of the rules. The frontend reads the FEN
   only to draw the pieces and to know whose turn it is. It sends every
   move to POST /move and changes the board only when the answer is valid.
4. A pawn that reaches the last rank becomes a queen.
5. The board is 64 buttons, labelled with the square and the piece, so it
   works with a keyboard and a screen reader.
6. The API address lives in frontend/src/api.ts, shared by the menu and the
   game.
7. Updated 2026-12-13: the pieces are our own SVG set in the bishop logo's
   flat style, gold for White and diamond silver for Black, the colours of
   the gold bike and diamond unicorn on exosphere8.github.io/nischalkh-site.
   Font chess symbols became emoji on Windows, so they are gone. The board
   fills the screen between two player bars, with New game, Flip and Undo
   below it on phones and beside it on wide screens. Undo steps back through
   positions the backend already accepted, so it needs no request.

## Reasons

- One copy of the rules, in python-chess, instead of a second copy in
  TypeScript that could disagree with it.
- No new dependencies: no router and no chess library in the frontend.
- The game screen is small enough to review in one PR.

## Trade-offs

- Every move waits for a round trip to Sydney through Render's rewrite. The
  board is disabled while it waits.
- The board cannot show the legal squares for the selected piece, because
  the frontend does not know the rules.
- No choice of promotion piece yet, and "Game over" does not yet say who
  won or why: POST /move answers only game_over.
- The backend has no CORS, so locally the frontend must call the API
  through Vite's /api proxy (VITE_API_URL=/api npm run dev), as it does
  through Render's rewrite in production.

## Later

- Play against the computer.
- Promotion choice, and the result (checkmate, stalemate or a draw) from
  the backend.
- Legal-move hints, if POST /move or a new endpoint returns them.

## Result

Built on 2026-12-13. Tested with Vitest (menu to game and back, a legal
move, an illegal move, an unreachable server) and by hand against a local
API: e4 e5, an illegal king move rejected, and Scholar's mate ending in
Game over.

## Update 2026-12-14: a smoother board

Players found the board slow and wanted to see where a piece can go.

- The frontend now uses chess.js (1.4.0, BSD-2-Clause, no dependencies)
  to show a move the moment it is made, mark where the selected piece can
  go (a dot on an empty square, a ring on a piece it can take), glow red
  under a king in check, and ask which piece a promoting pawn becomes.
- The server is still the judge: every move is sent to POST /move or POST
  /bot/move, and the board steps back if the server refuses it or cannot
  be reached.
- Pieces slide to their square in 160 ms with a GPU transform, and can be
  dragged as well as clicked.
- New game opens a panel: against the bot, pick the level and play White,
  Black or a random colour; a game in progress asks before it ends.
- Text is Source Sans 3 and Lora italic, as on my website; the cursive font
  is kept for titles, names and the main button.


# Chess experience decision record: puzzles, review, sounds and accounts

Status: accepted and built. Date: 2026-12-14.

## Context

KhanalChess could play a game, but not much around it. Serious players
expect what the big chess sites give them: puzzles, a way to look back
at a game, move sounds, premoves, arrows on the board, opening names,
settings, and a way to delete their account. Each of these had to fit
the app's own look, run on one small server, and borrow nothing that is
not free to use.

## Decision

1. Puzzles are made, not copied. scripts/make_puzzles.py has Stockfish
   play itself from varied openings at low strength, now and then making
   a weaker move on purpose. After each weak move a deeper search asks
   whether the other side now has one winning move that beats every
   other move by at least two pawns (or mates). The puzzle is that move,
   and the line goes on while each of the solver's moves stays the only
   good one, with the best defence in between. A last move that mates may
   be any mate. The result is backend/puzzles.json; Stockfish is only
   needed to make the file. A test replays every shipped puzzle and
   checks each mate.
2. Puzzle ratings use the same Elo as games, against the puzzle's rating,
   and only the first try counts (migration 008). A hint makes a try
   unrated. The solution is sent with the puzzle, as on other sites: a
   player who reads the network traffic can only cheat their own puzzle
   rating, which is kept apart from the game rating.
3. KhanalBot got stronger: piece-square tables (the well known
   "simplified evaluation function"), a quiescence search over captures
   and promotions, a transposition table and iterative deepening. Hard
   now looks four moves ahead within the same 1.5 second cap. The same
   search answers "Suggest a move" on the analysis board (POST /analyse),
   one request per player every two seconds.
4. Review and analysis share one screen. A past game (GET /games/{id} for
   KhanalBot games, the online game endpoint for online ones) can be
   stepped through with buttons, the arrow keys or by clicking a move;
   any move you make there starts your own line, and Back to the game
   returns. Games copy out as PGN or download as a .pgn file. The free
   board also loads a FEN.
5. Opening names come from the lichess opening list, which is in the
   public domain (CC0). scripts/make_openings.py turns it into
   frontend/src/openings.json, keyed by position so move orders that
   transpose share a name. The browser fetches it as a separate file
   only when a board first needs a name.
6. Sounds are made on the spot with the Web Audio API: a short burst of
   filtered noise over a low thump for a move, more for a capture, two
   for castling, a ping for check, chimes for the start and end. There
   are no sound files to download or license. Settings (sound, legal move
   dots, coordinates, animation, premoves, auto-queen) are kept in the
   browser.
7. Deleting an account (DELETE /me, which needs the word DELETE) resigns
   the games being played, so the other player gets the win, then deletes
   the user. Sign-ins, sessions, KhanalBot games, friends, challenges and
   puzzle tries go with it. Finished online games stay for the other
   player, against "Deleted player" (migration 007 makes the two player
   columns nullable with ON DELETE SET NULL). The deleted player's live
   sockets close at once.
8. The hovering gold bishop is back on the sign-in screen, in place of
   the unicorn.

## Consequences

- puzzles.json can be made again at any time, but puzzle ids are given
  in rating order, so a new file would reuse old ids. Add new puzzles
  after the last id instead of regenerating the whole file.
- The analysis board's engine is KhanalBot, not Stockfish: it suggests
  sound moves in tactics but can misjudge deep positions. Its depth is
  shown next to its suggestion.
- Production needs migrations 007 and 008 applied before the new API
  starts serving.

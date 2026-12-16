# Game analysis decision record: reports with Stockfish in the browser

Status: accepted and built. Date: 2026-12-16.

## Context

After a game, players want to know where it went wrong: which moves were
good, which lost the game, and what they should have played. Other chess
sites give a "game report" with a grade for every move, an accuracy for
each player and a graph of the evaluation. KhanalBot's own search is far
too weak to judge moves, and the API runs on one t4g.micro: analysing a
game with a real engine on the server would take a CPU for several
seconds per game and would slow every live game on the box.

## Decision

1. The engine runs in the player's browser. The site ships Stockfish 19
   (the stockfish.js "lite, single-threaded" build, 1.8 MB of
   WebAssembly) in frontend/public/engine and starts it in a Web Worker
   only when a report is asked for. Every position of the game is
   searched to depth 14, at most 0.6 seconds each, with the two best
   moves (MultiPV 2). A 30-move game takes about 7 seconds on a laptop
   and a few times longer on a phone. The server does no engine work, so
   reports cost nothing to run.
2. The single-threaded build needs no SharedArrayBuffer, so the site
   does not need cross-origin isolation headers. The content security
   policy gains only `'wasm-unsafe-eval'` (to compile WebAssembly, which
   allows no JavaScript eval) and `worker-src 'self'`.
3. Stockfish is GPL v3. The two files are shipped unchanged, with the
   licence and source links beside them (COPYING.txt, NOTICE.txt) and a
   credit on the About page. The app only talks to the worker through
   UCI messages, so the rest of the code stays under MIT.
4. The server counts and keeps reports (migration 011, backend/analyses.py):
   - GET /analyses/{kind}/{id} gives the saved report, if any, and how
     many reports are left today.
   - POST starts a report and counts it; PUT saves the result.
   - Only a finished game you played can be analysed: a KhanalBot game,
     or an online game where you were White or Black.
   - A game counts once. Opening a saved report again, or finishing one
     that was interrupted, is free.
   - The report keeps the engine's raw view of each position (score,
     best move, second-best score), checked by Pydantic. Grades are
     worked out from it in the browser, so better grading later needs no
     new analysis.
5. Limits, from 1 January 2027 (the same switch as puzzles): Free has 3
   reports a day and Pro 10. Until then reports are free for everyone,
   and the report panel says what is coming. The count is taken with the
   user's row locked, so two tabs cannot both use the last report.
6. Grades (frontend/src/report.ts) use the public lichess formulas:
   - A score becomes a winning chance with
     50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1), capped at ±1000
     centipawns; a forced mate counts as 100 or 0.
   - A move's grade comes from how much winning chance the mover lost:
     Best (the engine's first choice), Excellent (under 2), Good (under
     5), Inaccuracy (under 10), Mistake (under 20), Blunder (20 or more).
   - Book: the position is a known opening from the opening list, in the
     first 30 half-moves and with no move off the list before it.
   - Brilliant: a sound piece sacrifice (the piece can be taken for less,
     checked by a small exchange count) that is best or nearly so and
     leaves the mover clearly better, or that leads to a forced mate.
   - Great: the only good move, at least 15 points of winning chance
     better than the second choice, in a game that is not yet decided.
   - Miss: after the opponent's mistake, a move that lets the chance go.
   - Accuracy per move is 103.1668 * exp(-0.04354 * loss) - 2.1669, and
     a player's accuracy is the mean of a weighted mean (weighted by how
     sharp the position was) and a harmonic mean, as lichess does.
7. The report sits on the review screen: a comment on the current move
   ("g4 is a blunder. Best was e4.") at the top, so it shows under the
   board on a phone, accuracy for both players, the graph (click to jump
   to a move), the key moments (brilliant and great moves, misses,
   mistakes and blunders) to jump to, the best move as an arrow, a badge
   on the board and beside every move in the list, and a count of each
   grade.
8. A review shows the game as it was played: the pieces cannot be moved
   there. Play (or the space bar) shows the moves one a second, and any
   move picked by hand stops it. Trying other moves belongs on the
   analysis board: Try your own moves from here opens it at the position
   shown. Review game at the end of a game opens the review with the
   report already running (#review/bot/4/report); a review opened from
   the history waits for a click, so looking back at old games does not
   use up the day's reports.

## Consequences

- Reports are free to run and scale with the players, not the server.
- A slow phone takes longer, and the first report downloads 1.8 MB (kept
  in the browser cache for a week).
- A player can send a made-up report for their own game, as the browser
  does the work. It only changes what they see of their own game:
  reports do not touch ratings.
- The grades follow public formulas, so they are close to what other
  sites show, but not the same. Depth 14 is enough to catch every
  blunder and most mistakes, but a deep idea can be missed.

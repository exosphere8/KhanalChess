# KhanalChess

A minimalist chess web app with a bishop as its logo. It is my final-year
computer engineering project, built to learn DevOps and clean code from end
to end.

Started on November 11, 2026, as a personal challenge: take an idea from my
head to a deployed product, one small reviewed change at a time.

Live app: https://khanalchess.com, with the API behind it at /api.
Live API: https://api.khanalchess.com (try /health or /version). Both run
on AWS in Sydney.

## What works today

- Move validation: POST /move checks a move with python-chess, behind a
  Pydantic model.
- Health checks: GET /health, and GET /health/db, which answers 503 when
  PostgreSQL is unreachable.
- Version: GET /version answers with the commit the server was built from,
  or "unknown" when it is not set.
- Database: users, identities, sessions, games, friendships,
  online_games, challenges, puzzle_attempts and analyses tables,
  created by a small
  migration runner (numbered SQL files, each applied once). With
  RUN_MIGRATIONS=1 the container applies new migrations before it starts.
- Google sign-in: GET /auth/google/login sends the player to Google, and
  /auth/google/callback checks the returned state, finds or creates the
  user and sets the session cookie. The Google app is still in testing, so
  only listed test users can sign in.
- Sessions: only a hash of the cookie value is stored. The cookie is
  Secure, HttpOnly, SameSite=Lax and lasts 7 days.
- Who am I: GET /me answers with the id and display name of the signed-in
  user, or 401. POST /logout ends the session and always answers 204.
- Rated games against KhanalBot: the server keeps every move, plays the
  bot's reply at three levels (Easy, Medium, Hard) and decides the result,
  which moves your Elo rating (POST /games, POST /games/{id}/moves, POST
  /games/{id}/resign, GET /games/current). The bot is an alpha-beta search
  on python-chess with piece-square tables, a quiescence search and a
  transposition table, capped at 1.5 seconds a move. Games start from a
  random line of a small opening book (33 well-known openings, in
  backend/book.py), and after that it picks at random among the moves
  within a tenth of a pawn of its best, so no two games go the same way.
  Every player starts at a rating of 600.
- Rated puzzles: puzzles made from real mistakes in Stockfish games
  (scripts/make_puzzles.py), a puzzle rating of their own, hints, the
  solution move by move, a streak and a daily puzzle (GET /puzzles/next,
  /puzzles/daily, /puzzles/{id}, POST /puzzles/{id}/result).
- Free and Pro plans, from 1 January 2027: Free has 5 new puzzles a day
  plus the daily puzzle and 3 game reports a day; Pro has unlimited
  puzzles and 10 game reports a day. The limit switches on
  by itself that day (backend/puzzles.py); until then a notice on Home and
  a line in Puzzles say what is coming. Pro is set by hand for now (the
  users.plan column), as there are no payments yet.
- Name changes: your first change is free, any time after you sign in;
  after a change the next one waits 90 days. The server checks it (PATCH
  /me answers 403 with the date it opens), and Profile shows that date.
- Review and analysis: a game review shows a finished game as it was
  played, with the pieces fixed: step through it with the buttons or the
  arrow keys, or press Play (or the space bar) to watch it move by move.
  Try your own moves from here opens the free analysis board at that
  position, where you move the pieces, ask KhanalBot for a move with an
  evaluation bar (POST /analyse) or set up a position from a FEN. Both
  copy or download the PGN. The opening's name shows as you play, from
  the public-domain lichess opening list.
- Game reports: after a finished game, Stockfish 19 runs in your own
  browser (a WebAssembly worker, so the server does no engine work) and
  grades every move from Brilliant to Blunder, with each side's accuracy,
  an evaluation graph, the key moments (brilliant and great moves,
  misses, mistakes and blunders) to jump to, the best move as an arrow
  and a short comment on each move. Review game at the end of a game
  starts the report by itself. The server only counts and keeps the
  report (GET, POST and PUT /analyses/{kind}/{id}), so opening it again
  is free and instant.
- Ratings while you play: both players' ratings beside their names, and
  what a win, a draw or a loss would do to yours, worked out in the
  browser with the same Elo maths as the server (frontend/src/elo.ts).
- Fun facts: a "Did you know?" card during online and KhanalBot games,
  with dated facts about Magnus Carlsen, Hikaru Nakamura and other
  champions, and chess's big numbers (frontend/src/funFacts.ts). They
  are fixed facts, not live news, so nothing goes out of date.
- Settings and your account: sounds, legal move dots, coordinates,
  animation, premoves, auto-queen and fun facts; and Delete account (DELETE /me),
  which resigns games in progress and removes everything kept about you.
- Online play: challenge a friend or send a link (with a QR code), then
  play live over a WebSocket: moves, chat, draw offers, resign, chess
  clocks (3+2 up to 15+10, kept by the server), rematch with the colours
  swapped, who is online, and "your move" news on any
  screen. The server checks every
  move and both ratings move. Origin and session checks, rate limits,
  cleaned chat that is never stored, and strict browser security headers
  (see docs/online-play-decision.md).
- Players: a profile with your rating, wins, losses and draws and a QR
  code that opens your page on a friend's phone; changing your shown name;
  search by name; friend requests; and a leaderboard. All for signed-in
  players only.
- App menu: once signed in, a tab bar along the bottom (Home, Play,
  Puzzles, Friends, Ranks, More), like a phone app. Home shows your rating,
  record, games waiting for you and your game history (GET /me/home).
  Play has a clock picker and Start game, which pairs you with the next
  player who picks the same clock (matchmaking over the live socket).
- Frontend: a React opening menu with an original SVG bishop, which
  hovers over the sign-in screen. Signed-in players play the bot, a friend
  on the same device, or anyone online. The board uses our own SVG pieces,
  gold for White and diamond silver for Black, shows where a piece can go,
  plays a sound for each move, shows the pieces each side has taken,
  lets you draw arrows and rings with the right mouse button, takes
  premoves online, and steps back through the moves. It has Flip, plus
  Resign (with an "Are you sure?") in rated games and Undo on one device.
  A card at the end of a game shows the result and the new rating. The moves are listed beside the board, and a bot game
  has a chat where KhanalBot answers and reacts to the game. About Us has
  support contacts. The KC icon is our own, and a shared link shows a
  preview card.
- Delivery: every merge to main publishes the API and frontend images and
  deploys both to AWS (see The pipeline).

## Stack

- Backend: Python 3.13, FastAPI, python-chess, PostgreSQL 17 (psycopg 3, no
  ORM), httpx2 for the call to Google
- Frontend: React, TypeScript, Vite, Vitest, ESLint
- DevOps: Docker, Docker Compose, GitHub Actions, GHCR, Dependabot,
  gitleaks, Caddy
- Infrastructure: Terraform on AWS (VPC, EC2, EBS, S3, IAM, SSM
  Parameter Store and Run Command, GitHub OIDC), with its state in S3;
  Kubernetes later.

## The pipeline

```mermaid
flowchart LR
    pr["Pull request"] --> checks["Seven checks:<br/>test, lint, docker,<br/>docker-arm64,<br/>frontend, gitleaks,<br/>terraform"]
    checks --> merge["Squash merge<br/>to main"]
    merge --> publish["Publish images<br/>to GHCR<br/>(amd64 + arm64)"]
    publish --> deploy["Deploy through SSM<br/>(GitHub OIDC,<br/>no stored keys)"]
    deploy --> smoke["Smoke test:<br/>/version, /health,<br/>/health/db"]
    smoke --> live(["Live API<br/>on AWS"])
    rollback["Manual rollback<br/>(Banana)"] --> deploy
    monitor["UptimeRobot"] -.->|"checks /health/db<br/>every 5 minutes"| live
```

Every pull request runs seven checks in GitHub Actions:

- test: pytest against a real PostgreSQL service, including the migrations
- lint: ruff on the whole repository
- docker: builds the API image, starts it and smoke tests /health
- docker-arm64: the same build and smoke test on a native ARM runner
- frontend: install, dependency audit, lint, type check, tests and build
- gitleaks: scans for committed secrets
- terraform: checks Terraform formatting and validity

Two more jobs run only after a merge to main:

- publish: builds the API image natively on x86 and on ARM, joins both
  under one tag (the commit hash) and moves latest. The frontend image is
  pushed alongside.
- deploy: signs in to AWS through GitHub OIDC (a one-hour role, no stored
  keys), runs the khanalchess-deploy SSM document with that exact commit
  on the API server, waits until /version reports that commit, then smoke
  tests /health and /health/db on the live address.

The deploy role trusts only this repository's main branch, and may run
only that one document, only on the API server. The document accepts
nothing but a 40-character commit hash: it pulls that image, then
restarts the API.

A separate rollback workflow (Banana in the Actions tab) runs only when I
start it by hand. It takes a full commit hash, deploys that commit's image
the same way, and runs the same /version, /health and /health/db checks.
It shares the api-deploy concurrency group with the deploy job, so the
two never run at the same time. Any image from #73 onward can be the
target, because older images do not report their commit.

Outside the pipeline, UptimeRobot checks /health/db on the live address
every five minutes and emails me when it fails.

The main branch is protected: a pull request is required, only squash merges
are allowed, force pushes are blocked, the branch must be up to date, and
all seven checks must pass.

## On AWS

The free Render database was due to expire at the end of December, so
the API and its database moved to AWS in Sydney on 10 December 2026,
built with Terraform (infra/):

- Network: a VPC with one public subnet and no NAT gateway.
- Database: PostgreSQL 17 in a container on the API server, since
  22 December 2026 (docs/database-on-server-decision.md). It publishes no
  port: only the API reaches it, over a private Docker network. Its data
  sits on its own encrypted 5 GB EBS disk, which a new server mounts
  again. It started on RDS, which was deleted after the move; that cut
  the bill from about $34 to about $13 a month.
- Backups: every night pg_dump goes to a private, encrypted S3 bucket
  that keeps 14 days. A new server with an empty disk restores the newest
  one by itself.
- Terraform makes the database password as an ephemeral value and sends
  it write-only to an SSM SecureString, so it never enters the Terraform
  state.
- API server: one EC2 t4g.micro (ARM) with an Elastic IP, IMDSv2, no SSH
  key and no port 22. Shell access goes through SSM Session Manager.
- Its IAM role can read exactly four SSM parameters (the database
  password, where to copy the database from during the move, and the
  Google client ID and secret) and only the daily/ folder of the backup
  bucket.
- The API runs as a systemd service. On every start it reads those
  parameters into memory and runs the container on 127.0.0.1:8000.
  systemd restarts it, and the database, after a crash or a reboot. A
  1 GB swap file backs up the 1 GB of memory.
- Frontend: the frontend image runs as a third systemd service on
  127.0.0.1:8080.
- HTTPS: Caddy runs beside them, gets Let's Encrypt certificates and
  serves two sites: api.khanalchess.com goes to 127.0.0.1:8000, and
  khanalchess.com sends /api to the API (without /api) and everything else
  to the frontend. www.khanalchess.com redirects to khanalchess.com.
- Data: the database started fresh. The Render one held only two
  sign-in accounts, so nothing was copied.
- Delivery: CI deploys through SSM Run Command with GitHub OIDC (see The
  pipeline).
- Terraform state lives in a versioned, private S3 bucket with native
  locking.

The frontend followed on 13 December 2026 (docs/frontend-aws-decision.md),
and Google sign-in moved to khanalchess.com. Nothing runs on Render any
more.

Cost, read from the AWS Price List API: about $13 a month, down from about
$34 while the database ran on RDS. It is paid from credits.

## How I work

- One small pull request per change, one branch each, conventional commit
  messages. Squash merges make the history read like a changelog.
- Gates are proven by failing on purpose. PRs #13, #16 and #26 broke a test,
  the linter and the smoke test deliberately, were never merged, and stay
  closed as evidence that the gates block a bad change.
- Verify, do not assume. Before merging the database PR I read the CI log to
  confirm the new tests really ran against PostgreSQL, because a green mark
  can hide skipped tests. In CI a missing database fails the tests instead of
  skipping them. After the first automatic deploy I checked Render's deploy
  list (before the AWS move) for the commit hash, not just the green job.
- Supply chain care: exact version pins, Dependabot with a 14-day cooldown,
  a dependency audit in CI, and gitleaks.
- A dependency bump that touches the live API gets its tests run locally
  before the merge, and a major bump gets its release notes read.
- Decisions are written down before they are built (see below).

## Decisions

- docs/cd-decision.md: deploy to Render first to get a working pipeline,
  then move to AWS with Terraform.
- docs/auth-decision.md: sign in with Google first. Separate users and
  identities tables mean a new provider adds rows, not columns.
- docs/session-decision.md: sessions kept in the database, with a cookie
  named kc_session (Secure, HttpOnly, SameSite=Lax, 7 days, no renewal).
- docs/frontend-hosting-decision.md: superseded. The frontend on a free
  Render static site that sends /api to the API.
- docs/frontend-aws-decision.md: the frontend on the AWS server, with
  Caddy serving khanalchess.com and sending /api to the API, so the cookie
  stays first-party.
- docs/cookie-domain-decision.md: superseded. It planned our own domain,
  khanalchess.com, for the frontend and the API.
- docs/typescript-decision.md: switch the frontend to TypeScript in one
  pull request (built).
- docs/aws-database-decision.md: move the database and the API to AWS in
  Sydney. The frontend follows later.
- docs/terraform-state-decision.md: Terraform state in a versioned S3
  bucket, with S3 native locking.
- docs/aws-api-hosting-decision.md: one EC2 t4g.micro (ARM) instead of a
  load balancer setup, priced from the AWS Price List API.
- docs/api-runtime-decision.md: secrets in SSM Parameter Store, and a
  systemd service that reads them into memory before starting the
  container.
- docs/api-https-decision.md: HTTPS on api.khanalchess.com with Caddy
  and a free Let's Encrypt certificate.
- docs/ci-aws-deploy-decision.md: CI deploys through GitHub OIDC and our
  own SSM document, with no stored keys.
- docs/game-screen-decision.md: the game screen, with the backend as the
  only judge of the rules.
- docs/bot-decision.md: a small bot of our own in Python, and sign-in
  before playing.
- docs/players-decision.md: rated games kept on the server, Elo ratings,
  profiles, friends and the leaderboard.
- docs/online-play-decision.md: online games over a WebSocket, chat, and
  how the site is secured.
- docs/chess-experience-decision.md: puzzles made with Stockfish, review
  and analysis, a stronger KhanalBot, sounds, settings and deleting an
  account.
- docs/game-analysis-decision.md: game reports with Stockfish running in
  the browser, how moves are graded, and the daily limits.
- docs/database-on-server-decision.md: PostgreSQL moves from RDS onto
  the API server, with its own disk and nightly backups to S3, to cut the
  AWS bill by about 60%.

Each record states its own status at the top.

## Run it locally

You need Python 3.13, Docker Desktop and Node (CI uses Node 24).

Backend tests and lint, from the repo root in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
pytest -q
ruff check .
```

The database tests skip when no database is reachable, so a plain pytest
run stays green on a laptop. Skipped tests prove nothing, so run them
against a database before trusting the result. A throwaway PostgreSQL,
the same as CI's, on port 5433 so it never meets the compose one:

```powershell
docker run --rm -d --name kc-test -p 5433:5432 -e POSTGRES_PASSWORD=kc_test postgres:17
$env:DATABASE_URL = "postgresql://postgres:kc_test@localhost:5433/postgres"
pytest -q
docker stop kc-test
```

Close the terminal (or run `Remove-Item Env:DATABASE_URL`) afterwards, so
later commands do not reach for the stopped database.

API and database:

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Change POSTGRES_PASSWORD in .env first. The API answers on localhost:8000.
Create the tables with the migration runner. It runs inside the api
container, because the database publishes no port to the host:

```powershell
docker compose run --rm --build api python -m backend.migrate
```

To try Google sign-in locally, also add GOOGLE_CLIENT_ID and
GOOGLE_CLIENT_SECRET to .env, from a Google OAuth client that allows
http://localhost:8000/auth/google/callback as a redirect URI.

Frontend:

```powershell
cd frontend
npm ci
npm run dev
```

The dev server runs at localhost:5173. Use npm run lint, npm test and
npm run build for the other checks.

To try online play on one computer, open the site in a normal window and
in a private window, and sign in with two different Google accounts (both
must be test users of the OAuth client). Challenge one from the other, or
make a link and open it in the other window. The API only accepts the
live socket from FRONTEND_URL, which is http://localhost:5173 unless .env
says otherwise. After pulling changes that add a migration, run the
migration command above again.

## Roadmap

1. Move the API, the database and the frontend to AWS with Terraform
   (done, December 2026).
2. The game screen and play against the computer (done).
3. Switch the frontend to TypeScript, in one pull request (done).
4. Rated games, profiles, friends and a leaderboard (done).
5. Online play between two devices, with chat and Add friend in a match
   (done).
6. Rematches and clocks (done).
7. Puzzles, game review, analysis, sounds, premoves and account deletion
   (done).
8. Game reports with move grades and accuracy (done). Spectators and
   more puzzles next.

## License

MIT, except frontend/public/engine: that is Stockfish 19 (the
stockfish.js build), which is GPL v3. Its licence and source links are
in COPYING.txt and NOTICE.txt beside it.

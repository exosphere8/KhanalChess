# Access log decision record

Status: built. Date: 2026-12-11. Built: 2026-12-11.

## Context

- start.sh runs uvicorn (0.54.0) with its default logging. Its access
  log writes one line per request, with the full path and query string.
- On the server these lines go to journald (journalctl -u
  khanalchess-api).
- Google sends the player back to /auth/google/callback?code=...&state=...
  So the access log records Google's one-time code and our state value.
- The risk is low: the code works once and expires within minutes, and it
  is already used when the line is written. Still, a secret-shaped value
  should not sit in a log.
- The backend has no logging code of its own.

## Options

- (a) A logging filter in backend/main.py that removes the query string
  from uvicorn's access lines. About ten lines, easy to test. It depends
  on the fields uvicorn passes to its access logger.
- (b) Turn the access log off with --no-access-log. One flag, but every
  request line is lost, including the bots probing /.env and /.git.
- (c) A uvicorn log config file (--log-config). The standard Python
  logging setup (dictConfig). A config file cannot cut the query string
  by itself, so it points to a small Python filter, as in (a).

## Decision

- (c), with the filter from (a) inside it.
- backend/log_config.json holds the logging setup in dictConfig form.
  JSON, because uvicorn reads it with no extra package (YAML would need
  PyYAML).
- A small filter class in the backend removes everything from the first
  "?" in the path of each uvicorn.access line. The method, the path, the
  status code and the client stay.
- start.sh starts uvicorn with --log-config backend/log_config.json. The
  Dockerfile already copies backend/, so the file reaches the image.

## Reasons

- Keeps every access line, without the query string.
- dictConfig is the standard way to set up Python logging, and the start
  command shows where logging is set up.
- One file to change later for timestamps or JSON logs.

## Trade-offs

- Two pieces (a config file and a filter) instead of one.
- A log config replaces uvicorn's default logging. It must set up the
  uvicorn and uvicorn.error loggers too, or error lines disappear.
- A mistake in the config file stops the API from starting. CI's docker
  and docker-arm64 smoke tests would catch it before deploy.
- The filter depends on how uvicorn passes the path to its access logger.
  A uvicorn upgrade can change that; the test must catch it.
- Lines already in journald keep their codes. They are used codes, so
  they are left to age out.

## Work this creates

1. backend/log_config.json: formatters, handlers and the uvicorn,
   uvicorn.error and uvicorn.access loggers, with the filter on
   uvicorn.access.
2. The filter class, in its own small module in backend/.
3. start.sh: --log-config backend/log_config.json.
4. A pytest: a fake access line for /auth/google/callback?code=x&state=y
   comes out with no "?", no code and no state; a line without a query
   is unchanged.
5. Locally: build the image, run it on port 8001, call a URL with a query
   string, and read docker logs: path only, and the startup and error
   lines still appear.
6. After deploy: the same check on the server through journalctl.

## Result

- Built in #118: backend/log_filter.py (DropQueryString),
  backend/log_config.json (uvicorn 0.54.0's default config with the
  filter on uvicorn.access) and --log-config in start.sh.
- tests/test_log_filter.py, 3 tests: a callback line loses its code and
  state, a line without a query is unchanged, and the JSON config loads
  and attaches the filter.
- Proven locally: the image with GIT_SHA=test123 on port 8001 logged
  /health?code=secret123&state=abc as "GET /health HTTP/1.1" 200, with
  the startup lines present; secret123 was found 0 times in docker logs.
- Proven live on Dec 11 after a real sign-in: journald shows
  "GET /auth/google/callback HTTP/1.1" 302, and 0 lines contain code=.
- Found on the way: the client address in every line is 172.17.0.1,
  Docker's own network, not the visitor. uvicorn does not trust the
  address Caddy passes on. A later decision.

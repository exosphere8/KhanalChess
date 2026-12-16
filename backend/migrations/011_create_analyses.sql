-- 011: game reports. The browser runs the engine (Stockfish) and keeps
-- its findings here, so a report opens again at once. Each report a
-- player starts counts toward their daily limit (backend/analyses.py).
CREATE TABLE analyses (
    user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- 'bot' for a game against KhanalBot (games), 'online' for a game
    -- between two players (online_games).
    game_kind  text NOT NULL CHECK (game_kind IN ('bot', 'online')),
    game_id    bigint NOT NULL,
    -- The engine's view of every position; NULL until the browser sends it.
    report     jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, game_kind, game_id)
);

CREATE INDEX analyses_recent_idx ON analyses (user_id, created_at DESC);

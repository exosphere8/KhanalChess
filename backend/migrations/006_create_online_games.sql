-- 006: games between two players online, and the challenges that start
-- them. Chat is never stored: it only passes through the server.

CREATE TABLE online_games (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    white_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    black_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Every move in UCI (e2e4).
    moves        text[] NOT NULL DEFAULT '{}',
    status       text NOT NULL DEFAULT 'playing'
                 CHECK (status IN ('playing', 'finished')),
    -- white, black, or NULL for a draw. Set when the game finishes.
    winner       text CHECK (winner IN ('white', 'black')),
    reason       text,
    -- The side that offered a draw, until it is answered or a move is made.
    draw_offer   text CHECK (draw_offer IN ('white', 'black')),
    white_change integer,
    black_change integer,
    -- The clock, for a timed game (time_control like '5+3', NULL when
    -- untimed): each side's time left, in milliseconds, when its turn
    -- began, and when the turn of the side to move began. The clocks
    -- start once both sides have made a move.
    time_control text,
    initial_ms   integer,
    increment_ms integer,
    white_ms     integer,
    black_ms     integer,
    turn_started_at timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    finished_at  timestamptz,
    CHECK (white_id <> black_id)
);

CREATE INDEX online_games_white_idx ON online_games (white_id);
CREATE INDEX online_games_black_idx ON online_games (black_id);

-- A challenge to a friend (opponent_id set) or an open link that any
-- signed-in player may accept (opponent_id NULL). code is the random part
-- of the link. rematch_of is the finished game a rematch was asked from;
-- the two players of that game need not be friends.
CREATE TABLE challenges (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code             text NOT NULL UNIQUE,
    challenger_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    opponent_id      bigint REFERENCES users (id) ON DELETE CASCADE,
    challenger_color text NOT NULL
                     CHECK (challenger_color IN ('white', 'black', 'random')),
    status           text NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open', 'accepted', 'declined', 'cancelled')),
    game_id          bigint REFERENCES online_games (id) ON DELETE SET NULL,
    rematch_of       bigint REFERENCES online_games (id) ON DELETE SET NULL,
    -- A time control from backend/online.py CLOCKS, or NULL for no clock.
    time_control     text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    CHECK (challenger_id <> opponent_id)
);

CREATE INDEX challenges_challenger_idx ON challenges (challenger_id) WHERE status = 'open';
CREATE INDEX challenges_opponent_idx ON challenges (opponent_id) WHERE status = 'open';

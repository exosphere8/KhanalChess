-- 008: rated puzzles. The puzzles themselves are in backend/puzzles.json;
-- here is each player's puzzle rating and every puzzle they have tried.
ALTER TABLE users ADD COLUMN puzzle_rating integer NOT NULL DEFAULT 1200;

CREATE TABLE puzzle_attempts (
    user_id       bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    puzzle_id     integer NOT NULL,
    solved        boolean NOT NULL,
    -- NULL when the try was not rated (a hint was used).
    rating_change integer,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, puzzle_id)
);

CREATE INDEX puzzle_attempts_recent_idx ON puzzle_attempts (user_id, created_at DESC);

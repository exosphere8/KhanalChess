-- 004: rated games against KhanalBot, kept on the server so a result
-- cannot be made up in the browser. Every player starts at 1200.
ALTER TABLE users ADD COLUMN rating integer NOT NULL DEFAULT 1200;

CREATE TABLE games (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    player_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    bot_level     smallint NOT NULL CHECK (bot_level BETWEEN 1 AND 3),
    player_color  text NOT NULL CHECK (player_color IN ('white', 'black')),
    -- Every move in UCI (e2e4), the player's and the bot's.
    moves         text[] NOT NULL DEFAULT '{}',
    -- playing, then won, lost or drawn, from the player's side.
    status        text NOT NULL DEFAULT 'playing'
                  CHECK (status IN ('playing', 'won', 'lost', 'drawn')),
    reason        text,
    rating_change integer,
    created_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz
);

CREATE INDEX games_player_id_idx ON games (player_id);
-- At most one unfinished game per player.
CREATE UNIQUE INDEX games_one_playing_idx ON games (player_id) WHERE status = 'playing';

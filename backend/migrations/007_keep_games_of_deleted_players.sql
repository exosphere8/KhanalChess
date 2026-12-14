-- 007: deleting an account keeps the other player's online games. The
-- deleted side becomes NULL and is shown as "Deleted player".
ALTER TABLE online_games
    ALTER COLUMN white_id DROP NOT NULL,
    ALTER COLUMN black_id DROP NOT NULL,
    DROP CONSTRAINT online_games_white_id_fkey,
    DROP CONSTRAINT online_games_black_id_fkey,
    ADD CONSTRAINT online_games_white_id_fkey
        FOREIGN KEY (white_id) REFERENCES users (id) ON DELETE SET NULL,
    ADD CONSTRAINT online_games_black_id_fkey
        FOREIGN KEY (black_id) REFERENCES users (id) ON DELETE SET NULL;

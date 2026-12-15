-- 010: when you last changed your name. Your first change is free; after
-- any change the next one waits 90 days (backend/players.py).
ALTER TABLE users ADD COLUMN name_changed_at timestamptz;

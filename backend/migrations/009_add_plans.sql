-- 009: Free and Pro plans. From 1 January 2027 a free account gets a few
-- puzzles a day (backend/puzzles.py); Pro has no limit. Everyone starts on
-- Free; Pro is set by hand until payments exist.
ALTER TABLE users ADD COLUMN plan text NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro'));

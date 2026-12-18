-- Players now start at 600, not 1200: nearer a beginner's strength, with
-- KhanalBot's Easy (800) a step up. Every current rating starts again at
-- 600 too; the games played stay in each player's history.
ALTER TABLE users ALTER COLUMN rating SET DEFAULT 600;
UPDATE users SET rating = 600;

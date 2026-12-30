ALTER TABLE rooms ADD COLUMN enable_irrigation BIGINT NOT NULL DEFAULT 0 CHECK (enable_irrigation IN (0, 1));
ALTER TABLE game_results ADD COLUMN enable_irrigation BIGINT NOT NULL DEFAULT 0 CHECK (enable_irrigation IN (0, 1));
